import assert from "node:assert/strict";
import { test } from "node:test";
import { canWriteBusinessData } from "../src/lib/workspace-api";

test("owner, admin and manager can operate enabled business modules", () => {
  for (const role of ["owner", "admin", "manager"] as const) {
    for (const moduleKey of ["customers", "products", "inventory", "sales", "purchases", "finance"] as const) {
      assert.equal(canWriteBusinessData(role, moduleKey), true, `${role} should write ${moduleKey}`);
    }
  }
});

test("accountants can maintain ledgers and documents, but not stock or catalogue", () => {
  for (const moduleKey of ["customers", "sales", "purchases", "finance"] as const) {
    assert.equal(canWriteBusinessData("accountant", moduleKey), true);
  }
  assert.equal(canWriteBusinessData("accountant", "products"), false);
  assert.equal(canWriteBusinessData("accountant", "inventory"), false);
});

test("sales and inventory roles are limited to their responsibilities", () => {
  assert.equal(canWriteBusinessData("sales", "customers"), true);
  assert.equal(canWriteBusinessData("sales", "sales"), true);
  assert.equal(canWriteBusinessData("sales", "purchases"), false);
  assert.equal(canWriteBusinessData("sales", "finance"), false);
  assert.equal(canWriteBusinessData("sales", "inventory"), false);
  assert.equal(canWriteBusinessData("inventory", "products"), true);
  assert.equal(canWriteBusinessData("inventory", "inventory"), true);
  assert.equal(canWriteBusinessData("inventory", "sales"), false);
  assert.equal(canWriteBusinessData("inventory", "purchases"), false);
});

test("viewers cannot mutate business data", () => {
  for (const moduleKey of ["customers", "products", "inventory", "sales", "purchases", "finance"] as const) {
    assert.equal(canWriteBusinessData("viewer", moduleKey), false);
  }
});
