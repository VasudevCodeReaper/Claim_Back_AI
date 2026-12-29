// Files in api/_lib are shared code. Vercel doesn't turn them into addresses.
import { createHash } from "node:crypto";

// The SHA-256 of a file. Change a single byte and it is a different one.
export const fingerprint = bytes => createHash("sha256").update(bytes).digest("hex");

// Every user has a folder of their own, so a receipt is stored as
// "<user id>/<time>-<fingerprint>-<file name>". The fingerprint tells later
// whether this is the file that was checked.
export function newReceiptPath(userId, bytes, name) {
  const safeName = String(name || "receipt").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").slice(-120);
  return `${userId}/${Date.now().toString(36)}-${fingerprint(bytes)}-${safeName}`;
}

// Only exactly "<user id>/<file name>" is accepted. Looking at the start is not
// enough: "<my id>/../<your id>/receipt.pdf" starts with my id too, but the two
// dots lead out of my folder again.
export function isOwnReceiptPath(path, userId) {
  if (typeof path !== "string" || !userId) return false;
  const [folder, name, ...more] = path.split("/");
  return folder === userId && more.length === 0 && /^[\w-][\w.-]*$/.test(name || "");
}

export const isOwnReceiptFile = (path, userId, file) => isOwnReceiptPath(path, userId) && path.split("/")[1].split("-")[1] === file;
