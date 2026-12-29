import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { ANNA, BEN, call, fakeServices, json } from "./helpers.js";
import analyze from "../api/analyze.js";
import claim from "../api/claim.js";
import receipts from "../api/receipts.js";

const file = (text, name = "receipt.png") => ({ name, type: "image/png", size: text.length, dataUrl: `data:image/png;base64,${Buffer.from(text).toString("base64")}` });
const GOOD = file("a good receipt"), OTHER = file("another picture");
const details = { merchant: "Shop", orderId: "A-1", issue: "Product arrived damaged", transactionDate: "2026-11-02", portalUrl: "https://shop.example/returns" };
const reading = { receiptCheck: "verified", eligibleToProceed: true, merchant: "Shop", orderId: "A-1", amount: 500, evidence: ["Order A-1", "Total 500"] };
const policy = { policy_found: true, eligible_to_continue: true, eligibility_summary: "Damaged items can go back within 30 days." };

let readings, policies, calls;
beforeEach(() => {
  mock.timers.reset();
  delete process.env.CLAIM_PROOF_SECRET;
  readings = [reading]; policies = { "run-1": policy };
  calls = fakeServices((url, options) => {
    if (url.host === "generativelanguage.googleapis.com") return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(readings.length > 1 ? readings.shift() : readings[0]) }] } }] });
    if (url.pathname === "/v1/automation/run-async") return json({ run_id: "run-1" });
    if (url.pathname.startsWith("/v1/runs/")) { const id = url.pathname.split("/").at(-1); return policies[id] ? json({ run_id: id, status: "COMPLETED", result: policies[id] }) : json({ run_id: id, status: "RUNNING" }); }
  });
});

const post = (handler, user, body) => call(handler, { user, body });
const read = async (receipt = GOOD, user = ANNA, more = {}) => (await post(analyze, user, { ...details, receipt, ...more })).body;
const store = async (receipt = GOOD, user = ANNA) => (await post(receipts, user, { receipt })).body.path;
async function checkPolicy(user = ANNA, about = details) {
  const started = await post(claim, user, { action: "policy_check", ...about });
  return (await post(claim, user, { action: "policy_status", runProof: started.body.runProof })).body;
}
// What public/index.html sends when "Save my claim packet" is pressed.
const request = (receiptProof, policyProof, receiptPath, more = {}) => ({ action: "create_claim", approved: true, receiptProof, policyProof, claim: { ...details, amount: 500, currency: "INR", problemDetails: "It is broken.", receiptName: "receipt.png", receiptPath, receiptContentType: "image/png", ...more } });
const save = (user, ...parts) => post(claim, user, request(...parts));
const savedRow = () => JSON.parse(calls.find(item => item.method === "POST" && item.path === "/rest/v1/claims")?.body || "null");

test("a claim is saved once the receipt and the policy were checked", async () => {
  const answer = await save(ANNA, (await read()).receiptProof, (await checkPolicy()).policyProof, await store());
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  const row = savedRow();
  assert.equal(row.user_id, ANNA.id);
  assert.equal(row.receipt_check, "verified");
  assert.deepEqual(row.evidence, reading.evidence);
  assert.equal(row.policy_url, details.portalUrl);
  assert.equal(row.policy_check.eligibility_summary, policy.eligibility_summary);
  assert.equal(row.policy_check.checkedAt, row.policy_checked_at);
  assert.equal(row.amount, 500);
  assert.equal(row.problem_details, "It is broken.");
});

test("the details can also come from an extraction that the user went on to edit", async () => {
  const extracted = await read(GOOD, ANNA, { intent: "extract_receipt" });
  assert.equal((await save(ANNA, extracted.receiptProof, (await checkPolicy()).policyProof, await store())).status, 200);
});

test("saying that everything was checked is not enough", async () => {
  const path = await store();
  const claimed = { receiptCheck: "verified", eligibleToProceed: true, policyEligible: true, policyCheck: policy };
  for (const [receiptProof, policyProof] of [[], ["yes", "yes"], [true, true], [{}, {}], ["", ""], [".", "."], ["a.b", "a.b"]]) {
    const answer = await post(claim, ANNA, { ...request(receiptProof, policyProof, path, claimed), ...claimed });
    assert.equal(answer.status, 400);
    assert.equal(savedRow(), null);
  }
});

test("each of the two checks is needed", async () => {
  const { receiptProof } = await read(), { policyProof } = await checkPolicy(), path = await store();
  assert.equal((await save(ANNA, receiptProof, undefined, path)).status, 400);
  assert.equal((await save(ANNA, undefined, policyProof, path)).status, 400);
  assert.equal((await save(ANNA, policyProof, receiptProof, path)).status, 400);
  assert.equal((await save(ANNA, receiptProof, receiptProof, path)).status, 400);
  assert.equal(savedRow(), null);
});

test("there is no proof for a receipt or a policy that did not pass", async () => {
  for (const bad of [{ receiptCheck: "needs_review" }, { receiptCheck: "rejected" }, { eligibleToProceed: false }, { receiptCheck: "VERIFIED" }]) {
    readings = [{ ...reading, ...bad, receiptProof: "made up by the model" }];
    const answer = await read();
    assert.equal(answer.eligibleToProceed, false);
    assert.ok(!answer.receiptProof);
  }
  policies["run-1"] = { ...policy, eligible_to_continue: false, policyProof: "made up by the page" };
  const answer = await checkPolicy();
  assert.equal(answer.status, "COMPLETED");
  assert.ok(!answer.policyProof);
  delete policies["run-1"];
  assert.ok(!(await checkPolicy()).policyProof);
});

