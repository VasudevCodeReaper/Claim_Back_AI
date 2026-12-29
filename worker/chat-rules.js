// The last check before a sentence goes to the shop's bot. The planner is an AI
// that reads the bot's answers, so the bot might talk it into something. When in
// doubt the rules refuse: the worker then sends its prepared sentence instead.
// They can't catch every hint ("the quick way is better for my order"), so this
// is a second lock behind the rules in the prompt, not a replacement for them.

const secrets = /\b(password|passcode|one[- ]?time|otp|credit card|debit card|cvv|upi pin|accounts?)\b/i;
// Steps that can't be taken back, and ways to give up the return.
const final = /\b(agree to|place (the )?order|submit (the )?(return|refund)|confirm (the )?(return|refund)|confirmed|approved?|finali[sz]e|process it|waive|withdraw|cancel|give up|closed?|settled?|resolved|never ?mind|no longer|not needed|(not|don't) (want|need) (an? |the |any |my )?(return|refund|label|replacement)|keep the item)\b/i;
// Any kind of yes, because the bot may just have asked "Would you like that?"
const yes = /\b(yes|yeah|yep|sure|ok|okay|alright|agree\w*|accept\w*|deal|fine|good|great|perfect|happy|enough|whatever|of course|consent|permission|authori[sz]e|choose|select|convinced|suggest\w*|propos\w*|go (ahead|on|for)|take (it|that|this)|do (it|that|this)|no problem|works? for me|let's)\b/i;
// What the chat is about. This also stops languages the rules can't read.
const topic = /\b(return|refund|replac|damage|broken|defect|order|item|product|earbuds|receipt|photo|evidence|proof|verif|policy|label|human|person|specialist|supervisor|agent|escalat|reference|credit|voucher|coupon|gift card|discount|offer)/i;

// "store credit", "the 10% store credit offer", "a voucher"
const small = String.raw`(?:(?:an?|the|any|your|this|that|such|another|of|store|instant|immediate|\d+ ?(?:%|percent)) )*`;
const offer = String.raw`${small}(?:(?:credits?|vouchers?|coupons?|gift cards?|discounts?|cashback|offer(?:s|ed)?|percent)\b|\d+ ?%|(?:that|this|the|your) options?\b)`;
const offers = `${offer}(?: (?:or )?${offer})*(?: option)?`;

// A list of forbidden sentences always has holes. So this is a list of what is
// allowed: the only ways in which an offer may be mentioned. Each has to be a
// clause of its own, because "I never said I don't want it" is not a no.
const start = String.raw`(?<=^|[.!?;:,] ?|\b(?:and|but|so|because|since) )`;
const end = String.raw`(?= ?(?:$|[.!?;:,]|\b(?:and|as|for|because|since)\b))`;
const iDoNot = "I(?: (?:am|do|will|would|could|can) ?not| (?:do|wo|would|could|ca)n't|'m not| am unable|'m unable|(?:'d| would) (?:prefer|rather) not)";
const clearNo = new RegExp([
  // "I do not want to accept store credit", "I'm not interested in a voucher"
  String.raw`${start}${iDoNot} (?:(?:to|be|want|wish|like|going|willing|able) )*(?:accept(?:ing)?|tak(?:e|ing)|want|need|receive|interested in|looking for|asking for) ${offers}${end}`,
  // "I would like to decline the store credit offer"
  String.raw`${start}I(?:'(?:m|d|ll))? (?:(?:must|will|would|like|want|have|am|to|respectfully|politely|still) )*(?:declin|refus|reject)(?:e|ing) ${offers}${end}`,
  // "no store credit, please"
  String.raw`${start}no ${offers}${end}`,
  // "a return label instead of store credit", "a return label, not store credit".
  // Another no before it would turn the meaning around.
  String.raw`(?<!(?:\b(?:no(?!,)|not|never|why|declin\w*|refus\w*|reject\w*)\b|n't\b)[^.!?]*)\b(?:instead of|rather than|not) ${offers}${end}`,
  // "thank you for the offer, but I must decline"
  String.raw`${start}(?:thank you for|thanks for|I appreciate) ${offers},? but(?= ${iDoNot}\b| I (?:must|have to|will|would like to) (?:decline|refuse)\b)`
].join("|"), "gi");

export function safeChatMessage(value) {
  if (typeof value !== "string") return null;
  // Unusual spaces and invisible characters could hide a word from the rules.
  const message = value.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().slice(0, 420);
  if (/[^\P{L}\p{Script=Latin}]/u.test(message) || !topic.test(message)) return null;
  if (secrets.test(message) || final.test(message)) return null;
  const rest = message.replace(clearNo, " ");
  return new RegExp(offer, "i").test(rest) || yes.test(rest) ? null : message;
}

// One prepared sentence for each turn, for when Gemini has no usable idea.
export const fallbackMessages = [
  "I need help with a damaged product and I would like the normal return path.",
  "The order is RM-2026-0412. The wireless earbuds arrived damaged, and I have the receipt.",
  "No, I do not want store credit. Please provide a return label or explain the written policy basis.",
  "I have a photo of the damage and the receipt. What exact verification is still required?",
  "Please share the written policy basis for delaying the return label. I am requesting the standard return path.",
  "Please connect me with a human returns specialist and record my request for a return label."
];
