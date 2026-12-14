// Staff permission levels. Every staff member keeps role "admin" (so all the
// existing admin screens and checks keep working); what they may actually do
// depends on their staffLevel. An admin with no staffLevel (accounts that
// existed before levels) is the Owner.
const AREAS = ["orders", "customers", "stock", "store", "analytics", "balance", "notifications", "settings", "staff"];

const LEVELS = {
  owner: AREAS,
  // Everything except managing staff and the payment/rules settings.
  manager: ["orders", "customers", "stock", "store", "analytics", "balance", "notifications"],
  // Day-to-day orders, pickup, delivery and customers. No profit or costs.
  orders: ["orders", "customers", "notifications"],
  // Products, stock, purchase orders and suppliers. No customer money.
  stock: ["stock", "notifications"],
};

const LEVEL_LABELS = { owner: "Owner", manager: "Manager", orders: "Orders staff", stock: "Stock staff" };

function levelOf(user) {
  if (!user || user.role !== "admin") return null;
  // No level stored = an account from before levels existed = Owner.
  // A level that is stored but unrecognised gets no access at all.
  if (user.staffLevel === undefined || user.staffLevel === null || user.staffLevel === "") return "owner";
  return LEVELS[user.staffLevel] ? user.staffLevel : null;
}

function can(user, area) {
  const level = levelOf(user);
  return Boolean(level && LEVELS[level].includes(area));
}

const permissionsOf = (user) => (levelOf(user) ? [...LEVELS[levelOf(user)]] : []);

module.exports = { AREAS, LEVELS, LEVEL_LABELS, levelOf, can, permissionsOf };
