import { useState } from "react";
import { MapPin, Clock } from "lucide-react";
import api from "../api/client";

const STATE_TEXT = {
  awaiting_payment: "Waiting for your payment",
  cash_at_zone: "Pay cash when you collect",
  reserved: "Reserved for you",
  due_today: "Collect today",
  overdue: "Collection time ended",
  collected: "Collected",
  expired: "Released back on sale",
};

const money = (amount) => `KSh ${Number(amount || 0).toLocaleString()}`;
const formatDate = (value) => new Date(value).toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short" });

// Pickup zone orders: where to collect, the deadline, what to pay at the zone,
// and the one-time request for 3 more days (fully paid orders only).
export default function PickupStatus({ order, onUpdated }) {
  const summary = order.pickupSummary;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!summary) return null;
  const extension = order.pickup?.extension?.status;

  async function requestExtension(event) {
    event.preventDefault();
    setError("");
    if (reason.trim().length < 8) { setError("Tell us briefly why you need more time"); return; }
    setBusy(true);
    try {
      const res = await api.post(`/orders/${order._id}/pickup/extension-request`, { reason: reason.trim() });
      onUpdated?.(res.data);
      setAsking(false);
    } catch (err) {
      setError(err.response?.data?.message || "Could not send your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border-l-2 border-mall-accent/60 pl-3.5 text-sm">
      <div className="flex items-start gap-2.5">
        <MapPin size={15} className="mt-0.5 shrink-0 text-mall-accent" />
        <div className="min-w-0">
          <p className="font-medium text-cream">Pickup zone · {STATE_TEXT[summary.state] || "Pickup"}</p>
          <p className="mt-0.5 text-xs text-cream/70">{order.deliveryAddress}</p>
        </div>
      </div>
      {order.pickup?.collectBy && !["collected", "expired"].includes(summary.state) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-cream/80"><Clock size={12} /> Collect by {formatDate(order.pickup.collectBy)}</p>
      )}
      {order.pickup?.collectionCode && !["collected", "expired"].includes(summary.state) && (
        <p className="mt-2 text-xs text-cream/80">Collection code: <strong className="font-mono-tag tracking-widest text-cream">{order.pickup.collectionCode}</strong>. Show it when you collect{order.recipient?.name ? `, or give it to ${order.recipient.name}` : ", or give it to the person collecting for you"}.</p>
      )}
      {summary.payOnlineNow > 0 && <p className="mt-2 text-xs text-cream/80">To pay online: {money(summary.payOnlineNow)}</p>}
      {summary.payAtZone > 0 && <p className="mt-2 text-xs text-cream/80">To pay at the pickup zone: {money(summary.payAtZone)} (cash or M-Pesa)</p>}
      {extension === "requested" && <p className="mt-2 text-xs text-cream/80">Your request for 3 more days is being reviewed.</p>}
      {extension === "approved" && <p className="mt-2 text-xs text-emerald-300">Extra 3 days approved.</p>}
      {extension === "declined" && <p className="mt-2 text-xs text-cream/80">Extra time wasn't approved{order.pickup?.extension?.decisionNote ? `: ${order.pickup.extension.decisionNote}` : "."}</p>}
      {summary.canRequestExtension && !asking && (
        <button type="button" onClick={() => setAsking(true)} className="mt-2 min-h-11 text-xs text-mall-accent hover:underline sm:min-h-0">Need 3 more days?</button>
      )}
      {asking && (
        <form onSubmit={requestExtension} className="mt-2 space-y-2">
          <label className="block text-xs text-cream/80" htmlFor={`pickup-reason-${order._id}`}>Why do you need more time?</label>
          <textarea id={`pickup-reason-${order._id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2}
            className="w-full rounded-lg bg-mall-700 px-3 py-2 text-sm text-cream outline-none focus:ring-1 focus:ring-mall-accent" />
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="h-11 rounded-full bg-mall-accent px-5 text-xs font-semibold text-mall-900 disabled:opacity-50">{busy ? "Sending..." : "Send request"}</button>
            <button type="button" onClick={() => setAsking(false)} className="min-h-11 px-3 text-xs text-cream/70">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
