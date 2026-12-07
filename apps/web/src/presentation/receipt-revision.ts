export function receiptRevision(observed?: string, receipt?: string) {
  if (!receipt) return "missing";
  if (!observed) return "unconfirmed";
  return observed === receipt ? "matching" : "earlier";
}
