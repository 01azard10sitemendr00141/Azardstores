const test = require("node:test");
const assert = require("node:assert/strict");
const { can, levelOf, permissionsOf, AREAS } = require("../utils/permissions");

const admin = (staffLevel) => ({ role: "admin", staffLevel });

test("an admin with no level (older accounts) is the Owner", () => {
  assert.equal(levelOf(admin(undefined)), "owner");
  for (const area of AREAS) assert.equal(can(admin(undefined), area), true, area);
});

test("customers and missing users have no staff access", () => {
  assert.equal(levelOf({ role: "customer" }), null);
  assert.equal(can({ role: "customer", staffLevel: "owner" }, "orders"), false);
  assert.equal(can(null, "orders"), false);
  assert.deepEqual(permissionsOf({ role: "customer" }), []);
});

test("manager: everything except staff and settings", () => {
  const m = admin("manager");
  for (const area of ["orders", "customers", "stock", "store", "analytics", "balance"]) assert.equal(can(m, area), true, area);
  assert.equal(can(m, "staff"), false);
  assert.equal(can(m, "settings"), false);
});

test("orders staff: no profit, stock, store content, Store Balance or settings", () => {
  const o = admin("orders");
  assert.equal(can(o, "orders"), true);
  assert.equal(can(o, "customers"), true);
  for (const area of ["analytics", "stock", "store", "balance", "settings", "staff"]) assert.equal(can(o, area), false, area);
});

test("stock staff: stock only, no customer money", () => {
  const s = admin("stock");
  assert.equal(can(s, "stock"), true);
  for (const area of ["orders", "customers", "analytics", "balance", "settings", "staff", "store"]) assert.equal(can(s, area), false, area);
});

test("a level that is stored but unrecognised gets no access", () => {
  assert.equal(levelOf(admin("hacker")), null);
  assert.equal(can(admin("hacker"), "orders"), false);
});
