// Stands in for Vercel, Supabase, Gemini and TinyFish, so the functions in api/
// can be tested without keys and without a network.

process.env.SUPABASE_URL = "https://db.example";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.GEMINI_API_KEY = "gemini-key";
process.env.TINYFISH_API_KEY = "tinyfish-key";
process.env.ALLOWED_DEMO_ORIGIN = "https://app.example";

export const ANNA = { id: "11111111-aaaa-4aaa-8aaa-111111111111", cookie: "claimback_session=anna" };
export const BEN = { id: "22222222-bbbb-4bbb-8bbb-222222222222", cookie: "claimback_session=ben" };

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

// Answers requests like the real services. `extra` can take over an address:
// it gets (url, options) and returns a Response, or nothing to pass.
export function fakeServices(extra = () => undefined) {
  const calls = [];
  globalThis.fetch = async (address, options = {}) => {
    const url = new URL(address);
    calls.push({ method: options.method || "GET", host: url.host, path: url.pathname, query: url.search, body: options.body });
    const own = await extra(url, options);
    if (own) return own;
    if (url.pathname === "/auth/v1/user") {
      const user = [ANNA, BEN].find(item => options.headers.Authorization === `Bearer ${item.cookie.split("=")[1]}`);
      return user ? json({ id: user.id }) : json({ message: "invalid token" }, 401);
    }
    if (url.pathname === "/rest/v1/claims" && options.method === "POST") return json([{ id: "row-1", created_at: "2026-12-01T10:00:00Z", ...JSON.parse(options.body) }], 201);
    if (url.pathname === "/rest/v1/claims") return json([{ id: "row-1", claim_id: "CB-1" }]);
    if (url.pathname.startsWith("/rest/v1/")) return json([]);
    if (url.pathname.startsWith("/storage/v1/object/sign/")) return json({ signedURL: "/object/sign/x?token=t" });
    if (url.pathname.startsWith("/storage/v1/object/")) return json({ Key: "stored" });
    throw new Error(`Unexpected request to ${url.href}`);
  };
  return calls;
}

// Runs a function the way Vercel does and collects what it sends back.
export async function call(handler, { method = "POST", user, body, query } = {}) {
  const answer = { status: 200, body: undefined, stream: "", ended: false };
  const res = {
    headersSent: false,
    setHeader() { if (this.headersSent) throw new Error("Headers were already sent."); },
    flushHeaders() { this.headersSent = true; },
    write(text) { if (answer.ended) throw new Error("Written after the end."); this.headersSent = true; answer.stream += text; },
    end() { this.headersSent = true; answer.ended = true; },
    status(code) { if (this.headersSent) throw new Error("Headers were already sent."); answer.status = code; return this; },
    json(value) { if (this.headersSent) throw new Error("Headers were already sent."); answer.body = value; this.end(); return this; }
  };
  await handler({ method, headers: user ? { cookie: user.cookie } : {}, body, query }, res);
  return answer;
}

// Reads a live stream exactly like public/index.html does.
export function eventsIn(stream) {
  return stream.split(/\r?\n\r?\n/).slice(0, -1).flatMap(block => {
    const data = block.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
    try { return [JSON.parse(data)]; } catch { return []; }
  });
}
