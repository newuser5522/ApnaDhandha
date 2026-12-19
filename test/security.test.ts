import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidIndianMobile, isValidIndianStateCode, normalizeIndianMobile } from "../src/lib/security";

test("accepts two-digit Indian GST state codes", () => {
  assert.equal(isValidIndianStateCode("01"), true);
  assert.equal(isValidIndianStateCode("24"), true);
  assert.equal(isValidIndianStateCode("38"), true);
});

test("rejects malformed Indian GST state codes", () => {
  for (const value of ["", "1", "123", "2a", "\\d\\d", 24, null, undefined]) {
    assert.equal(isValidIndianStateCode(value), false);
  }
});

test("normalizes common Indian mobile formats", () => {
  assert.equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("91-98765-43210"), "9876543210");
  assert.equal(normalizeIndianMobile("(98765) 43210"), "9876543210");
});

test("rejects missing and malformed Indian mobile numbers", () => {
  for (const value of [undefined, null, "", "12345", "+1 9876543210", "5876543210", "987654321"]) {
    assert.equal(isValidIndianMobile(value), false);
  }
});
