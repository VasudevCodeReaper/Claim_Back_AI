import { readProof, signProof } from "./_lib/proof.js";
import { isOwnReceiptFile } from "./_lib/receipt-path.js";
import { signedInUser, supabaseUrl } from "./_lib/session.js";

function policyGoal({ merchant, issue, orderId, transactionDate }) {
  return `Read this public refund, cancellation, returns, or consumer-redress policy page for ${merchant || "the merchant"}. Do not log in, fill forms, contact support, or submit anything. Determine only whether the page has a policy that may apply to this consumer issue: ${issue || "not specified"}. The order reference is ${orderId || "not visible"}; transaction date is ${transactionDate || "not visible"}. Return ONLY one valid JSON object in this exact shape: {"policy_found":true,"eligible_to_continue":true,"eligibility_summary":"short factual summary","relevant_policy_text":"short supporting text","required_evidence":["item"],"deadline_or_limit":"text or Not stated","safe_next_step":"one safe next step"}. Set eligible_to_continue false if the page excludes the issue, the deadline is clearly missed, or eligibility cannot be determined from the public policy. Quote only the policy text required to support the conclusion.`;
}

function verifiedPolicyResult(raw) {
  let result = raw;
  if (typeof result === "string") {
    try { result = JSON.parse(result.replace(/^```json\s*|\s*```$/g, "")); } catch { throw new Error("TinyFish did not return a readable policy result. Try another public policy page."); }
  }
  if (!result || typeof result !== "object" || typeof result.policy_found !== "boolean" || typeof result.eligible_to_continue !== "boolean") {
    throw new Error("TinyFish did not return a complete policy result. Try another public policy page.");
  }
  return result;
}

function tinyFishUrls() {
  const runUrl = process.env.TINYFISH_AGENT_URL || "https://agent.tinyfish.ai/v1/automation/run";
  const queueUrl = runUrl.replace(/\/run(?:-async)?$/, "/run-async");
  const runsBase = runUrl.replace(/\/v1\/automation\/run(?:-async)?$/, "/v1/runs");
  return { queueUrl, runsBase };
}

const compactText = (value, max = 600) => typeof value === "string" ? value.trim().slice(0, max) : null;
const compactEvidence = value => Array.isArray(value) ? value.filter(item => typeof item === "string").slice(0, 12).map(item => item.slice(0, 500)) : [];

function presentClaim(row) {
  return {
    claimId: row.claim_id,
    status: row.status,
    merchant: row.merchant,
    orderId: row.order_id,
    issue: row.issue,
    problemDetails: row.problem_details,
    amount: row.amount,
    currency: row.currency,
    transactionDate: row.transaction_date,
    portalUrl: row.policy_url,
    receiptName: row.receipt_name,
    receiptPath: row.receipt_path,
    receiptContentType: row.receipt_content_type,
    receiptCheck: row.receipt_check,
    policyCheck: row.policy_check,
    policyCheckedAt: row.policy_checked_at,
    submittedAt: row.submitted_at,
    recoveredAt: row.recovered_at,
    recoveredAmount: row.recovered_amount,
    evidence: Array.isArray(row.evidence) ? row.evidence : [],
    created: new Date(row.created_at).toLocaleDateString("en-IN"),
    createdAt: row.created_at
  };
}

