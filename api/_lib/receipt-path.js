// Files in api/_lib are shared code. Vercel doesn't turn them into addresses.

// Every user has a folder of their own, so a receipt is stored as
// "<user id>/<file name>". Only exactly that form is accepted. Looking at the
// start is not enough: "<my id>/../<your id>/receipt.pdf" starts with my id
// too, but the two dots lead out of my folder again.
export function isOwnReceiptPath(path, userId) {
  if (typeof path !== "string" || !userId) return false;
  const [folder, name, ...more] = path.split("/");
  return folder === userId && more.length === 0 && /^[\w-][\w.-]*$/.test(name || "");
}
