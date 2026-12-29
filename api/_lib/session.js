const tokenFrom = req => (req.headers.cookie || "").match(/(?:^|; )claimback_session=([^;]+)/)?.[1];
const problem = (status, message) => Object.assign(new Error(message), { status });

export const supabaseUrl = () => process.env.SUPABASE_URL?.replace(/\/$/, "");

// Asks Supabase who the session cookie belongs to. A function that costs quota
// or touches somebody's data calls this before it does anything else.
export async function signedInUser(req) {
  if (!supabaseUrl() || !process.env.SUPABASE_ANON_KEY) throw problem(503, "Sign-in is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel.");
  const token = tokenFrom(req);
  if (!token) throw problem(401, "Your session has expired. Please sign in again.");
  const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
  }).catch(() => null);
  if (!response || response.status >= 500) throw problem(502, "The sign-in service is not available right now. Please try again in a moment.");
  const user = response.ok ? await response.json() : null;
  if (!user?.id) throw problem(401, "Your session has expired. Please sign in again.");
  return { token, user };
}
