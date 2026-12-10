const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const SECRET = "sk_live_test_secret_value";

function withEnv(values, fn) {
  const saved = {};
  for (const key of Object.keys(values)) { saved[key] = process.env[key]; process.env[key] = values[key]; }
  try { return fn(); } finally {
    for (const key of Object.keys(values)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
}

const liveEnv = { PAYSTACK_SECRET_KEY: SECRET, CLIENT_URL: "https://shop.example", JWT_SECRET: "j".repeat(40) };
const sign = (body) => crypto.createHmac("sha512", SECRET).update(body).digest("hex");

test("webhook signature accepts only the exact signed body", () => {
  const { verifyWebhookSignature } = require("../utils/paystack");
  const body = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: "ref-1" } }));
  withEnv(liveEnv, () => {
    assert.equal(verifyWebhookSignature(body, sign(body)), true);
    assert.equal(verifyWebhookSignature(Buffer.from(body.toString() + " "), sign(body)), false, "a changed body must fail");
    assert.equal(verifyWebhookSignature(body, sign(body).replace(/^./, (c) => (c === "a" ? "b" : "a"))), false, "a changed signature must fail");
    assert.equal(verifyWebhookSignature(body, "not-hex"), false);
    assert.equal(verifyWebhookSignature(body, undefined), false);
    assert.equal(verifyWebhookSignature(undefined, sign(body)), false);
  });
  withEnv({ ...liveEnv, PAYSTACK_SECRET_KEY: "" }, () => {
    assert.equal(verifyWebhookSignature(body, sign(body)), false, "no secret configured must reject everything");
  });
});

test("a payment counts as paid only when amount, currency, reference and live domain all match", () => {
  const { isVerifiedPayment } = require("../utils/paystack");
  const good = { status: "success", reference: "ref-1", amountSubunit: 254000, currency: "KES", domain: "live" };
  withEnv(liveEnv, () => {
    assert.equal(isVerifiedPayment(good, "ref-1", 2540), true);
    assert.equal(isVerifiedPayment({ ...good, amountSubunit: 100000 }, "ref-1", 2540), false, "underpayment");
    assert.equal(isVerifiedPayment({ ...good, amountSubunit: 400000 }, "ref-1", 2540), false, "overpayment needs review, not auto-paid");
    assert.equal(isVerifiedPayment({ ...good, currency: "USD" }, "ref-1", 2540), false);
    assert.equal(isVerifiedPayment({ ...good, domain: "test" }, "ref-1", 2540), false);
    assert.equal(isVerifiedPayment({ ...good, status: "failed" }, "ref-1", 2540), false);
    assert.equal(isVerifiedPayment(good, "another-ref", 2540), false, "reference of a different payment");
    assert.equal(isVerifiedPayment(null, "ref-1", 2540), false);
  });
  withEnv({ ...liveEnv, PAYSTACK_SECRET_KEY: "sk_test_abc" }, () => {
    assert.equal(isVerifiedPayment({ ...good, domain: "test" }, "ref-1", 2540), false, "test keys never confirm an order");
  });
});

test("payment return links expire, and cannot be reused for another reference", () => {
  const { createPaymentCallbackToken, isValidPaymentCallbackToken } = require("../utils/paystack");
  withEnv(liveEnv, () => {
    const now = Date.now();
    const token = createPaymentCallbackToken("ref-1", now);
    assert.equal(isValidPaymentCallbackToken("ref-1", token, now + 1000), true);
    assert.equal(isValidPaymentCallbackToken("ref-2", token, now + 1000), false);
    assert.equal(isValidPaymentCallbackToken("ref-1", token, now + 8 * 24 * 60 * 60 * 1000), false, "expired");
    assert.equal(isValidPaymentCallbackToken("ref-1", token + "x", now + 1000), false);
  });
});
