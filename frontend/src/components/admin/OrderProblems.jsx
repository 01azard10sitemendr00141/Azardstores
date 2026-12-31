import { useState } from "react";
import api from "../../api/client";
import { getReturnRequestLines } from "../../utils/returnQuantities";
import ReturnDecisionForm from "./ReturnDecisionForm";
import DeliveryIssueDecisionForm from "./DeliveryIssueDecisionForm";
import AvailabilityResolutionForm from "./AvailabilityResolutionForm";
import AdminCancellationForm from "./AdminCancellationForm";

const RESOLVED = ["replacement_arranged", "store_credit_arranged", "store_balance_issued"];
const btn = "min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";
const primary = `${btn} bg-mall-accent text-mall-900`;
const quiet = `${btn} border border-cream/20 text-cream`;

function Row({ title, children }) {
  return (
    <div className="border-l-2 border-amber-300/60 py-1 pl-3">
      <p className="text-sm font-semibold text-amber-100">{title}</p>
      {children}
    </div>
  );
}

// Customer-raised problems on one order: cancel requests, delivery problems,
// returns and unavailable items. Each decision opens the same form the classic
// page used, so the rules and the server calls are unchanged.
export default function OrderProblems({ order, onOrder }) {
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const cancels = (order.cancellationRequests || []).filter((r) => r.status === "pending");
  const issues = order.deliveryIssueRequests || [];
  const returns = order.returnRequests || [];
  const availability = order.availabilityIssue?.itemIndexes?.length > 0 ? order.availabilityIssue : null;
  const openIssues = issues.filter((i) => i.status !== "resolved");
  const openReturns = returns.filter((r) => ["pending", "approved"].includes(r.status));
  if (!cancels.length && !openIssues.length && !openReturns.length && !availability) return null;

  async function call(fn, fallback) {
    setBusy(true); setError("");
    try {
      const res = await fn();
      onOrder(res.data);
      setDialog(null);
    } catch (err) {
      throw new Error(err.response?.data?.message || fallback);
    } finally { setBusy(false); }
  }

  const close = () => { if (!busy) setDialog(null); };

  return (
    <section aria-label="Needs attention" className="mb-4 space-y-4">
      {error && <p role="alert" className="border-l-2 border-red-300/60 py-1 pl-3 text-sm text-red-200">{error}</p>}

      {cancels.map((request) => (
        <Row key={request._id} title="Customer asked to cancel">
          <p className="mt-0.5 text-sm text-cream/75">{request.reason}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => setDialog({ type: "cancel", request, decision: "approved" })} className={primary}>Approve and credit balance</button>
            <button type="button" disabled={busy} onClick={() => setDialog({ type: "cancel", request, decision: "rejected" })} className={quiet}>Decline</button>
          </div>
        </Row>
      ))}

      {availability && (
        <Row title={`Unavailable: ${availability.itemIndexes.map((i) => order.items?.[i]?.name || `Item ${i + 1}`).join(", ")}`}>
          {availability.reason && <p className="mt-0.5 text-sm text-cream/75">{availability.reason}</p>}
          <p className="mt-0.5 text-xs text-cream/55">Customer chose: {availability.customerChoice === "replacement" ? "a replacement" : ["store_credit", "store_balance"].includes(availability.customerChoice) ? "store balance" : "nothing yet"}</p>
          {RESOLVED.includes(availability.resolutionStatus)
            ? <p className="mt-1 text-xs text-emerald-200">Resolved: {availability.resolutionStatus === "replacement_arranged" ? "replacement arranged" : "store balance arranged"}.</p>
            : <div className="mt-2"><button type="button" disabled={busy} onClick={() => setDialog({ type: "availability" })} className={primary}>Record how we resolve this</button></div>}
        </Row>
      )}

      {issues.filter((i) => i.status !== "resolved").map((issue) => (
        <Row key={issue._id} title={`Delivery problem · ${issue.status === "investigating" ? "being checked" : "needs review"}`}>
          <p className="mt-0.5 text-sm text-cream/75">{issue.reason}</p>
          {issue.response && <p className="mt-0.5 text-xs text-cream/55">Your last update: {issue.response}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => setDialog({ type: "issue", issue, status: "investigating" })} className={quiet}>Send customer an update</button>
            <button type="button" disabled={busy} onClick={() => setDialog({ type: "issue", issue, status: "resolved" })} className={primary}>Record resolution</button>
          </div>
        </Row>
      ))}

      {openReturns.map((request) => (
        <Row key={request._id} title={`${request.type === "exchange" ? "Exchange" : "Return"} ${request.status === "approved" ? "approved: waiting for the item" : "requested"}`}>
          <p className="mt-0.5 text-sm text-cream/75">{getReturnRequestLines(request, order).map((line) => `${line.name} × ${line.quantity}`).join(", ")}</p>
          <p className="mt-0.5 text-sm text-cream/60">{request.reason}</p>
          {Number(request.storeBalanceAmount) > 0 && <p className="mt-0.5 text-xs text-cream/55">Store balance after inspection: KSh {Number(request.storeBalanceAmount).toLocaleString("en-KE")} (delivery charges excluded)</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {request.status === "pending" && (<>
              <button type="button" disabled={busy} onClick={() => setDialog({ type: "return", request, status: "approved" })} className={primary}>Approve</button>
              <button type="button" disabled={busy} onClick={() => setDialog({ type: "return", request, status: "rejected" })} className={quiet}>Decline</button>
            </>)}
            {request.status === "approved" && <button type="button" disabled={busy} onClick={() => setDialog({ type: "return", request, status: "completed" })} className={primary}>Item received and checked</button>}
          </div>
        </Row>
      ))}

      {dialog?.type === "cancel" && <AdminCancellationForm order={order} request={dialog.request} mode="request" decision={dialog.decision} submitting={busy} onClose={close} onSubmit={(note) => call(() => api.put(`/orders/${order._id}/cancellation-requests/${dialog.request._id}`, { status: dialog.decision, decisionNote: note }), "Could not update the cancellation request.")} />}
      {dialog?.type === "availability" && <AvailabilityResolutionForm order={order} submitting={busy} onClose={close} onSubmit={(payload) => call(() => api.put(`/orders/${order._id}/availability-resolution`, payload), "Could not record the resolution.")} />}
      {dialog?.type === "issue" && <DeliveryIssueDecisionForm order={order} issue={dialog.issue} status={dialog.status} submitting={busy} onClose={close} onSubmit={(note) => call(() => api.put(`/orders/${order._id}/delivery-issues/${dialog.issue._id}`, { status: dialog.status, response: note.trim() }), "Could not update the delivery problem.")} />}
      {dialog?.type === "return" && <ReturnDecisionForm order={order} request={dialog.request} status={dialog.status} submitting={busy} onClose={close} onSubmit={(note, lines) => call(() => api.put(`/orders/${order._id}/returns/${dialog.request._id}`, { status: dialog.status, decisionNote: note, ...(lines ? { inspectionLines: lines } : {}) }), "Could not update the return.")} />}
    </section>
  );
}
