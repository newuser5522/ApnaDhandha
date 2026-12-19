import assert from "node:assert/strict";
import { test } from "node:test";
import { sendTransactionalEmail } from "../src/lib/email";

const configKeys = ["NODE_ENV", "RESEND_API_KEY", "EMAIL_FROM"] as const;

function saveEmailConfig() {
  return Object.fromEntries(configKeys.map((key) => [key, process.env[key]]));
}

function restoreEmailConfig(config: Record<string, string | undefined>) {
  for (const key of configKeys) {
    if (config[key] === undefined) delete process.env[key];
    else Reflect.set(process.env, key, config[key]);
  }
}

test("development email returns a development code channel when the provider is not configured", async () => {
  const config = saveEmailConfig();
  Reflect.set(process.env, "NODE_ENV", "development");
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;

  try {
    const channel = await sendTransactionalEmail({
      to: "owner@example.com",
      subject: "Verify your account",
      text: "Your verification code is 123456.",
      html: "<p>Your verification code is 123456.</p>",
    });

    assert.equal(channel, "development_code");
  } finally {
    restoreEmailConfig(config);
  }
});

test("production email still fails when the provider is not configured", async () => {
  const config = saveEmailConfig();
  Reflect.set(process.env, "NODE_ENV", "production");
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;

  try {
    await assert.rejects(
      sendTransactionalEmail({
        to: "owner@example.com",
        subject: "Verify your account",
        text: "Your verification code is 123456.",
        html: "<p>Your verification code is 123456.</p>",
      }),
      /Email is not configured/,
    );
  } finally {
    restoreEmailConfig(config);
  }
});
