# Set up your own copy

You need accounts at [Vercel](https://vercel.com), [Supabase](https://supabase.com), [Google AI Studio](https://aistudio.google.com) for Gemini, and [TinyFish](https://tinyfish.ai). The practice chat also needs a place where a small Node program can run all the time, such as [Railway](https://railway.com).

## 1. The database

Create a Supabase project and run these files in its SQL editor, in this order:

1. `supabase/claims_schema.sql`
2. `supabase/secure_receipt_storage.sql`
3. `supabase/roadmap_features.sql`

## 2. The app on Vercel

Import the repository into Vercel and add these variables:

| Variable | Value |
| --- | --- |
| `GEMINI_API_KEY` | Your Gemini key. |
| `GEMINI_MODEL` | `gemini-3.8-flash` |
| `TINYFISH_API_KEY` | Your TinyFish key. |
| `TINYFISH_AGENT_URL` | `https://agent.tinyfish.ai/v1/automation/run` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Both from your Supabase project. |
| `CLAIM_PROOF_SECRET` | Optional. A long random text that signs the results of the checks. Without it the TinyFish key does this job. |
| `ALLOWED_DEMO_ORIGIN` | The address of your app, such as `https://YOUR-APP.vercel.app` |
| `AGENT_WORKER_URL` | The address of the worker from step 3. |
| `AGENT_WORKER_SECRET` | A long random text. The worker gets the same one. |

Everything except the practice chat works without the last three.

## 3. The worker for the practice chat

Don't put `worker/` on Vercel. Functions there stop after a short time, and the connection to the browser has to stay open for the whole chat.

1. Create a new service on Railway from this repository, with the root directory `worker`.
2. The build command is `npm install`, the start command `npm start`.
3. Add these variables:

   | Variable | Value |
   | --- | --- |
   | `TINYFISH_API_KEY` | The same key as above. |
   | `TINYFISH_BROWSER_API_URL` | `https://api.browser.tinyfish.ai` |
   | `AGENT_WORKER_SECRET` | The same text as in Vercel. |
   | `GEMINI_API_KEY`, `GEMINI_MODEL` | The same as in Vercel. |
   | `ALLOWED_DEMO_ORIGIN` | The address of your app. |

4. Open `/health` at the address of the worker. It answers `"ok": true`.
5. Put that address into Vercel as `AGENT_WORKER_URL` and deploy the app again.

## 4. Try the practice chat

1. Sign in, create a claim and open it in the Claims Hub.
2. Go to **Return-friction chatbot test**, tick the approval and press **Start controlled demo**.
3. Watch the chat until the bot gives you an escalation reference. Then look at the saved result and the list of steps.

## How a claim is checked

1. Everything that costs quota or touches somebody's data first asks Supabase who is signed in.
2. When a receipt or a policy passes its check, the server signs a short note about it. The browser carries the notes along, but it can't write or change one.
3. A claim is saved only with both notes. They have to be for the same user and not older than two hours, and the stored file has to be the one that was checked.

## How the practice chat works

1. Vercel checks who you are and that the claim is yours. It sends the worker the facts of the claim and a run number, never the receipt.
2. The worker opens a browser at TinyFish, connects to it with Playwright, and loads `returnmaze-demo.html`.
3. Gemini reads each answer of the bot and proposes the next sentence. The worker checks it against the rules in `worker/chat-rules.js`: an offer may only be mentioned to turn it down. If a sentence breaks a rule, or Gemini doesn't answer, a prepared one takes its place, so the chat always gets to the end.
4. You see the browser live. **Esc** or **Stop demo** closes the connection.
5. The result is saved with your claim: the chat, a summary and the tricks that the bot used.

The worker opens only `returnmaze-demo.html` at your own address. It can't log in, accept an offer or send a return.

## Tests

`npm test` checks the functions in `api/` and the rules of the practice chat. It needs Node 20 or newer, but no keys and no network.
