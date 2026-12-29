import { createHmac, timingSafeEqual } from "node:crypto";

// A proof is a note that the server signs and the browser only carries back,
// like a stamped ticket: "this receipt of this user was verified". So the
// server can rely on its own earlier checks without storing them. Nobody can
// write or change a note, because the right signature needs the secret.
const VALID_FOR = 2 * 60 * 60 * 1000;

function sealOf(note) {
  // A secret of its own is cleanest. Without one, the TinyFish key signs: every
  // copy of the app that can check a policy has it, and it stays on the server.
  const secret = process.env.CLAIM_PROOF_SECRET || process.env.TINYFISH_API_KEY;
  return secret ? createHmac("sha256", secret).update(`claimback-proof:${note}`).digest() : null;
}

export function signProof(kind, userId, facts) {
  const note = Buffer.from(JSON.stringify({ kind, userId, validUntil: Date.now() + VALID_FOR, facts })).toString("base64url");
  const seal = sealOf(note);
  return seal && `${note}.${seal.toString("base64url")}`;
}

// Gives back the facts, or null if the proof is not real, too old, of another
// kind or made out to somebody else.
export function readProof(kind, userId, proof) {
  const [note, seal, ...more] = typeof proof === "string" ? proof.split(".") : [];
  const expected = note && seal && more.length === 0 ? sealOf(note) : null;
  if (!expected) return null;
  const given = Buffer.from(seal, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const { facts, ...about } = JSON.parse(Buffer.from(note, "base64url").toString());
  return about.kind === kind && about.userId === userId && Date.now() < about.validUntil ? facts : null;
}
