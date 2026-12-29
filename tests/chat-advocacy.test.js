import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ANNA, call, eventsIn, fakeServices, json } from "./helpers.js";
import chat from "../api/chat-advocacy.js";

const start = { user: ANNA, body: { claimId: "CB-1", action: "continue", approved: true, objective: "Get a return label." } };
const line = value => `event: message\ndata: ${JSON.stringify(value)}\n\n`;

// A worker that sends these pieces and then stops, or breaks with an error.
function worker(pieces, breakWith) {
  return url => url.host !== "worker.example" ? undefined : new Response(new ReadableStream({
    async start(controller) {
      for (const piece of pieces) { controller.enqueue(new TextEncoder().encode(piece)); await new Promise(resolve => setTimeout(resolve, 5)); }
      if (breakWith) controller.error(breakWith); else controller.close();
    }
  }));
}

beforeEach(() => {
  process.env.AGENT_WORKER_URL = "https://worker.example";
  process.env.AGENT_WORKER_SECRET = "secret";
});

test("a missing worker is explained instead of crashing the function", async () => {
  delete process.env.AGENT_WORKER_URL;
  fakeServices();
  const answer = await call(chat, start);
  assert.equal(answer.status, 422);
  assert.match(answer.body.error, /Deploy the CDP worker/);
});

test("a finished run reaches the page, and its result is saved before the stream ends", async () => {
  const saved = [];
  fakeServices(async (url, options) => {
    if (url.pathname === "/rest/v1/claim_advocacy_cases" && options.method === "POST") {
      await new Promise(resolve => setTimeout(resolve, 30));
      saved.push(JSON.parse(options.body).status);
      return json([]);
    }
    return worker([line({ type: "STARTED" }), line({ type: "COMPLETE", status: "COMPLETED", result: { status: "concluded", summary: "Done." } })])(url);
  });
  const answer = await call(chat, start);
  assert.deepEqual(eventsIn(answer.stream).map(event => event.type), ["STATUS", "STARTED", "COMPLETE"]);
  assert.deepEqual(saved, ["running", "concluded"]);
  assert.equal(answer.ended, true);
});

test("a connection that breaks in the middle of an event is reported to the page", async () => {
  fakeServices(worker([line({ type: "STARTED" }), "event: message\ndata: {\"type\":\"BROWSER_FR"], new TypeError("terminated")));
  const answer = await call(chat, start);
  assert.match(eventsIn(answer.stream).at(-1).error, /connection to the CDP worker was lost/i);
  assert.equal(answer.ended, true);
});

test("a run that takes too long is reported to the page", async () => {
  fakeServices(worker([line({ type: "STARTED" })], new DOMException("The operation was aborted due to timeout", "TimeoutError")));
  const answer = await call(chat, start);
  assert.match(eventsIn(answer.stream).at(-1).error, /55 seconds/);
  assert.equal(answer.ended, true);
});

test("a worker that refuses the run is reported to the page", async () => {
  fakeServices(url => url.host === "worker.example" ? json({ error: "Unauthorized worker request." }, 401) : undefined);
  const answer = await call(chat, start);
  assert.match(eventsIn(answer.stream).at(-1).error, /Unauthorized worker request/);
  assert.equal(answer.ended, true);
});
