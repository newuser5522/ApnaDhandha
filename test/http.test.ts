import assert from "node:assert/strict";
import { test } from "node:test";
import { isSameOriginMutation } from "../src/lib/http";

test("accepts mutations from the configured application origin", () => {
  const previousAppOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "http://127.0.0.1:5000";

  const request = new Request("http://localhost:5000/api/auth/login", {
    method: "POST",
    headers: { Origin: "http://127.0.0.1:5000" },
  });

  assert.equal(isSameOriginMutation(request), true);
  if (previousAppOrigin === undefined) {
    delete process.env.APP_ORIGIN;
  } else {
    process.env.APP_ORIGIN = previousAppOrigin;
  }
});

test("accepts mutations whose origin matches the request URL", () => {
  const request = new Request("http://localhost:5000/api/auth/login", {
    method: "POST",
    headers: { Origin: "http://localhost:5000" },
  });

  assert.equal(isSameOriginMutation(request), true);
});

test("accepts mutations when the browser host is the request host", () => {
  const request = new Request("http://localhost:5000/api/auth/login", {
    method: "POST",
    headers: {
      Origin: "http://127.0.0.1:5000",
      Host: "127.0.0.1:5000",
      "x-forwarded-proto": "http",
      "x-forwarded-host": "127.0.0.1:5000",
    },
  });

  assert.equal(isSameOriginMutation(request), true);
});

test("rejects mutations from a different origin", () => {
  const request = new Request("http://127.0.0.1:5000/api/auth/login", {
    method: "POST",
    headers: { Origin: "https://example.com" },
  });

  assert.equal(isSameOriginMutation(request), false);
});
