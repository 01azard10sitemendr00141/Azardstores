// Plain-language helpers for the admin Orders pages: where an order is on its
// journey, what the next step is, and who owes what.

export const money = (amount) => `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;

export function fulfilmentOf(order) {
  if (order.deliveryArea === "pickup") return "pickup";
  if (order.deliveryArea === "other") return "parcel";
  return "cbd";
}

export const FULFILMENT_LABEL = { pickup: "Pickup zone", cbd: "Nairobi CBD", parcel: "Parcel" };

const STEPS = {
  pickup: [["Requested", "pending"], ["Confirmed", "confirmed"], ["Ready", "ready_for_collection"], ["Collected", "collected"]],
  cbd: [["Requested", "pending"], ["Confirmed", "confirmed"], ["Delivered", "delivered"]],
  parcel: [["Requested", "pending"], ["Confirmed", "confirmed"], ["Sent", "shipped"], ["At office", "ready_for_collection"], ["Collected", "collected"]],
};

export function journeySteps(order) {
  const kind = fulfilmentOf(order);
  const list = STEPS[kind];
  const index = list.findIndex(([, status]) => status === order.status);
  const current = index === -1 ? 0 : index;
  const finished = current === list.length - 1;
  return list.map(([label], i) => ({ label, state: finished || i < current ? "done" : i === current ? "now" : "todo" }));
}

const NEXT = {
  pickup: { confirmed: ["ready_for_collection", "Mark ready to collect"], ready_for_collection: ["collected", "Customer collected"] },
  parcel: { confirmed: ["shipped", "Send to parcel service"], shipped: ["ready_for_collection", "Parcel ready at the office"], ready_for_collection: ["collected", "Customer collected"] },
  cbd: { confirmed: ["delivered", "Mark delivered"] },
};

export const isCash = (order) => ["cod", "cash_on_delivery", "cash on delivery"].includes(order.paymentMethod);

// Returns { status, label } or null. waiting explains why there is no button.
export function nextStep(order) {
  if (["cancelled", "expired", "unavailable", "collected", "delivered"].includes(order.status)) return { none: true, waiting: "" };
  if (order.staffCancelRequest?.status === "pending") return { none: true, waiting: "A cancellation request is waiting for the Manager or Owner." };
  if (order.status === "pending") return { none: true, waiting: "Waiting for the stock check and confirmed quote in the Inbox." };
  const step = NEXT[fulfilmentOf(order)][order.status];
  if (!step) return { none: true, waiting: "" };
  if (order.loadingCheckpointRequired && order.status === "confirmed" && ["shipped", "ready_for_collection"].includes(step[0]) && !loadingDone(order)) return { none: true, waiting: "Confirm each item is loaded below first." };
  if (!isCash(order) && order.paymentStatus !== "paid") return { none: true, waiting: "Waiting for the customer's payment." };
  return { status: step[0], label: step[1] === "Mark delivered" && isCash(order) ? "Delivered · record cash" : step[1] };
}

export function customerOf(order) {
  const name = order.user?.name || order.guestInfo?.name || order.billingSnapshot?.name || "Customer";
  const email = order.user?.email || order.guestInfo?.email || order.billingSnapshot?.email || "";
  const phone = order.user?.phone || order.guestInfo?.phone || order.billingSnapshot?.phone || "";
  return { name, email, phone };
}

export const whatsappLink = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits.startsWith("0") ? `254${digits.slice(1)}` : digits}`;
};

// What is owed and where it will be paid, in plain words.
export function moneyLines(order) {
  const total = Number(order.totalAmount || 0);
  const kind = fulfilmentOf(order);
  const lines = [];
  if (order.paymentStatus === "paid") {
    lines.push({ label: isCash(order) ? "Cash received" : "Paid", value: money(total), tone: "ok" });
  } else if (["cancelled", "expired", "unavailable"].includes(order.status)) {
    lines.push({ label: "Not paid", value: money(0), tone: "mute" });
  } else if (isCash(order)) {
    lines.push({ label: kind === "pickup" ? "To pay in cash at the pickup zone" : "To pay in cash to the rider", value: money(total), tone: "owe" });
  } else if (kind === "pickup" && order.pickup) {
    lines.push({ label: "Pickup payments", value: "See below", tone: "mute" });
  } else {
    lines.push({ label: "Not paid yet", value: money(total), tone: "owe" });
  }
  if (Number(order.storeBalanceApplied) > 0) lines.push({ label: "Store Balance used", value: money(order.storeBalanceApplied), tone: "mute" });
  return lines;
}

export function ago(value) {
  if (!value) return "";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

// One plain sentence for the most urgent customer problem on an order, or "".
export function problemNote(order) {
  if (order.cancellationRequests?.some((r) => r.status === "pending")) return "Customer asked to cancel";
  if (order.returnRequests?.some((r) => r.status === "pending")) return "Return requested";
  if (order.deliveryIssueRequests?.some((r) => ["open", "investigating"].includes(r.status))) return "Delivery problem reported";
  if (order.status === "unavailable" && order.availabilityIssue?.resolutionStatus === "open") return "Item unavailable: decide how to resolve";
  if (order.returnRequests?.some((r) => r.status === "approved")) return "Return approved: waiting for the item";
  return "";
}

export const itemLoaded = (item) => Boolean(item.loadedAt) && Number(item.loadedQuantity || 0) === Number(item.quantity || 0);
export const loadingDone = (order) => !order.loadingCheckpointRequired || (order.items || []).every(itemLoaded);
