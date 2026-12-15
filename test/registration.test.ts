import assert from "node:assert/strict";
import { test } from "node:test";
import { isEmailVerificationDisabled } from "../src/lib/registration";

test("email verification bypass is enabled only for explicitly configured Production", () => {
  assert.equal(isEmailVerificationDisabled({
    DISABLE_EMAIL_VERIFICATION: "true",
    VERCEL_ENV: "production",
  }), true);

  assert.equal(isEmailVerificationDisabled({
    DISABLE_EMAIL_VERIFICATION: "true",
    VERCEL_ENV: "preview",
  }), false);
  assert.equal(isEmailVerificationDisabled({
    DISABLE_EMAIL_VERIFICATION: "true",
    VERCEL_ENV: "development",
  }), false);
  assert.equal(isEmailVerificationDisabled({
    DISABLE_EMAIL_VERIFICATION: "false",
    VERCEL_ENV: "production",
  }), false);
  assert.equal(isEmailVerificationDisabled({
    VERCEL_ENV: "production",
  }), false);
});
