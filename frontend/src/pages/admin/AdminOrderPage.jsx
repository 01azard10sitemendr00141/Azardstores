import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Mail, MessageCircle, Phone } from "lucide-react";
import api from "../../api/client";
import { connectRealtime } from "../../api/realtime";
import { useAuth } from "../../context/AuthContext";
import AdminLoadError from "../../components/AdminLoadError";
import AdminPickupPanel from "../../components/admin/AdminPickupPanel";
import ParcelStatusForm from "../../components/admin/ParcelStatusForm";
import DeliveryCompletionForm from "../../components/admin/DeliveryCompletionForm";
import AdminCancellationForm from "../../components/admin/AdminCancellationForm";
import AdminOrderCorrectionForm from "../../components/admin/AdminOrderCorrectionForm";
import OrderProblems from "../../components/admin/OrderProblems";
import { orderEventLabel, orderEventNote } from "../../utils/orderEventDisplay";
import { FULFILMENT_LABEL, isCash, itemLoaded, customerOf, fulfilmentOf, journeySteps, money, moneyLines, nextStep, whatsappLink } from "../../utils/orderJourney";

const STATUS_WORDS = {
  pending: "Checking stock", confirmed: "Confirmed", shipped: "Sent", ready_for_collection: "Ready to collect", collected: "Collected",
  delivered: "Delivered", cancelled: "Cancelled", expired: "Expired", unavailable: "Unavailable",
};

