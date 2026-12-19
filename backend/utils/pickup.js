// Pickup zone rules (agreed with the store):
// - Collecting at the pickup zone is free.
// - The customer pays a fixed 50% deposit online (reserves the items and
//   commits them to collect), or pays in full.
// - Deposit only: 3 days to collect. Paid in full: 7 days, plus one 3-day
//   extension the customer requests and Azard approves.
// - The unpaid half of a deposit order is paid at the zone (cash or M-Pesa)
//   and recorded by staff before the order is marked collected.
// - No cash refunds: missed deadlines turn the paid value into Store Balance.
// Every function here is pure (no database), so the money rules can be tested.

const crypto = require("crypto");

const DEPOSIT_PERCENT = 50;
const DEPOSIT_ONLY_DAYS = 3;
const PAID_IN_FULL_DAYS = 7;
const EXTENSION_DAYS = 3;
const PICKUP_DEFAULT_ADDRESS = "Azard Stores Pickup Zone, Nairobi";
const DAY_MS = 24 * 60 * 60 * 1000;

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const isPickup = (order) => order?.deliveryArea === "pickup";

// The terms stored on a new pickup order: deposit or full payment is chosen once at checkout.
// cashAtZone: nothing is paid online; the whole amount is paid in cash when the
// customer collects. A short collection code identifies the order at the zone.
function newPickupTerms(payInFull, _total, _balance, cashAtZone = false) {
  return {
    depositPercent: DEPOSIT_PERCENT,
    payInFull: cashAtZone ? false : Boolean(payInFull),
    cashAtZone: Boolean(cashAtZone),
    collectionCode: String(crypto.randomInt(0, 1_000_000)).padStart(6, "0"),
  };
}

// The deposit target is a fixed percentage of the order total.
function depositTarget(total, percent = DEPOSIT_PERCENT) {
  return round2((Number(total || 0) * percent) / 100);
}

// How much must be paid online (M-Pesa/Paystack) for this order right now.
// For every non-pickup order this is exactly the old rule:
// total minus Store Balance applied.
function amountDueOnline(order) {
  const total = Number(order?.totalAmount || 0);
  const applied = Number(order?.storeBalanceApplied || 0);
  const rest = Math.max(0, round2(total - applied));
  if (isPickup(order) && order.pickup?.cashAtZone) return 0;
  if (!isPickup(order) || order.pickup?.payInFull) return rest;
  return Math.min(rest, Math.max(0, round2(depositTarget(total, order.pickup?.depositPercent ?? DEPOSIT_PERCENT) - applied)));
}

// What is still to be paid at the zone once the online part is paid.
// Zero for everything except a deposit-only pickup order whose balance has
// not been recorded yet.
function balanceDueAtZone(order) {
  if (!isPickup(order) || order.pickup?.payInFull || order.pickup?.balanceRecordedAt) return 0;
  // Cash at the zone: everything is still to be paid.
  const total = Number(order.totalAmount || 0);
  const applied = Number(order.storeBalanceApplied || 0);
  return Math.max(0, round2(total - applied - amountDueOnline(order)));
}

// The value the customer has actually paid. This is what goes to Store Balance
// if the order is cancelled or the pickup deadline is missed. For orders that
// are not deposit-only pickups it is the whole order total, unchanged.
function paidValue(order) {
  const total = Number(order?.totalAmount || 0);
  return Math.max(0, round2(total - balanceDueAtZone(order)));
}

// Deadline from the moment the deposit or full payment was confirmed.
function collectByDate(order, paidAt) {
  const start = new Date(paidAt).getTime();
  if (!Number.isFinite(start)) return null;
  const days = order?.pickup?.payInFull ? PAID_IN_FULL_DAYS : DEPOSIT_ONLY_DAYS;
  return new Date(start + days * DAY_MS);
}

// A paid-in-full order may extend once, by 3 days, after Azard approves.
function extendedCollectBy(currentCollectBy) {
  const start = new Date(currentCollectBy).getTime();
  return Number.isFinite(start) ? new Date(start + EXTENSION_DAYS * DAY_MS) : null;
}

function canRequestExtension(order, now = Date.now()) {
  const pickup = order?.pickup;
  if (!isPickup(order) || !pickup?.payInFull || !pickup.collectBy) return false;
  if (pickup.collectedAt || pickup.expiredAt) return false;
  if (["requested", "approved", "declined"].includes(pickup.extension?.status)) return false;
  return new Date(pickup.collectBy).getTime() > now;
}

// Where a pickup order stands against its deadline.
function pickupState(order, now = Date.now()) {
  const pickup = order?.pickup;
  if (!isPickup(order) || !pickup) return null;
  if (pickup.collectedAt) return "collected";
  if (pickup.expiredAt) return "expired";
  if (pickup.cashAtZone) return "cash_at_zone";
  if (!pickup.collectBy) return "awaiting_payment";
  const left = new Date(pickup.collectBy).getTime() - now;
  if (left <= 0) return "overdue";
  return left <= DAY_MS ? "due_today" : "reserved";
}

module.exports = {
  PICKUP_DEFAULT_ADDRESS, newPickupTerms,
  DEPOSIT_PERCENT, DEPOSIT_ONLY_DAYS, PAID_IN_FULL_DAYS, EXTENSION_DAYS,
  depositTarget, amountDueOnline, balanceDueAtZone, paidValue,
  collectByDate, extendedCollectBy, canRequestExtension, pickupState, isPickup,
};
