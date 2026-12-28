# ClaimBack AI

Something you bought arrived broken, and you want your money back. ClaimBack reads the receipt, checks the shop's refund policy and puts everything you need into one claim. It never writes to a shop. That part stays with you.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/VasudevCodeReaper/Claim_Back_AI/main/docs/img/maze.png">
  <img src="docs/img/maze.webp" width="100%" alt="A receipt finds its way through a maze. Every answer of the shop's bot is a dead end: store credit, 10% store credit, additional verification, cannot validate it, does not display. Then ClaimBack asks for a human specialist, gets the reference RM-ESC-8842 and is out.">
</picture>

<sub>The practice chat, recorded from this project. The shop and its bot are part of it, and they are difficult on purpose.</sub>

**[Open the app](https://claimbackai-delta.vercel.app)**

## What it does

1. **It reads the receipt.** You allow it first. Gemini then finds the shop, the order number, the date and the amount, and you check every field.
2. **It reads the refund policy.** TinyFish opens the shop's public page and tells you if your case fits, what you have to show, and by when.
3. **It builds the claim,** but only if both fit. The claim, the receipt and a list of every step are kept in your own account.
4. **You send it.** ClaimBack gives you a text to copy. You note when you sent it and how much came back.

## The practice chat

Some shops hide behind a bot that offers store credit and wants one more proof, again and again. In ClaimBack you can watch how to get past one, live in a real browser. Gemini picks the next sentence, and fixed rules check it before it is sent: no passwords, no payment details, no saying yes to an offer. Press Esc and it stops.

This works only with ReturnMaze, the practice shop. Every other address is refused.

## How it is built

| Part | Job |
| --- | --- |
| `public/` | The pages, in plain HTML and JavaScript. |
| `api/` | Vercel functions for sign-in, receipts, policies and claims. The keys stay here, out of the browser. |
| `supabase/` | The tables. Everyone can see only their own claims. |
| `worker/` | Runs the practice chat with Playwright. It has to stay connected for the whole chat, so it is a small service of its own. |

[Set up your own copy](docs/setup.md)

## Limits

ClaimBack can't promise you a refund, and it gives no legal advice. Check what the AI has read before you use it.
