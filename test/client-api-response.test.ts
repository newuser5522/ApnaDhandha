import assert from "node:assert/strict";
import { test } from "node:test";
import { apiErrorMessage, readApiResponse } from "../src/lib/client-api-response";

test("reads JSON API responses", async () => {
  const result = await readApiResponse<{ documentNumber: string }>(
    new Response(JSON.stringify({ documentNumber: "INV/2026-27/00001" })),
    "Saving invoice",
  );
  assert.equal(result.documentNumber, "INV/2026-27/00001");
});

test("reports empty or malformed API responses without a JSON parser exception", async () => {
  await assert.rejects(
    readApiResponse(new Response(null, { status: 201 }), "Saving invoice"),
    /Saving invoice returned an empty response.*Refresh the sales list/,
  );
  await assert.rejects(
    readApiResponse(new Response("<html>", { status: 500 }), "Saving invoice"),
    /Saving invoice returned an invalid response \(HTTP 500\)/,
  );
});

test("uses a server error message when an API response includes one", () => {
  assert.equal(apiErrorMessage({ error: "Choose a customer." }, "Could not save."), "Choose a customer.");
  assert.equal(apiErrorMessage({}, "Could not save."), "Could not save.");
});
