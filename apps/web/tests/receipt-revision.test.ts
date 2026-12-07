import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { receiptRevision } from "../src/presentation/receipt-revision.ts";

test("checks and Review classify the retained receipt against its observed revision", () => {
  assert.equal(receiptRevision("head"), "missing");
  assert.equal(receiptRevision("head", "head"), "matching");
  assert.equal(receiptRevision("head", "previous"), "earlier");
  assert.equal(receiptRevision(undefined, "previous"), "unconfirmed");
});
