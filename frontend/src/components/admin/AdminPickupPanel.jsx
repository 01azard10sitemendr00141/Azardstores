import { useState } from "react";
import api from "../../api/client";

const money = (amount) => `KSh ${Number(amount || 0).toLocaleString()}`;
const formatDate = (value) => new Date(value).toLocaleString("en-KE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Staff actions for a pickup zone order: record the balance paid at the zone,
// decide the customer's extension request, and release an overdue order.
export default function AdminPickupPanel({ order, onUpdated }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");
  const summary = order.pickupSummary || null;
  const pickup = order.pickup || {};
  // The admin list returns raw orders, so work the figures out here from the saved terms.
  const total = Number(order.totalAmount || 0);
  const applied = Number(order.storeBalanceApplied || 0);
  const depositDue = Math.max(0, Math.round(total * (pickup.depositPercent ?? 50)) / 100 - applied);
  const balanceDue = pickup.payInFull || pickup.balanceRecordedAt ? 0 : Math.max(0, total - applied - Math.min(Math.max(0, total - applied), depositDue));
  const paid = order.paymentStatus === "paid";
  const finished = Boolean(pickup.collectedAt || pickup.expiredAt) || ["cancelled", "expired", "unavailable"].includes(order.status);
  const overdue = pickup.collectBy && new Date(pickup.collectBy).getTime() <= Date.now() && !finished;

  async function run(key, request, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(key); setError("");
    try {
      const res = await request();
      onUpdated(res.data.order || res.data);
      setNote("");
    } catch (err) {
      setError(err.response?.data?.message || "That didn't work. Refresh and try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="pt-3 border-t border-cream/8 text-xs space-y-2" aria-label="Pickup zone">
      <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest">Pickup zone · {pickup.cashAtZone ? "cash at the zone" : pickup.payInFull ? "paid in full" : "50% deposit"}</p>
      {pickup.collectBy && <p className={overdue ? "text-amber-200" : "text-cream/60"}>{overdue ? "Overdue since" : "Collect by"} {formatDate(pickup.collectBy)}</p>}
      {pickup.cashAtZone ? (pickup.collectedAt || order.paymentStatus === "paid" ? <p className="text-emerald-200">Paid in cash at the pickup zone: {money(Math.max(0, total - applied))}.</p> : ["cancelled", "expired", "unavailable"].includes(order.status) ? null : <p className="text-amber-200">Cash at the zone: collect {money(Math.max(0, total - applied))} when the customer collects. Nothing was paid online.</p>) : !paid && <p className="text-cream/60">Waiting for the {pickup.payInFull ? "full payment" : "deposit"}.</p>}
      {pickup.collectionCode && !finished && <p className="text-cream/70">Collection code: <strong className="font-mono-tag tracking-widest text-cream">{pickup.collectionCode}</strong>{order.recipient?.name ? ` · collected by ${order.recipient.name} ${order.recipient.phone || ""}` : ""}</p>}

      {paid && !finished && balanceDue > 0 && (
        <div className="rounded-lg bg-mall-800/70 p-3 space-y-2">
          <p className="text-cream/80">Balance to collect at the zone: <strong>{money(balanceDue)}</strong></p>
          <div className="flex items-center gap-2">
            <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="How the balance was paid" className="min-h-11 rounded-lg bg-mall-700 px-2 text-cream sm:min-h-0 sm:py-1.5">
              <option value="cash">Cash</option>
              <option value="mpesa">M-Pesa</option>
            </select>
            <button type="button" disabled={busy === "balance"} onClick={() => run("balance", () => api.post(`/orders/${order._id}/pickup/record-balance`, { method, amount: balanceDue }), `Confirm you received exactly ${money(balanceDue)} by ${method === "mpesa" ? "M-Pesa" : "cash"}?`)}
              className="min-h-11 rounded-lg bg-mall-accent px-3 font-semibold text-mall-900 disabled:opacity-50 sm:min-h-0 sm:py-1.5">{busy === "balance" ? "Saving..." : "Record balance received"}</button>
          </div>
        </div>
      )}
      {paid && !finished && pickup.balanceRecordedAt && <p className="text-emerald-300">Balance received at the zone ({pickup.balanceMethod === "mpesa" ? "M-Pesa" : "cash"}).</p>}

      {pickup.extension?.status === "requested" && !finished && (
        <div className="rounded-lg bg-mall-800/70 p-3 space-y-2">
          <p className="text-cream/80">Customer asks for 3 more days: “{pickup.extension.reason}”</p>
          <p className="text-cream/50">Contact them to ask about the delay, then decide.</p>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note (required if you decline)" aria-label="Decision note"
            className="min-h-11 w-full rounded-lg bg-mall-700 px-3 text-cream outline-none sm:min-h-0 sm:py-2" />
          <div className="flex gap-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => run("approve", () => api.put(`/orders/${order._id}/pickup/extension`, { decision: "approved", note }))} className="min-h-11 rounded-lg bg-mall-accent px-3 font-semibold text-mall-900 disabled:opacity-50 sm:min-h-0 sm:py-1.5">Approve 3 days</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => run("decline", () => api.put(`/orders/${order._id}/pickup/extension`, { decision: "declined", note }))} className="min-h-11 rounded-lg border border-cream/20 px-3 text-cream/80 disabled:opacity-50 sm:min-h-0 sm:py-1.5">Decline</button>
          </div>
        </div>
      )}
      {pickup.extension?.status === "approved" && <p className="text-cream/60">Extra 3 days approved.</p>}

      {overdue && paid && pickup.extension?.status !== "requested" && ["confirmed", "ready_for_collection"].includes(order.status) && (
        <button type="button" disabled={busy === "release"} onClick={() => run("release", () => api.post(`/orders/${order._id}/pickup/release`), `Put these items back on sale and add the ${money(total - balanceDue)} paid to the customer's Store Balance? This can't be undone.`)}
          className="min-h-11 rounded-lg border border-amber-300/40 px-3 text-amber-200 disabled:opacity-50 sm:min-h-0 sm:py-1.5">{busy === "release" ? "Releasing..." : "Release to sale and credit Store Balance"}</button>
      )}
      {error && <p role="alert" className="text-red-400">{error}</p>}
    </div>
  );
}