async function auditClaimEvent({ claimUuid, userId, token, eventType, eventLabel, detail }) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/claim_events`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    },
    body: JSON.stringify({ claim_uuid: claimUuid, user_id: userId, event_type: eventType, event_label: eventLabel, detail })
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || "Claim saved, but its audit log could not be created. Run roadmap_features.sql and retry.");
  }
}

async function persistClaim({ token, user }, input, receipt, policy, claimId) {
  const amount = Number(input.amount);
  const record = {
    user_id: user.id,
    claim_id: claimId,
    status: "Claim packet ready",
    // What the server checked is saved as it was checked, including the time.
    // It comes from the signed proofs, never from the browser.
    merchant: policy.merchant,
    order_id: policy.orderId,
    issue: policy.issue,
    transaction_date: /^\d{4}-\d{2}-\d{2}$/.test(policy.transactionDate || "") ? policy.transactionDate : null,
    policy_url: compactText(policy.url, 2000),
    policy_check: { ...policy.policyCheck, checkedAt: policy.checkedAt, sourceUrl: policy.url, readOnly: true },
    policy_checked_at: policy.checkedAt,
    receipt_check: "verified",
    evidence: compactEvidence(receipt.evidence),
    // The rest is the user's own statement.
    problem_details: compactText(input.problemDetails, 3000),
    amount: Number.isFinite(amount) && amount >= 0 ? amount : null,
    currency: compactText(input.currency, 12) || "INR",
    receipt_name: compactText(input.receiptName, 255),
    receipt_path: compactText(input.receiptPath, 600),
    receipt_content_type: compactText(input.receiptContentType, 100)
  };
  const response = await fetch(`${supabaseUrl()}/rest/v1/claims`, {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(record)
  });
  const rows = await response.json();
  if (!response.ok || !rows[0]) throw new Error(rows.message || "Could not save your claim packet. Make sure the claims table has been created in Supabase.");
  const saved = rows[0];
  if (input.extractionConsent === true) {
    await auditClaimEvent({
      claimUuid: saved.id,
      userId: user.id,
      token,
      eventType: "receipt_analysis_consented",
      eventLabel: "You consented to AI extraction of visible receipt details.",
      detail: { purpose: "receipt detail extraction", automated_submission: false }
    });
  }
  if (input.extractionApplied === true) {
    await auditClaimEvent({
      claimUuid: saved.id,
      userId: user.id,
      token,
      eventType: "receipt_extracted",
      eventLabel: "AI receipt suggestions were reviewed and applied by you.",
      detail: { fields: ["merchant", "order reference", "purchase date", "amount", "item or service"] }
    });
  }
  await auditClaimEvent({
    claimUuid: saved.id,
    userId: user.id,
    token,
    eventType: "fields_reviewed",
    eventLabel: "You approved the editable claim details before saving.",
    detail: { fields: ["merchant", "order reference", "issue", "amount", "policy link"] }
  });
  await auditClaimEvent({
    claimUuid: saved.id,
    userId: user.id,
    token,
    eventType: "claim_created",
    eventLabel: "Claim packet created after your explicit approval.",
    detail: { automated_submission: false, receipt_check: record.receipt_check }
  });
  if (record.receipt_path) {
    await auditClaimEvent({
      claimUuid: saved.id,
      userId: user.id,
      token,
      eventType: "receipt_stored",
      eventLabel: "Receipt stored in your private ClaimBack folder.",
      detail: { receipt_name: record.receipt_name, storage: "private" }
    });
  }
  if (record.policy_check) {
    await auditClaimEvent({
      claimUuid: saved.id,
      userId: user.id,
      token,
      eventType: "policy_checked",
      eventLabel: "Public merchant policy checked by TinyFish.",
      detail: {
        url: record.policy_url,
        checked_at: record.policy_checked_at,
        policy_found: record.policy_check.policy_found === true,
        eligible_to_continue: record.policy_check.eligible_to_continue === true
      }
    });
  }
  return presentClaim(rows[0]);
}

function policyRequest({ portalUrl, ...claim }) {
  let safeUrl;
  try { safeUrl = new URL(portalUrl); } catch { throw new Error("Add a valid public merchant policy URL first."); }
  if (safeUrl.protocol !== "https:") throw new Error("Use an HTTPS public policy link.");
  if (!process.env.TINYFISH_API_KEY) throw new Error("TinyFish is not configured yet. Add TINYFISH_API_KEY in Vercel.");

  return {
    url: safeUrl.href,
    goal: policyGoal(claim),
    browser_profile: "lite",
    // `max_steps` is a TinyFish beta-only option. Keep the ordinary time bound
    // so all TinyFish accounts can run this read-only policy check.
    agent_config: { max_duration_seconds: 55 }
  };
}

async function queueTinyFish(claim) {
  const { queueUrl } = tinyFishUrls();
  const request = policyRequest(claim);
  const response = await fetch(queueUrl, {
    method: "POST",
    headers: { "X-API-Key": process.env.TINYFISH_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
  const data = await response.json();
  if (!response.ok || !data.run_id) throw new Error(data.error?.message || data.error || "TinyFish could not start the policy check.");
  return { runId: data.run_id, url: request.url };
}

async function getTinyFishRun(runId) {
  if (!runId || typeof runId !== "string") throw new Error("A valid TinyFish run ID is required.");
  const { runsBase } = tinyFishUrls();
  const response = await fetch(`${runsBase}/${encodeURIComponent(runId)}`, {
    headers: { "X-API-Key": process.env.TINYFISH_API_KEY }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || data.error || "TinyFish could not read that policy page.");
  if (["FAILED", "CANCELLED"].includes(data.status)) throw new Error(data.error?.message || "TinyFish could not complete the policy check.");
  const finished = data.status === "COMPLETED";
  return { status: data.status || "PENDING", runId: data.run_id || runId, policyCheck: finished ? verifiedPolicyResult(data.result) : null };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { action, approved, ...claim } = req.body || {};
  // Policy checks use up TinyFish quota and claims are private, so every action
  // needs an account.
  let session;
  try { session = await signedInUser(req); }
  catch (error) { return res.status(error.status || 502).json({ error: error.message }); }

  if (action === "policy_check") {
    try {
      const details = { merchant: compactText(claim.merchant, 160), orderId: compactText(claim.orderId, 160), issue: compactText(claim.issue, 160), transactionDate: compactText(claim.transactionDate, 40) };
      const run = await queueTinyFish({ ...details, portalUrl: claim.portalUrl });
      const runProof = signProof("policy-run", session.user.id, { ...run, ...details });
      return res.status(202).json({ status: "PENDING", runProof, message: "TinyFish is reading the public policy. Nothing was submitted." });
    } catch (error) {
      return res.status(422).json({ error: error.message });
    }
  }

  if (action === "policy_status") {
    try {
      const run = readProof("policy-run", session.user.id, claim.runProof);
      if (!run) throw new Error("This policy check can't be found any more. Please start it again.");
      const result = await getTinyFishRun(run.runId);
      const policyProof = result.policyCheck?.eligible_to_continue === true
        ? signProof("policy", session.user.id, { ...run, policyCheck: result.policyCheck, checkedAt: new Date().toISOString() })
        : null;
      return res.status(200).json({ ...result, policyProof });
    } catch (error) {
      return res.status(422).json({ error: error.message });
    }
  }

  if (action === "create_claim") {
    if (!approved) return res.status(400).json({ error: "Explicit approval is required to create a claim." });
    // The browser can say anything. Only the proofs show that the server really
    // did both checks, for this user, and that both came out well.
    const receipt = readProof("receipt", session.user.id, claim.receiptProof);
    const policy = readProof("policy", session.user.id, claim.policyProof);
    if (!receipt || !policy) {
      return res.status(400).json({ error: "Verified receipt evidence and a matching public policy check are required before creating a claim. They count for two hours, so please run both checks again." });
    }
    const input = claim.claim || {};
    if (!isOwnReceiptFile(input.receiptPath, session.user.id, receipt.file)) {
      return res.status(400).json({ error: "The stored receipt is not the one that was checked. Please verify this receipt first." });
    }
    try {
      const claimId = `CB-${Date.now().toString(36).toUpperCase()}`;
      const savedClaim = await persistClaim(session, input, receipt, policy, claimId);
      return res.status(200).json({
        status: "created",
        claimId,
        claim: savedClaim,
        message: "Your claim packet is saved securely to your account. It has not been sent to the merchant."
      });
    } catch (error) {
      return res.status(422).json({ error: error.message });
    }
  }

  return res.status(400).json({ error: "Unknown claim action." });
}
