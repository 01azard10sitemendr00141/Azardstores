const test = require("node:test");
const assert = require("node:assert/strict");
const p = require("../utils/pickup");

const DAY = 24 * 60 * 60 * 1000;
const t0 = new Date("2026-12-11T10:00:00Z");
const parcel = { deliveryArea: "other", totalAmount: 5000, storeBalanceApplied: 500 };
const deposit = (extra = {}) => ({ deliveryArea: "pickup", totalAmount: 10000, storeBalanceApplied: 0, pickup: { ...extra } });

test("non-pickup orders owe exactly total minus Store Balance, as before", () => {
  assert.equal(p.amountDueOnline(parcel), 4500);
  assert.equal(p.amountDueOnline({ deliveryArea: "nairobi-cbd", totalAmount: 800, storeBalanceApplied: 0 }), 800);
  assert.equal(p.amountDueOnline({ deliveryArea: "other", totalAmount: 100, storeBalanceApplied: 400 }), 0);
  assert.equal(p.balanceDueAtZone(parcel), 0);
  assert.equal(p.paidValue(parcel), 5000);
});

test("pickup deposit is 50% of the total", () => {
  assert.equal(p.amountDueOnline(deposit()), 5000);
  assert.equal(p.balanceDueAtZone(deposit()), 5000);
  assert.equal(p.paidValue(deposit()), 5000);
  assert.equal(p.amountDueOnline({ ...deposit(), totalAmount: 999 }), 499.5);
});

test("paying in full owes the whole amount online", () => {
  const order = deposit({ payInFull: true });
  assert.equal(p.amountDueOnline(order), 10000);
  assert.equal(p.balanceDueAtZone(order), 0);
  assert.equal(p.paidValue(order), 10000);
});

test("Store Balance counts toward the deposit", () => {
  const order = { ...deposit(), storeBalanceApplied: 2000 };
  assert.equal(p.amountDueOnline(order), 3000);
  assert.equal(p.balanceDueAtZone(order), 5000);
  const covered = { ...deposit(), storeBalanceApplied: 6000 };
  assert.equal(p.amountDueOnline(covered), 0);
  assert.equal(p.balanceDueAtZone(covered), 4000);
});

test("once the zone balance is recorded nothing more is owed and all is paid", () => {
  const order = deposit({ balanceRecordedAt: t0 });
  assert.equal(p.balanceDueAtZone(order), 0);
  assert.equal(p.paidValue(order), 10000);
});

test("deadlines: 3 days for deposit only, 7 days paid in full, +3 extension", () => {
  assert.equal(p.collectByDate(deposit(), t0).getTime(), t0.getTime() + 3 * DAY);
  const full = deposit({ payInFull: true });
  const by = p.collectByDate(full, t0);
  assert.equal(by.getTime(), t0.getTime() + 7 * DAY);
  assert.equal(p.extendedCollectBy(by).getTime(), t0.getTime() + 10 * DAY);
  assert.equal(p.collectByDate(full, "nonsense"), null);
});

test("only fully paid pickups can request one extension, before the deadline", () => {
  const by = new Date(t0.getTime() + 7 * DAY);
  const base = deposit({ payInFull: true, collectBy: by });
  assert.equal(p.canRequestExtension(base, t0.getTime() + 6 * DAY), true);
  assert.equal(p.canRequestExtension(base, t0.getTime() + 8 * DAY), false);
  assert.equal(p.canRequestExtension(deposit({ collectBy: by }), t0.getTime()), false);
  for (const status of ["requested", "approved", "declined"]) {
    assert.equal(p.canRequestExtension(deposit({ payInFull: true, collectBy: by, extension: { status } }), t0.getTime()), false);
  }
  assert.equal(p.canRequestExtension(deposit({ payInFull: true, collectBy: by, collectedAt: t0 }), t0.getTime()), false);
});

test("pickup state follows the deadline", () => {
  const by = new Date(t0.getTime() + 3 * DAY);
  const order = (extra) => deposit({ collectBy: by, ...extra });
  assert.equal(p.pickupState(deposit(), t0), "awaiting_payment");
  assert.equal(p.pickupState(order(), t0.getTime()), "reserved");
  assert.equal(p.pickupState(order(), by.getTime() - DAY / 2), "due_today");
  assert.equal(p.pickupState(order(), by.getTime() + 1), "overdue");
  assert.equal(p.pickupState(order({ collectedAt: t0 }), by.getTime() + 1), "collected");
  assert.equal(p.pickupState(order({ expiredAt: t0 }), t0), "expired");
  assert.equal(p.pickupState(parcel, t0), null);
});

test("cash at the pickup zone: nothing online, everything due at the zone, no money counted as paid", () => {
  const { newPickupTerms, amountDueOnline, balanceDueAtZone, paidValue, pickupState } = require("../utils/pickup");
  const pickup = newPickupTerms(false, 0, 0, true);
  const order = { deliveryArea: "pickup", totalAmount: 26000, storeBalanceApplied: 0, pickup };
  assert.equal(pickup.cashAtZone, true);
  assert.match(pickup.collectionCode, /^\d{6}$/);
  assert.equal(amountDueOnline(order), 0);
  assert.equal(balanceDueAtZone(order), 26000);
  assert.equal(paidValue(order), 0);
  assert.equal(pickupState(order), "cash_at_zone");
});
