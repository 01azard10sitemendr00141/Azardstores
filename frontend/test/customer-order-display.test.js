import test from "node:test";
import assert from "node:assert/strict";
import {
  customerOrderCategory,
  mergeCustomerOrderEntries,
  orderNeedsAttention,
} from "../src/utils/customerOrderDisplay.js";

test("confirmed unpaid card and M-Pesa orders need customer attention", () => {
  for (const paymentMethod of ["mpesa", "paystack"]) {
    assert.equal(orderNeedsAttention({
      status: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod,
    }), true);
  }
});

test("COD and stock-check orders do not need payment before handover or quote", () => {
  assert.equal(orderNeedsAttention({
    status: "confirmed",
    paymentStatus: "unpaid",
    paymentMethod: "cod",
  }), false);
  assert.equal(orderNeedsAttention({
    status: "pending",
    paymentStatus: "unpaid",
    paymentMethod: "pending",
    stockRequest: "request-id",
  }), false);
});

test("a pending Paystack attempt stays visible as needing attention", () => {
  assert.equal(orderNeedsAttention({
    status: "expired",
    paymentStatus: "unpaid",
    paymentMethod: "paystack",
    paymentAttempts: [{ provider: "paystack", status: "pending" }],
  }), true);
});

test("customer feed categories are mutually exclusive with attention taking priority", () => {
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "customer_action" },
  }), "attention");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "quoted" },
  }), "attention");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "partial" },
  }), "in_progress");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "checking" },
  }), "in_progress");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "expired" },
  }), "completed");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "released" },
  }), "completed");
  assert.equal(customerOrderCategory({
    type: "request",
    request: { status: "cancelled" },
  }), "completed");
  assert.equal(customerOrderCategory({
    type: "order",
    order: { status: "unavailable", paymentMethod: "cod" },
  }), "attention");
  assert.equal(customerOrderCategory({
    type: "order",
    order: { status: "delivered", paymentMethod: "cod" },
  }), "completed");
});

test("customer feed keeps placeholder orders as requests and deduplicates completed checkouts", () => {
  const entries = mergeCustomerOrderEntries([
    {
      _id: "request-active",
      stockRequest: { _id: "request-active", status: "checking" },
      status: "pending",
      createdAt: "2026-03-04",
    },
    {
      _id: "checkout",
      stockRequest: "request-converted",
      checkoutDetailsCompletedAt: "2026-03-03T10:00:00.000Z",
      status: "confirmed",
      createdAt: "2026-03-03",
    },
    { _id: "regular", status: "delivered", createdAt: "2026-03-01" },
  ], [
    { _id: "request-converted", status: "converted", createdAt: "2026-03-02" },
    { _id: "request-active", status: "checking", createdAt: "2026-03-04" },
  ]);

  assert.deepEqual(entries.map(({ type, id }) => [type, id]), [
    ["request", "request:request-active"],
    ["order", "order:checkout"],
    ["order", "order:regular"],
  ]);
});

test("converted request remains visible until its checkout order is represented", () => {
  const entries = mergeCustomerOrderEntries([], [
    { _id: "request-converted", status: "converted", createdAt: "2026-03-02" },
  ]);

  assert.deepEqual(entries.map(({ type, id, category }) => [type, id, category]), [
    ["request", "request:request-converted", "completed"],
  ]);
});
