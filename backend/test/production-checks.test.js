const test = require("node:test");
const assert = require("node:assert/strict");
const { collectProductionIssues } = require("../config/productionChecks");

const complete = { MONGO_URI: "mongodb://db/azard", PAYSTACK_SECRET_KEY: "sk_live_x", EMAIL_HOST: "smtp.example", EMAIL_USER: "u", EMAIL_PASS: "p", TRUST_PROXY_HOPS: "1" };

test("a complete production configuration has no errors or warnings", () => {
  assert.deepEqual(collectProductionIssues(complete), { errors: [], warnings: [] });
});

test("a missing database address stops startup", () => {
  const { errors } = collectProductionIssues({ ...complete, MONGO_URI: "" });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /MONGO_URI/);
});

test("missing payment, email and proxy settings are reported as warnings", () => {
  const { errors, warnings } = collectProductionIssues({ MONGO_URI: "mongodb://db/azard" });
  assert.equal(errors.length, 0);
  assert.equal(warnings.length, 3);
});

test("a Paystack test key is flagged in production", () => {
  const { warnings } = collectProductionIssues({ ...complete, PAYSTACK_SECRET_KEY: "sk_test_x" });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /live key/);
});
