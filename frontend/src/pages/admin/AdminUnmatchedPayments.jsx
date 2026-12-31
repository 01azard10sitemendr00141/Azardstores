import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import api from "../../api/client";
import AdminLoadError from "../../components/AdminLoadError";
import AdminOrderCorrectionForm from "../../components/admin/AdminOrderCorrectionForm";

const btn = "min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";

export default function AdminUnmatchedPayments() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.get("/payments/unmatched")
    .then((res) => { setPayments(res.data || []); setError(""); })
    .catch(() => setError("Payments could not be loaded. Retry before treating this list as clear."))
    .finally(() => setLoading(false)), []);
  useEffect(() => { load(); }, [load]);

  async function submit(payload) {
    setBusy(true);
    try {
      await api.put(`/payments/unmatched/${dialog.payment._id}/${dialog.mode === "reconcile" ? "reconcile" : "store-balance"}`, payload);
      setDialog(null);
      await load();
    } catch (err) {
      throw new Error(err.response?.data?.message || "Could not save this update.");
    } finally { setBusy(false); }
  }

  const open = (payment, mode) => setDialog({ payment, mode, order: payment.order || { _id: payment.metadataOrderId || payment._id } });

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex items-center gap-2">
        <Link to="/admin/orders" aria-label="Back to orders" className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-cream/80 hover:bg-cream/10"><ArrowLeft size={20} aria-hidden="true" /></Link>
        <h1 className="font-mono-tag text-sm font-semibold uppercase tracking-[0.12em] text-cream">Payments to match</h1>
      </div>
      <p className="mb-4 text-sm text-cream/60">Money that arrived but did not match an order. Check the customer, the order and the exact amount before linking.</p>
      {error ? <AdminLoadError message={error} onRetry={load} /> : loading ? <p className="py-14 text-center text-sm text-cream/45">Loading…</p> : payments.length === 0 ? (
        <p className="border-b border-cream/10 py-6 text-sm text-cream/55">Every payment is matched.</p>
      ) : (
        <ul>
          {payments.map((payment) => (
            <li key={payment._id} className="border-b border-cream/10 py-4">
              <p className="text-[15px] font-semibold text-cream">KSh {(Number(payment.amountSubunit) / 100).toLocaleString("en-KE")} <span className="text-xs font-normal text-cream/55">· {payment.currency} · {payment.status === "refund_pending" ? "extra payment, needs refund review" : "not matched"}</span></p>
              {payment.issueReason && <p className="mt-1 text-sm text-amber-100">{payment.issueReason}</p>}
              <p className="mt-1 text-xs text-cream/55">Customer email: {payment.customerEmail || "not available, cannot be linked safely"}</p>
              <p className="mt-0.5 break-all text-xs text-cream/40">Reference {payment.reference} · received {new Date(payment.createdAt).toLocaleString("en-KE")}</p>
              {payment.order && <p className="mt-1 text-xs text-amber-100">Possible order: <Link className="underline" to={`/admin/orders/${payment.order._id}`}>#{String(payment.order._id).slice(-6).toUpperCase()}</Link>. It stays unpaid until this is sorted out.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {payment.status === "open" && !payment.issueReason && <button type="button" disabled={busy || !payment.customerEmail} onClick={() => open(payment, "reconcile")} className={`${btn} bg-mall-accent text-mall-900`}>Match to an order</button>}
                {payment.status === "open" && payment.issueReason && payment.order && payment.currency === "KES" && payment.domain === "live" && <button type="button" disabled={busy || !payment.customerEmail} onClick={() => open(payment, "credit_balance")} className={`${btn} border border-cream/20 text-cream`}>Credit to customer's store balance</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog && <AdminOrderCorrectionForm order={dialog.order} payment={dialog.payment} mode={dialog.mode} submitting={busy} onClose={() => !busy && setDialog(null)} onSubmit={submit} />}
    </div>
  );
}
