import assert from "node:assert/strict";
import { test } from "node:test";
import { ANNA, BEN, call, fakeServices, json } from "./helpers.js";
import claims from "../api/claims.js";
import receipts from "../api/receipts.js";

const png = Buffer.from("a picture");
const upload = name => ({ user: ANNA, body: { receipt: { name, type: "image/png", size: png.length, dataUrl: `data:image/png;base64,${png.toString("base64")}` } } });
const storageCalls = calls => calls.filter(item => item.path.startsWith("/storage/"));

// Every one of these starts with Anna's id or tries to look like it.
const foreignPaths = [
  `${BEN.id}/receipt.pdf`,
  `${ANNA.id}/../${BEN.id}/receipt.pdf`,
  `${ANNA.id}/./../${BEN.id}/receipt.pdf`,
  `${ANNA.id}/..`,
  `${ANNA.id}/.`,
  `${ANNA.id}/%2e%2e/${BEN.id}/receipt.pdf`,
  `${ANNA.id}/..\\${BEN.id}\\receipt.pdf`,
  `${ANNA.id}//receipt.pdf`,
  `${ANNA.id}/folder/receipt.pdf`,
  `${ANNA.id}/receipt.pdf?x=1`,
  `${ANNA.id}/receipt.pdf#x`,
  `${ANNA.id}/`,
  ANNA.id,
  `/${ANNA.id}/receipt.pdf`,
  "",
  undefined,
  [`${ANNA.id}/receipt.pdf`, `${BEN.id}/receipt.pdf`]
];

for (const method of ["GET", "DELETE"]) {
  test(`${method} refuses every path outside the user's own folder`, async () => {
    for (const path of foreignPaths) {
      const calls = fakeServices();
      const answer = await call(receipts, { method, user: ANNA, query: { path } });
      assert.equal(answer.status, 422, String(path));
      assert.match(answer.body.error, /do not have access/);
      assert.deepEqual(storageCalls(calls), [], `asked the storage for ${path}`);
    }
  });
}

test("a stored receipt can be opened and deleted by its owner", async () => {
  for (const name of ["my receipt (1).png", "..", "../../x.png", "रसीद.png", "a.b.c.PNG", "x".repeat(300)]) {
    const calls = fakeServices();
    const { status, body: { path } } = await call(receipts, upload(name));
    assert.equal(status, 201);
    assert.equal(storageCalls(calls)[0].path, `/storage/v1/object/claimback-receipts/${path}`);
    assert.equal((await call(receipts, { method: "GET", user: ANNA, query: { path } })).status, 200, path);
    assert.equal((await call(receipts, { method: "DELETE", user: ANNA, query: { path } })).status, 200, path);
    assert.equal((await call(receipts, { method: "GET", user: BEN, query: { path } })).status, 422, path);
  }
});

test("receipts stored before this check still open", async () => {
  fakeServices();
  const path = `${ANNA.id}/mgk2x9ab-0b7e4a52-3f6e-4c1d-9a55-7e1f0c2d3b4a-invoice_2026-10-17.pdf`;
  assert.equal((await call(receipts, { method: "GET", user: ANNA, query: { path } })).status, 200);
});

test("deleting a claim removes its own receipt, but never a file of somebody else", async () => {
  const run = async receipt_path => {
    const calls = fakeServices((url, options) => url.pathname === "/rest/v1/claims" && !options.method ? json([{ id: "row-1", receipt_path }]) : undefined);
    const answer = await call(claims, { method: "DELETE", user: ANNA, query: { claimId: "CB-1" } });
    return { status: answer.status, storage: storageCalls(calls).map(item => item.path), claim: calls.some(item => item.method === "DELETE" && item.path === "/rest/v1/claims") };
  };
  assert.deepEqual(await run(`${ANNA.id}/receipt.pdf`), { status: 200, storage: [`/storage/v1/object/claimback-receipts/${ANNA.id}/receipt.pdf`], claim: true });
  assert.deepEqual(await run(`${ANNA.id}/../${BEN.id}/receipt.pdf`), { status: 200, storage: [], claim: true });
  assert.deepEqual(await run(null), { status: 200, storage: [], claim: true });
});
