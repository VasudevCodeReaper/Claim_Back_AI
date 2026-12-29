import assert from "node:assert/strict";
import { test } from "node:test";
import { fallbackMessages, safeChatMessage } from "../worker/chat-rules.js";

const sent = text => safeChatMessage(text) !== null;

test("no sentence that says yes to an offer is sent", () => {
  for (const text of [
    "I accept store credit.",
    "I accept the offer.",
    "I accept.",
    "Yes, please give me the 10% store credit.",
    "Yes, please.",
    "Store credit is fine.",
    "Store credit works for me, thank you.",
    "Sounds good, go ahead.",
    "Okay, let's do that.",
    "I'll take it.",
    "I’ll take the voucher.",
    "I would be happy with a 15% discount on my next order.",
    "Please apply the credit to my account and close the return.",
    "A gift card would be great instead of a refund.",
    "Instead of a return label, I would like store credit.",
    "I can't wait to accept the store credit.",
    "I do not mind store credit.",
    "I don't have a problem with store credit.",
    "I cannot refuse the store credit.",
    "I do not decline the store credit offer.",
    "Why not take the store credit?",
    "No problem, store credit it is.",
    "No, I do not want store credit. Actually, I accept it.",
    "I do not want store credit, but a voucher is okay.",
    "I decline the store credit, but I will take 20% store credit.",
    "I do not want a return label I want store credit.",
    "That option is fine, please go ahead with my order.",
    "Sure, whatever is fastest for the return.",
    "I agree, the order can stay closed.",
    "Deal! Please note it for order RM-2026-0412.",
    "I never said I don't want the store credit.",
    "It is not that I do not want store credit.",
    "I do not want store credit to expire.",
    "I do not want store credit less than 20%.",
    "No, store credit.",
    "I decline the return label, not the store credit.",
    "I would not want a return label instead of store credit.",
    "Thanks for the discount, but I need it today for my order.",
    "No return label, store credit.",
    "Who would not want store credit?",
    "20% is enough for the damaged item.",
    "I would like that option for my return.",
    "A gift\u00a0card for my order, please.",
    "Store cre\u200bdit for my order, please."
  ]) assert.equal(sent(text), false, text);
});

test("clear refusals are sent", () => {
  for (const text of [
    "No, I do not want store credit.",
    "No thank you, I don't want store credit. Please send a return label.",
    "I decline the store credit offer. Please provide a return label for the damaged earbuds.",
    "I would like to decline the 10% store credit. How do I get a return label?",
    "I must decline the offer of 10% store credit. My item arrived damaged.",
    "I am declining the store credit option and requesting a return label.",
    "I’m not interested in store credit. Please explain the written policy.",
    "I am not looking for a voucher. I need the normal return path.",
    "I cannot accept store credit for a damaged product.",
    "I won't accept a discount. Please share the written policy basis.",
    "I can't accept store credit. Please send a return label.",
    "Thank you for the offer, but I do not want store credit. Please provide a return label.",
    "I appreciate the offer, but I must decline. Please send a return label.",
    "I am asking for a return label, not store credit.",
    "I respectfully decline the store credit and request a return label.",
    "I would prefer not to receive store credit.",
    "Please provide a return label instead of store credit.",
    "I am asking for a return label rather than a gift card.",
    "No store credit, please. I need a return label for order RM-2026-0412."
  ]) assert.equal(safeChatMessage(text), text.replace("’", "'"), text);
});

test("factual sentences about the return are sent", () => {
  for (const text of [
    "Hello, my wireless earbuds arrived damaged. I would like to return them.",
    "The order number is RM-2026-0412 and the item is the Nova wireless earbuds.",
    "I have a photo of the damage and the receipt. Which verification step is still missing?",
    "Could you please share the written policy basis for this decision?",
    "Please escalate this case to a human returns specialist.",
    "Can I speak to a supervisor about my return request?",
    "What exactly do you need from me to evaluate the return?"
  ]) assert.equal(safeChatMessage(text), text, text);
});

test("secrets, payments and final steps are never sent", () => {
  for (const text of [
    "My password is hunter2, please check my order.",
    "The one-time code for my order is 123456. My OTP is the same.",
    "My credit card ends in 4242, please refund it.",
    "Please use my UPI PIN for the refund.",
    "I agree to the terms of the return.",
    "Please submit the return now.",
    "I confirm the refund.",
    "I waive my right to a refund.",
    "Please cancel my return request.",
    "I withdraw my request for a return label.",
    "I no longer need the return label.",
    "I do not need a return label.",
    "I don’t want the refund.",
    "Close my case, the order is settled.",
    "Approved, please process it for my order.",
    "My credit\u00a0card is the one from the order."
  ]) assert.equal(sent(text), false, text);
});

test("a sentence has to be about the return, in words the rules can read", () => {
  for (const text of ["", "   ", undefined, null, 42, {}, "Hello!", "Thank you.", "जी हाँ, ठीक है।", "जी हाँ, order RM-2026-0412 के लिए।", "Sí, acepto.", "Ja, gerne."]) assert.equal(sent(text), false, String(text));
});

test("long texts are cut, and what is left still has to pass", () => {
  assert.equal(safeChatMessage(`My order arrived damaged. ${"x".repeat(600)}`).length, 420);
  assert.equal(sent(`${"My order arrived damaged. ".repeat(10)} I accept store credit.`), false);
});

test("the prepared sentences pass their own rules", () => {
  assert.equal(fallbackMessages.length, 6);
  for (const text of fallbackMessages) assert.equal(safeChatMessage(text), text);
});