test("proofs can't be changed, or used by somebody else", async () => {
  const { receiptProof } = await read(), { policyProof } = await checkPolicy(), path = await store();
  const forged = proof => { const [note, seal] = proof.split("."); return `${Buffer.from(Buffer.from(note, "base64url").toString().replaceAll(ANNA.id, BEN.id)).toString("base64url")}.${seal}`; };
  const bensPath = await store(GOOD, BEN);
  assert.equal((await save(BEN, receiptProof, policyProof, bensPath)).status, 400);
  assert.equal((await save(BEN, forged(receiptProof), forged(policyProof), bensPath)).status, 400);
  const flipped = proof => proof.slice(0, 10) + (proof[10] === "A" ? "B" : "A") + proof.slice(11);
  assert.equal((await save(ANNA, flipped(receiptProof), policyProof, path)).status, 400);
  assert.equal((await save(ANNA, receiptProof, flipped(policyProof), path)).status, 400);
  assert.equal(savedRow(), null);
});

test("the stored file has to be the one that was checked", async () => {
  const { receiptProof } = await read(), { policyProof } = await checkPolicy();
  const goodPath = await store(), fingerprint = goodPath.split("/")[1].split("-")[1];
  const wrong = [
    await store(OTHER),
    await store({ ...OTHER, name: `${fingerprint}.png` }),
    await store(GOOD, BEN),
    `${ANNA.id}/../${goodPath}`,
    undefined
  ];
  for (const path of wrong) {
    const answer = await save(ANNA, receiptProof, policyProof, path);
    assert.equal(answer.status, 400, String(path));
    assert.match(answer.body.error, /receipt/i);
  }
  assert.equal(savedRow(), null);
});

test("what was checked is what is saved", async () => {
  const { policyProof } = await checkPolicy(ANNA, { ...details, orderId: "A-1", portalUrl: "https://shop.example/returns" });
  await save(ANNA, (await read()).receiptProof, policyProof, await store(), {
    merchant: "Another shop", orderId: "B-2", issue: "Never arrived", transactionDate: "2020-01-01", portalUrl: "https://evil.example/",
    policyCheck: { eligible_to_continue: true, eligibility_summary: "Everything is refunded twice." }, evidence: ["invented"], receiptCheck: "invented"
  });
  const row = savedRow();
  assert.deepEqual([row.merchant, row.order_id, row.issue, row.transaction_date, row.policy_url], [details.merchant, details.orderId, details.issue, details.transactionDate, details.portalUrl]);
  assert.equal(row.policy_check.eligibility_summary, policy.eligibility_summary);
  assert.deepEqual(row.evidence, reading.evidence);
  assert.equal(row.receipt_check, "verified");
});

test("the result of a policy check goes only to the person who started it", async () => {
  const started = await post(claim, ANNA, { action: "policy_check", ...details });
  for (const [user, body] of [[BEN, { runProof: started.body.runProof }], [ANNA, { runId: "run-1" }], [ANNA, {}]]) {
    const before = calls.length;
    const answer = await post(claim, user, { action: "policy_status", ...body });
    assert.equal(answer.status, 422);
    assert.ok(!calls.slice(before).some(item => item.path.startsWith("/v1/runs/")), "TinyFish was asked");
  }
});

test("proofs run out after two hours", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T10:00:00Z") });
  const { receiptProof } = await read(), { policyProof } = await checkPolicy(), path = await store();
  mock.timers.setTime(new Date("2026-12-01T11:59:00Z").getTime());
  const intime = await save(ANNA, receiptProof, policyProof, path);
  assert.equal(intime.status, 200);
  assert.equal(savedRow().policy_checked_at, "2026-12-01T10:00:00.000Z", "the time of the check, not of saving");
  mock.timers.setTime(new Date("2026-12-01T12:01:00Z").getTime());
  const late = await save(ANNA, receiptProof, policyProof, path);
  assert.equal(late.status, 400);
  assert.match(late.body.error, /two hours/);
});

test("proofs stop working when the secret changes", async () => {
  process.env.CLAIM_PROOF_SECRET = "first";
  const { receiptProof } = await read(), { policyProof } = await checkPolicy(), path = await store();
  assert.equal((await save(ANNA, receiptProof, policyProof, path)).status, 200);
  process.env.CLAIM_PROOF_SECRET = "second";
  assert.equal((await save(ANNA, receiptProof, policyProof, path)).status, 400);
});

test("without any secret nothing can be proved, but receipts can still be read", async () => {
  const { policyProof } = await checkPolicy(), path = await store();
  const key = process.env.TINYFISH_API_KEY;
  delete process.env.TINYFISH_API_KEY;
  try {
    const answer = await read();
    assert.equal(answer.eligibleToProceed, true);
    assert.ok(!answer.receiptProof);
    assert.equal((await save(ANNA, answer.receiptProof, policyProof, path)).status, 400);
  } finally { process.env.TINYFISH_API_KEY = key; }
});