function Journey({ order }) {
  const steps = journeySteps(order);
  return (
    <ol aria-label="Order progress" className="my-5 flex items-start">
      {steps.map((step, index) => (
        <li key={step.label} className="relative flex min-w-0 flex-1 flex-col items-center text-center">
          {index > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-[7px] h-[2px] w-full ${step.state === "todo" ? "bg-cream/15" : "bg-mall-accent"}`} />}
          <span aria-hidden="true" className={`relative z-10 h-4 w-4 rounded-full border-2 ${step.state === "todo" ? "border-cream/30 bg-mall-900" : "border-mall-accent bg-mall-accent"} ${step.state === "now" ? "ring-4 ring-mall-accent/25" : ""}`} />
          <span className={`mt-2 text-[11px] ${step.state === "todo" ? "text-cream/45" : "text-cream"}`}>{step.label}{step.state === "now" ? <span className="sr-only"> (current step)</span> : null}</span>
        </li>
      ))}
    </ol>
  );
}

function Section({ title, children }) {
  return (
    <section className="border-t border-cream/10 py-4">
      <h2 className="mb-2 font-mono-tag text-[11px] uppercase tracking-[0.14em] text-cream/55">{title}</h2>
      {children}
    </section>
  );
}

export default function AdminOrderPage() {
  const { id } = useParams();
  const { user: staff } = useAuth();
  const canApprove = Boolean(staff?.permissions?.includes("analytics"));
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [requestInfo, setRequestInfo] = useState(null);

  const load = useCallback(() => api.get(`/orders/${id}/admin-view`)
    .then((res) => { setOrder(res.data); setRequestInfo(res.data.stockRequest && typeof res.data.stockRequest === "object" ? res.data.stockRequest : null); setError(""); })
    .catch((err) => setError(err.response?.status === 404 ? "This order could not be found." : "The order could not be loaded."))
    .finally(() => setLoading(false)), [id]);

  useEffect(() => { setLoading(true); load(); }, [load]);
  useEffect(() => {
    const socket = connectRealtime();
    const refresh = (payload) => { if (!payload || !payload.id || payload.id === id) { if (!document.hidden) load(); } };
    ["order-status-updated", "order-details-updated", "order-cancellation-updated"].forEach((name) => socket.on(name, refresh));
    return () => socket.disconnect();
  }, [id, load]);

  async function put(path, body) {
    setBusy(true); setActionError("");
    try {
      const res = await api.put(`/orders/${id}${path}`, body);
      setOrder((prev) => ({ ...prev, ...res.data, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: res.data.adminReviewFlags || prev?.adminReviewFlags }));
      return res.data;
    } catch (err) {
      setActionError(err.response?.data?.message || "That did not work. Refresh the page and try again.");
      return null;
    } finally { setBusy(false); }
  }

  function startStatus(status) {
    setActionError("");
    if (["collected", "delivered"].includes(status)) return setDialog({ type: "complete", status });
    if (["shipped", "ready_for_collection"].includes(status) && fulfilmentOf(order) === "parcel") return setDialog({ type: "parcel", status });
    return put("/status", { status });
  }

  async function submitPayload(payload) {
    setBusy(true);
    try {
      const res = await api.put(`/orders/${id}/status`, payload);
      setOrder((prev) => ({ ...prev, ...res.data, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: res.data.adminReviewFlags || prev?.adminReviewFlags }));
      setDialog(null);
    } catch (err) {
      throw new Error(err.response?.data?.message || "Could not update this order.");
    } finally { setBusy(false); }
  }

  async function confirmLoaded(itemIndex, quantity) {
    setBusy(true); setActionError("");
    try {
      const res = await api.post(`/orders/${id}/loading-items`, { itemIndex, quantity: Number(quantity) });
      setOrder((prev) => ({ ...prev, ...res.data, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: res.data.adminReviewFlags || prev?.adminReviewFlags }));
    } catch (err) {
      setActionError(err.response?.data?.message || "The loading confirmation could not be saved. If fewer are available, resolve it as an unavailable item instead.");
    } finally { setBusy(false); }
  }

  async function submitCorrection(d, payload) {
    setBusy(true);
    try {
      const path = d.mode === "customer" ? "/customer-details" : d.mode === "destination" ? "/destination" : `/additional-payment-refunds/${encodeURIComponent(d.payment.reference)}`;
      const res = await api.put(`/orders/${id}${path}`, payload);
      setOrder((prev) => ({ ...prev, ...res.data, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: res.data.adminReviewFlags || prev?.adminReviewFlags }));
      setDialog(null);
    } catch (err) {
      throw new Error(err.response?.data?.message || "Could not save this order update.");
    } finally { setBusy(false); }
  }

  if (loading) return <p className="py-16 text-center text-sm text-cream/45">Loading order…</p>;
  if (error || !order) return <div><Link to="/admin/orders" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-cream/80"><ArrowLeft size={16} aria-hidden="true" /> Orders</Link><AdminLoadError message={error || "Order unavailable."} onRetry={() => { setLoading(true); load(); }} /></div>;

  const code = String(order._id).slice(-6).toUpperCase();
  const customer = customerOf(order);
  const kind = fulfilmentOf(order);
  const next = nextStep(order);
  const wa = whatsappLink(order.recipient?.phone || customer.phone);
  const closed = ["cancelled", "expired", "unavailable", "collected", "delivered"].includes(order.status);
  const subtotal = (order.items || []).reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
  const staffRequest = order.staffCancelRequest;
  const address = order.deliveryCorrection?.address || order.deliveryAddress;
  const place = [order.deliveryCorrection?.town || order.deliveryTown, order.deliveryCorrection?.county || order.deliveryCounty].filter(Boolean).join(", ");

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex items-center gap-2">
        <Link to="/admin/orders" aria-label="Back to orders" className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-cream/80 hover:bg-cream/10 hover:text-cream"><ArrowLeft size={20} aria-hidden="true" /></Link>
        <h1 className="min-w-0 flex-1 truncate font-mono-tag text-sm font-semibold uppercase tracking-[0.12em] text-cream">Order #{code}</h1>
        <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${closed && !["collected", "delivered"].includes(order.status) ? "border-red-300/30 text-red-200" : "border-mall-accent/40 text-mall-accent"}`}>{STATUS_WORDS[order.status] || order.status}</span>
      </div>
      <header className="mb-1">
        <p className="break-words font-display text-[28px] leading-tight text-cream">{customer.name}</p>
        <p className="mt-1 break-words text-xs text-cream/70">{customer.phone || "No phone"}{customer.email ? ` · ${customer.email}` : " · No email"} · {order.user ? "Has an account" : "Guest"}</p>
        <p className="mt-1 text-xs text-cream/55">{new Date(order.createdAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {FULFILMENT_LABEL[kind]}</p>
      </header>

      <Journey order={order} />

      <OrderProblems order={order} onOrder={(next) => setOrder((prev) => ({ ...prev, ...next, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: next.adminReviewFlags || prev?.adminReviewFlags }))} />

      {actionError && <p role="alert" className="mb-3 border-l-2 border-red-300/60 py-1 pl-3 text-sm text-red-200">{actionError}</p>}

      {staffRequest?.status === "pending" && (
        <div role="status" className="mb-4 border-l-2 border-amber-300/60 py-1 pl-3">
          <p className="text-sm font-semibold text-amber-100">Cancellation requested by {staffRequest.requestedByName || "Orders staff"}</p>
          <p className="mt-0.5 text-sm text-cream/75">{staffRequest.reason}</p>
          {canApprove ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => setDialog({ type: "cancel" })} className="h-11 rounded-xl bg-mall-accent px-5 text-sm font-bold text-mall-900 disabled:opacity-50">Approve and cancel</button>
              <button type="button" disabled={busy} onClick={() => put("/staff-cancel/decline", {})} className="h-11 rounded-xl border border-cream/20 px-5 text-sm font-semibold text-cream disabled:opacity-50">Decline</button>
            </div>
          ) : <p className="mt-1 text-xs text-cream/55">Waiting for the Manager or Owner. The order stays as it is until then.</p>}
        </div>
      )}
      {staffRequest?.status === "declined" && <p className="mb-4 text-xs text-cream/55">Cancellation request declined by {staffRequest.decidedByName || "the Manager"}{staffRequest.decisionNote ? `: ${staffRequest.decisionNote}` : ""}.</p>}
      {order.adminReviewFlags?.length > 0 && (
        <div role="status" className="mb-4 border-l-2 border-amber-300/60 py-1 pl-3 text-sm text-amber-100">
          <p className="font-semibold">Check this order</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-cream/75">{order.adminReviewFlags.map((flag) => <li key={flag}>{flag}</li>)}</ul>
        </div>
      )}

      {next.label ? (
        <button type="button" disabled={busy} onClick={() => startStatus(next.status)} className="h-12 w-full rounded-xl bg-mall-accent px-5 text-[15px] font-bold text-mall-900 disabled:opacity-50 sm:w-auto">{busy ? "Saving…" : next.label}</button>
      ) : next.waiting ? <p className="text-sm text-cream/60">{next.waiting}</p> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {customer.phone && <a href={`tel:${customer.phone}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-cream/15 px-4 text-sm text-cream"><Phone size={15} aria-hidden="true" /> Call</a>}
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl border border-cream/15 px-4 text-sm text-cream"><MessageCircle size={15} aria-hidden="true" /> WhatsApp</a>}
        {customer.email && <a href={`mailto:${customer.email}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-cream/15 px-4 text-sm text-cream"><Mail size={15} aria-hidden="true" /> Email</a>}
      </div>
      {(customer.phone || customer.email) && <p className="mt-2 break-all text-xs text-cream/55">{[customer.phone, customer.email].filter(Boolean).join(" · ")}</p>}

      <div className="mt-5">
        <Section title="Items">
          <ul className="divide-y divide-cream/10">
            {(order.items || []).map((item, index) => (
              <li key={index} className="flex items-start justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[15px] text-cream">{item.name}</span>
                  <span className="block text-xs text-cream/55">Qty {item.quantity}{item.variantName ? ` · ${item.variantName}` : ""}</span>
                  {order.loadingCheckpointRequired && order.status === "confirmed" && (itemLoaded(item)
                    ? <span className="mt-1 block text-xs text-emerald-200">Loaded · {item.loadedBy?.name || "Staff"}</span>
                    : (isCash(order) || order.paymentStatus === "paid")
                      ? <button type="button" disabled={busy} onClick={() => confirmLoaded(index, item.quantity)} className="mt-2 min-h-10 rounded-xl border border-mall-accent/40 px-3 text-xs font-semibold text-mall-accent disabled:opacity-50">I counted {item.quantity}: confirm loaded</button>
                      : <span className="mt-1 block text-xs text-amber-200">Waiting for payment before loading.</span>)}
                </span>
                <span className="shrink-0 text-sm text-cream/85">{money(Number(item.price || 0) * Number(item.quantity || 0))}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={kind === "pickup" ? "Collection" : kind === "cbd" ? "Delivery" : "Parcel"}>
          {kind === "pickup" ? (
            <div className="space-y-1 text-sm text-cream/80">
              <p>{address || "Pickup zone"}</p>
              {order.pickup?.collectionCode && !order.pickup?.collectedAt && <p>Collection code <strong className="ml-1 font-mono-tag tracking-[0.2em] text-cream">{order.pickup.collectionCode}</strong></p>}
              {order.recipient?.name && <p>Collected by <strong className="font-medium text-cream">{order.recipient.name}</strong> {order.recipient.phone}</p>}
            </div>
          ) : (
            <div className="space-y-1 text-sm text-cream/80">
              {place && <p className="text-cream/60">{place}</p>}
              <p>{address || "Address not recorded"}</p>
              {order.recipient?.name && <p>For <strong className="font-medium text-cream">{order.recipient.name}</strong> {order.recipient.phone}</p>}
              {order.deliveryInstructions && <p className="text-xs text-cream/55">Customer note: {order.deliveryInstructions}</p>}
              {order.deliveryRoute?.serviceType === "parcel" && order.deliveryRoute?.carrier && <p className="text-xs text-cream/55">{order.deliveryRoute.carrier}{order.deliveryRoute.officeName ? ` · ${order.deliveryRoute.officeName}` : ""}{order.deliveryRoute.officeAddress ? ` · ${order.deliveryRoute.officeAddress}` : ""}{order.deliveryRoute.estimatedDays ? ` · about ${order.deliveryRoute.estimatedDays} days` : ""}</p>}
              {order.parcelReference && <p className="text-xs text-cream/55">Parcel reference {order.parcelReference}{order.collectionBranch ? ` · ${order.collectionBranch}` : ""}</p>}
            </div>
          )}
        </Section>

        <Section title="Money">
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-cream/60"><span>Items</span><span>{money(subtotal)}</span></div>
            <div className="flex justify-between text-cream/60"><span>Delivery</span><span>{Number(order.deliveryFee || 0) > 0 ? money(order.deliveryFee) : "Free"}</span></div>
            <div className="flex justify-between font-semibold text-cream"><span>Order total</span><span>{money(order.totalAmount)}</span></div>
            {moneyLines(order).map((line) => (
              <div key={line.label} className={`flex justify-between pt-1 ${line.tone === "owe" ? "text-amber-200" : line.tone === "ok" ? "text-emerald-200" : "text-cream/60"}`}><span>{line.label}</span><span>{line.value}</span></div>
            ))}
          </div>
          {kind === "pickup" && <div className="mt-3"><AdminPickupPanel order={order} onUpdated={(updated) => setOrder((prev) => ({ ...prev, ...updated, user: prev?.user, replacementOrder: prev?.replacementOrder }))} /></div>}
        </Section>

        {requestInfo && (
          <Section title="The request">
            <ul>
              {requestInfo.items?.map((item) => {
                const price = item.confirmedCustomerPrice;
                const cost = item.supplierUnitCost;
                const qty = item.confirmedQuantity ?? item.quantity;
                return (
                  <li key={item._id} className="border-b border-cream/10 py-2.5 last:border-0">
                    <p className="text-[15px] text-cream">{item.name}{item.variantName ? ` · ${item.variantName}` : ""} <span className="text-cream/55">× {item.quantity}</span></p>
                    {item.availabilityStatus === "unavailable"
                      ? <p className="text-xs text-amber-200">Not available{item.unavailableReason ? `: ${item.unavailableReason}` : ""}</p>
                      : <p className="text-xs text-cream/60">
                        Listed {money(item.catalogPrice)}{price != null ? ` · quoted ${money(price)} each` : ""}{item.confirmedQuantity != null && item.confirmedQuantity !== item.quantity ? ` · ${item.confirmedQuantity} confirmed` : ""}{item.transferTimeHours ? ` · ready in ${item.transferTimeHours} h` : ""}
                      </p>}
                    {canApprove && cost != null && price != null && <p className="text-xs text-cream/50">Cost {money(cost)} each{item.supplier?.name ? ` · ${item.supplier.name}` : ""} · margin {money((Number(price) - Number(cost)) * Number(qty))}</p>}
                    {item.confirmedAt && <p className="text-[11px] text-cream/40">Checked {new Date(item.confirmedAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{item.confirmedBy?.name ? ` by ${item.confirmedBy.name}` : ""}</p>}
                  </li>
                );
              })}
            </ul>
            {requestInfo.quoteExpiresAt && <p className="mt-2 text-xs text-cream/55">Quote held until {new Date(requestInfo.quoteExpiresAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
            {requestInfo.events?.length > 0 && (
              <details className="mt-2 text-xs text-cream/55">
                <summary className="min-h-10 cursor-pointer py-2 font-semibold text-cream/75">Request history</summary>
                <ul className="space-y-1.5 border-l border-cream/15 pl-3">
                  {[...requestInfo.events].reverse().map((event, i) => <li key={i}>{event.label}{event.note ? `: ${event.note}` : ""} <span className="text-cream/35">· {new Date(event.createdAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></li>)}
                </ul>
              </details>
            )}
            <Link to="/admin/orders?tab=requests" className="mt-2 inline-block text-xs text-mall-accent underline">Open the Requests tab</Link>
          </Section>
        )}

        <Section title="Payment details">
          <div className="space-y-1 text-sm text-cream/75">
            <p>Method: {({ cod: "Cash", mpesa: "M-Pesa", paystack: "Card (Paystack)", store_balance: "Store Balance", pending: "Not chosen yet" })[order.paymentMethod] || order.paymentMethod} · {order.paymentStatus}{order.paymentTestMode ? " · test payment" : ""}</p>
            {Number(order.storeBalanceApplied) > 0 && <p>Store Balance used: {money(order.storeBalanceApplied)} ({order.storeBalanceStatus})</p>}
            {order.storeBalanceCreditedAt && <p>Returned to Store Balance: {money(order.storeBalanceCreditedAmount ?? order.storeBalanceAmount)} on {new Date(order.storeBalanceCreditedAt).toLocaleDateString("en-KE")}</p>}
            {order.replacementFor && <p>Replacement for <Link className="text-mall-accent underline" to={`/admin/orders/${order.replacementFor}`}>order #{String(order.replacementFor).slice(-6).toUpperCase()}</Link>{Number(order.replacementPriceDifference) ? ` · price difference ${money(order.replacementPriceDifference)}` : ""}</p>}
          </div>
          {order.paymentAttempts?.length > 0 && (
            <ul className="mt-2 space-y-1.5 text-xs text-cream/60">
              {order.paymentAttempts.map((attempt) => (
                <li key={attempt.reference} className="break-all border-l border-cream/15 pl-3">
                  {attempt.provider === "mpesa" ? "M-Pesa" : "Card"} · {attempt.status}{attempt.phone ? ` · ${attempt.phone}` : ""} · {new Date(attempt.createdAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}<br />
                  <span className="text-cream/40">Ref {attempt.reference}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="More">
          <div className="flex flex-wrap gap-2">
            {!closed && <button type="button" disabled={busy || staffRequest?.status === "pending"} onClick={() => setDialog({ type: "cancel" })} className="h-10 rounded-xl border border-red-300/30 px-4 text-sm text-red-200 disabled:opacity-40">{canApprove ? "Cancel order" : "Request cancellation"}</button>}
            <button type="button" disabled={busy} onClick={() => setDialog({ type: "correct", mode: "customer" })} className="h-10 rounded-xl border border-cream/15 px-4 text-sm text-cream/80 disabled:opacity-40">Correct customer details</button>
            {isCash(order) && ["unpaid", "failed"].includes(order.paymentStatus) && ["collected", "delivered"].includes(order.status) && <button type="button" disabled={busy} onClick={async () => { setActionError(""); try { const res = await api.put(`/orders/${id}/payment-status`, { paymentStatus: "paid" }); setOrder((prev) => ({ ...prev, ...res.data, user: prev?.user, replacementOrder: prev?.replacementOrder, adminReviewFlags: res.data.adminReviewFlags || prev?.adminReviewFlags })); } catch (err) { setActionError(err.response?.data?.message || "Could not record the payment."); } }} className="h-10 rounded-xl border border-emerald-300/30 px-4 text-sm text-emerald-200 disabled:opacity-40">Mark cash as received</button>}
            {kind !== "pickup" && <button type="button" disabled={busy} onClick={() => setDialog({ type: "correct", mode: "destination" })} className="h-10 rounded-xl border border-cream/15 px-4 text-sm text-cream/80 disabled:opacity-40">Correct delivery address</button>}
            {["cancelled", "expired", "unavailable"].includes(order.status) && order.paymentStatus === "paid" && !order.storeBalanceCreditedAt && <button type="button" disabled={busy} onClick={() => put("/status", { status: order.status })} className="h-10 rounded-xl border border-amber-300/30 px-4 text-sm text-amber-100 disabled:opacity-40">Retry store balance credit</button>}
          </div>
          {order.additionalPaymentRefunds?.length > 0 && (
            <div className="mt-3 space-y-2">
              {order.additionalPaymentRefunds.map((payment) => (
                <div key={payment.reference} className="border-l-2 border-amber-300/60 py-1 pl-3 text-sm">
                  <p className="text-amber-100">Extra payment · KSh {Number(payment.amount).toLocaleString("en-KE")} · {payment.status === "refunded" ? "refunded" : "needs refund"}</p>
                  <p className="break-all text-xs text-cream/50">Ref {payment.reference}{payment.refundReference ? ` · refund ${payment.refundReference}` : ""}</p>
                  {payment.status === "refund_pending" && <button type="button" disabled={busy} onClick={() => setDialog({ type: "correct", mode: "refund", payment })} className="mt-1 h-10 rounded-xl border border-cream/20 px-4 text-sm text-cream disabled:opacity-40">Record the refund</button>}
                </div>
              ))}
            </div>
          )}
          {order.adminCorrections?.length > 0 && (
            <div className="mt-3 space-y-1 text-xs text-cream/55">
              {order.adminCorrections.map((c, i) => <p key={i}>Corrected {new Date(c.createdAt).toLocaleDateString("en-KE")}: {c.changes?.map((ch) => `${ch.field} "${ch.before || "empty"}" → "${ch.after}"`).join("; ") || c.reason}</p>)}
            </div>
          )}
        </Section>

        {order.events?.length > 0 && (
          <details className="border-t border-cream/10 pt-3">
            <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold text-cream/80">Order history ({order.events.length})</summary>
            <div className="mt-2 space-y-2 border-l border-cream/15 pl-3">
              {[...order.events].reverse().map((event, index) => (
                <div key={`${event.type}-${index}`}>
                  <p className="text-sm capitalize text-cream/80">{orderEventLabel(event)}</p>
                  {orderEventNote(event) && <p className="text-xs text-cream/55">{orderEventNote(event)}</p>}
                  <p className="text-[11px] text-cream/40">{new Date(event.createdAt).toLocaleString("en-KE")}</p>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {dialog?.type === "complete" && <DeliveryCompletionForm order={order} status={dialog.status} submitting={busy} onClose={() => setDialog(null)} onSubmit={submitPayload} />}
      {dialog?.type === "parcel" && <ParcelStatusForm order={order} status={dialog.status} submitting={busy} onClose={() => setDialog(null)} onSubmit={submitPayload} />}
      {dialog?.type === "correct" && <AdminOrderCorrectionForm order={order} payment={dialog.payment} mode={dialog.mode} submitting={busy} onClose={() => !busy && setDialog(null)} onSubmit={(payload) => submitCorrection(dialog, payload)} />}
      {dialog?.type === "cancel" && <AdminCancellationForm order={order} mode="status" submitting={busy} onClose={() => setDialog(null)} onSubmit={(note) => submitPayload({ status: "cancelled", cancellationReason: note })} />}
    </div>
  );
}
