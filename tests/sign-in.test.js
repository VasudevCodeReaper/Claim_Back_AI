import assert from "node:assert/strict";
import { test } from "node:test";
import { ANNA, call, fakeServices } from "./helpers.js";
import analyze from "../api/analyze.js";
import chat from "../api/chat-advocacy.js";
import claim from "../api/claim.js";
import claimEvents from "../api/claim-events.js";
import claims from "../api/claims.js";
import receipts from "../api/receipts.js";

const receipt = { name: "a.png", type: "image/png", size: 3, dataUrl: "data:image/png;base64,AAAA" };
const portalUrl = "https://shop.example/returns";
const paid = {
  "reading a receipt": [analyze, { body: { receipt } }],
  "reading only the details of a receipt": [analyze, { body: { intent: "extract_receipt", receipt } }],
  "starting a policy check": [claim, { body: { action: "policy_check", portalUrl } }],
  "asking for the result of a policy check": [claim, { body: { action: "policy_status", runId: "run-1" } }],
  "saving a claim": [claim, { body: { action: "create_claim", approved: true, claim: {} } }]
};
const privateData = {
  "listing claims": [claims, { method: "GET" }],
  "deleting a claim": [claims, { method: "DELETE", query: { claimId: "CB-1" } }],
  "reading the log of a claim": [claimEvents, { method: "GET", query: { claimId: "CB-1" } }],
  "opening a receipt": [receipts, { method: "GET", query: { path: `${ANNA.id}/a.png` } }],
  "storing a receipt": [receipts, { body: { receipt } }],
  "starting the practice chat": [chat, { body: { claimId: "CB-1", approved: true } }]
};

for (const [what, [handler, request]] of Object.entries({ ...paid, ...privateData })) {
  test(`${what} needs a sign-in`, async () => {
    for (const user of [undefined, { cookie: "claimback_session=expired" }, { cookie: "other=anna" }]) {
      const calls = fakeServices();
      const answer = await call(handler, { ...request, user });
      assert.ok([401, 422].includes(answer.status), `answered ${answer.status}`);
      assert.match(answer.body.error, /sign in/i);
      assert.deepEqual(calls.filter(item => item.path !== "/auth/v1/user"), [], "a service was asked before the sign-in was checked");
    }
  });
}

test("a request without a sign-in to a paid service is answered with 401", async () => {
  for (const [handler, request] of Object.values(paid)) {
    fakeServices();
    assert.equal((await call(handler, request)).status, 401);
  }
});
