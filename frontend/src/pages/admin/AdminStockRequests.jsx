import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleDashed,
  Clock3,
  PackageCheck,
  PackageX,
  RefreshCw,
  Search,
  UserRoundCheck,
} from "lucide-react";
import api from "../../api/client";
import { connectRealtime } from "../../api/realtime";
import AdminLoadError from "../../components/AdminLoadError";
import useModalAccessibility from "../../hooks/useModalAccessibility";
import { isStockConfirmationFresh } from "../../utils/stockRequestFreshness";

const STATUS_OPTIONS = [
  ["all", "All statuses"],
  ["checking", "Checking"],
  ["partial", "Partially resolved"],
  ["customer_action", "Customer decision"],
  ["quoted", "Quote active"],
  ["expired", "Expired"],
  ["released", "Released"],
  ["cancelled", "Cancelled"],
  ["converted", "Converted"],
];

const STATUS_CONFIG = {
  checking: { label: "Checking", tone: "text-mall-accent", surface: "bg-mall-accent/10 border-mall-accent/20" },
  partial: { label: "Partial", tone: "text-amber-200", surface: "bg-amber-300/10 border-amber-300/20" },
  customer_action: { label: "Customer decision", tone: "text-amber-100", surface: "bg-amber-300/10 border-amber-300/20" },
  quoted: { label: "Quote active", tone: "text-emerald-200", surface: "bg-emerald-300/10 border-emerald-300/20" },
  expired: { label: "Expired", tone: "text-cream/60", surface: "bg-cream/5 border-cream/10" },
  released: { label: "Released", tone: "text-cream/60", surface: "bg-cream/5 border-cream/10" },
  cancelled: { label: "Cancelled", tone: "text-red-200", surface: "bg-red-300/10 border-red-300/20" },
  converted: { label: "Converted", tone: "text-emerald-200", surface: "bg-emerald-300/10 border-emerald-300/20" },
};

export default function AdminStockRequests() {
  const [requests, setRequests] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const status = "all";
  const [filter, setFilter] = useState("todo");
  const [selectedId, setSelectedId] = useState("");
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onChange = (event) => setWide(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [savingId, setSavingId] = useState("");
  const [reopenTarget, setReopenTarget] = useState(null);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState("");
  const reopenDialogRef = useRef(null);
  const [releaseTarget, setReleaseTarget] = useState(null);
  const [physicallyReturned, setPhysicallyReturned] = useState(false);
  const [releaseError, setReleaseError] = useState("");
  const releaseDialogRef = useRef(null);
  const releaseBusy = Boolean(releaseTarget && savingId === releaseTarget.requestId);
  const reopenBusy = Boolean(reopenTarget && savingId === `${reopenTarget.requestId}:${reopenTarget.item._id}`);
  useModalAccessibility(reopenDialogRef, () => {
    if (!reopenBusy) setReopenTarget(null);
  }, reopenBusy, Boolean(reopenTarget));
  useModalAccessibility(releaseDialogRef, () => {
    if (!releaseBusy) setReleaseTarget(null);
  }, releaseBusy, Boolean(releaseTarget));

  async function load({ showLoading = true } = {}) {
    if (showLoading) setLoading(true);
    setLoadError("");
    try {
      const [requestResponse, supplierResponse] = await Promise.all([
        api.get("/stock-requests/admin", {
          params: { status: status === "all" ? undefined : status, limit: 100 },
        }),
        api.get("/suppliers", { params: { limit: 100 } }),
      ]);
      setRequests(requestResponse.data.requests || []);
      setSuppliers(supplierResponse.data.suppliers || []);
    } catch (requestError) {
      setLoadError(requestError.response?.data?.message || "Stock requests could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [status]);
  useEffect(() => {
    const socket = connectRealtime();
    const refreshRequests = () => load({ showLoading: false });
    socket.on("new-order", refreshRequests);
    socket.on("order-details-updated", refreshRequests);
    socket.on("order-status-updated", refreshRequests);
    return () => socket.disconnect();
  }, [status]);

  async function confirmItem(requestId, item, fields) {
    setSavingId(`${requestId}:${item._id}`);
    setError("");
    setSuccess("");
    try {
      const response = await api.post(`/stock-requests/${requestId}/confirm-item`, {
        itemId: item._id,
        supplierId: fields.supplierId,
        confirmedQuantity: item.quantity,
        supplierUnitCost: fields.supplierUnitCost,
        confirmedCustomerPrice: fields.confirmedCustomerPrice,
        transferTimeHours: fields.transferTimeHours,
      });
      setSuccess(response.data?.status === "quoted"
        ? "Availability reconfirmed. The fresh 12-hour quote is now active."
        : "Item availability confirmed and held for the exact requested quantity.");
      await load({ showLoading: false });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The item could not be confirmed.");
    } finally {
      setSavingId("");
    }
  }

  async function markUnavailable(requestId, item, reason) {
    setSavingId(`${requestId}:${item._id}`);
    setError("");
    setSuccess("");
    try {
      await api.post(`/stock-requests/${requestId}/unavailable-item`, { itemId: item._id, reason });
      setSuccess("Item marked unavailable.");
      await load({ showLoading: false });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The item availability could not be updated.");
    } finally {
      setSavingId("");
    }
  }

  function openReopenDialog(requestId, item, requestStatus) {
    setReopenTarget({ requestId, item, requestStatus });
    setReopenReason("");
    setReopenError("");
    setError("");
    setSuccess("");
  }

  async function submitReopenDecision(event) {
    event.preventDefault();
    if (!reopenTarget || reopenReason.trim().length < 8) return;
    const { requestId, item } = reopenTarget;
    setSavingId(`${requestId}:${item._id}`);
    setReopenError("");
    try {
      await api.post(`/stock-requests/${requestId}/reopen-item`, {
        itemId: item._id,
        reason: reopenReason.trim(),
      });
      setSuccess(reopenTarget.requestStatus === "quoted"
        ? "Item reopened. The active quote has been withdrawn until the correction is confirmed."
        : "Item reopened. Its saved decision has been cleared for correction.");
      setReopenTarget(null);
      setReopenReason("");
      await load({ showLoading: false });
    } catch (requestError) {
      setReopenError(requestError.response?.data?.message || "The item decision could not be reopened.");
    } finally {
      setSavingId("");
    }
  }

  function openReleaseDialog(requestId) {
    setReleaseTarget({ requestId });
    setPhysicallyReturned(false);
    setReleaseError("");
    setError("");
    setSuccess("");
  }

  async function submitPhysicalRelease(event) {
    event.preventDefault();
    if (!releaseTarget || !physicallyReturned) return;
    setSavingId(releaseTarget.requestId);
    setReleaseError("");
    try {
      await api.post(`/stock-requests/${releaseTarget.requestId}/release`, { physicallyReturned: true });
      setSuccess("Physical supplier-hold return recorded. The hold is now released.");
      setReleaseTarget(null);
      setPhysicallyReturned(false);
      await load({ showLoading: false });
    } catch (requestError) {
      setReleaseError(requestError.response?.data?.message || "The physical return could not be recorded.");
    } finally {
      setSavingId("");
    }
  }

  async function action(requestId, name) {
    setSavingId(requestId);
    setError("");
    setSuccess("");
    try {
      const response = await api.post(`/stock-requests/${requestId}/${name}`);
      const messages = {
        recheck: "Fresh recheck started. Reconfirm every requested line before a new 12-hour quote can start.",
        extend: response.data?.status === "partial"
          ? "Quote paused. Reconfirm the flagged stock lines; a fresh 12-hour quote starts after the final check."
          : "Quote extended for another 12 hours.",
        expire: "Quote expired. Held stock can now be released.",
        release: "Held stock release has been confirmed.",
      };
      setSuccess(messages[name] || "Stock request updated.");
      await load({ showLoading: false });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The stock request could not be updated.");
    } finally {
      setSavingId("");
    }
  }

  const metrics = useMemo(() => {
    return requests.reduce((result, request) => {
      const progress = getProgress(request.items);
      const reconciliation = getReconciliation(request, progress);
      if (reconciliation || (["checking", "partial"].includes(request.status) && progress.pending > 0)) result.staff += 1;
      if (request.status === "customer_action" && !reconciliation) result.customer += 1;
      if (request.status === "quoted" && request.quoteExpiresAt && !reconciliation) result.quotes += 1;
      if (!reconciliation && ["expired", "released", "cancelled", "converted"].includes(request.status)) result.closed += 1;
      return result;
    }, { staff: 0, customer: 0, quotes: 0, closed: 0 });
  }, [requests]);

  const filterOf = (request) => {
    const progress = getProgress(request.items);
    const reconciliation = getReconciliation(request, progress);
    if (reconciliation || (["checking", "partial"].includes(request.status) && progress.pending > 0)) return "todo";
    if (request.status === "customer_action") return "customer";
    if (request.status === "quoted") return "quoted";
    return "closed";
  };
  const filterCounts = useMemo(() => requests.reduce((result, request) => {
    result[filterOf(request)] += 1;
    result.all += 1;
    return result;
  }, { all: 0, todo: 0, customer: 0, quoted: 0, closed: 0 }), [requests]);

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();
    const matches = requests.filter((request) => {
      if (filter !== "all" && filterOf(request) !== filter) return false;
      if (!term) return true;
      const text = [
        request._id,
        request.guestInfo?.name,
        request.guestInfo?.phone,
        request.guestInfo?.email,
        ...(request.items || []).map((item) => `${item.name || ""} ${item.variantName || ""}`),
      ].join(" ").toLowerCase();
      return text.includes(term);
    });
    return matches.sort((a, b) => queuePriority(a) - queuePriority(b) || new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  }, [requests, search, filter]);

  const selected = filteredRequests.find((request) => request._id === selectedId) || (wide ? filteredRequests[0] : null);
  const showingDetail = Boolean(selected) && (wide || Boolean(selectedId));

  return (
    <main>
      {!(showingDetail && !wide) && (
        <header className="mb-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-mono-tag text-[10px] uppercase tracking-[0.16em] text-mall-accent">Needs you now</p>
              <h1 className="mt-1 font-display text-[28px] leading-none text-cream">Stock requests</h1>
            </div>
            <button type="button" onClick={() => load({ showLoading: false })} disabled={loading} aria-label="Refresh" className="inline-flex h-10 w-10 items-center justify-center rounded-full text-cream/70 hover:text-cream disabled:opacity-50">
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-3 divide-x divide-cream/10 border-y border-cream/10">
            <QueueMetric label="To check" value={metrics.staff} tone={metrics.staff ? "text-mall-accent" : "text-cream"} />
            <QueueMetric label="Customer's turn" value={metrics.customer} tone="text-amber-200" />
            <QueueMetric label="Quoted" value={metrics.quotes} tone="text-emerald-200" />
          </div>
        </header>
      )}

      <div aria-live="polite">
        {error && <p role="alert" className="mb-4 rounded-xl border border-red-300/20 bg-red-300/5 px-4 py-3 text-xs text-red-200">{error}</p>}
        {success && <p role="status" className="mb-4 rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-4 py-3 text-xs text-emerald-200">{success}</p>}
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs text-cream/40">Loading stock requests…</div>
      ) : loadError ? (
        <AdminLoadError message={loadError} onRetry={() => load()} />
      ) : (
        <div className={wide ? "grid grid-cols-[380px_minmax(0,1fr)] items-start gap-6" : ""}>
          {(wide || !showingDetail) && (
            <section aria-label="Requests">
              <div role="tablist" aria-label="Request filters" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-3">
                {[["todo", "To check"], ["customer", "Customer"], ["quoted", "Quoted"], ["closed", "Closed"], ["all", "All"]].map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => { setFilter(key); setSelectedId(""); }} className={`h-9 shrink-0 rounded-full border px-4 text-[13px] font-semibold ${filter === key ? "border-cream bg-cream text-mall-900" : "border-cream/15 text-cream"}`}>
                    {label}<span className="ml-1.5 opacity-70">{filterCounts[key]}</span>
                  </button>
                ))}
              </div>
              <label className="relative mb-2 block">
                <span className="sr-only">Search stock requests</span>
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cream/35" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer, request or item" className="h-11 w-full rounded-xl border border-cream/10 bg-mall-900/70 px-10 text-sm text-cream outline-none placeholder:text-cream/30 focus:border-mall-accent" />
              </label>
              {filteredRequests.length === 0 ? (
                <p className="py-14 text-center text-sm text-cream/55">{requests.length ? "Nothing here. Nice." : "No stock requests yet."}</p>
              ) : (
                <ul className="divide-y divide-cream/10">
                  {filteredRequests.map((request) => (
                    <RequestRow key={request._id} request={request} active={wide && selected?._id === request._id} onOpen={() => setSelectedId(request._id)} />
                  ))}
                </ul>
              )}
            </section>
          )}
          {showingDetail && selected && (
            <section aria-label="Request detail" className={wide ? "sticky top-4 min-w-0" : "min-w-0"}>
              {!wide && (
                <button type="button" onClick={() => setSelectedId("")} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-cream/80 hover:text-cream"><ArrowLeft size={16} aria-hidden="true" /> All requests</button>
              )}
              <RequestCard
                key={selected._id}
                request={selected}
                queueIndex={filteredRequests.findIndex((item) => item._id === selected._id) + 1}
                suppliers={suppliers}
                savingId={savingId}
                onConfirm={confirmItem}
                onUnavailable={markUnavailable}
                onReopen={openReopenDialog}
                onAction={action}
                onRelease={openReleaseDialog}
                onRefresh={() => load({ showLoading: false })}
              />
            </section>
          )}
        </div>
      )}
      {reopenTarget && (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="presentation">
          <form
            ref={reopenDialogRef}
            onSubmit={submitReopenDecision}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reopen-stock-item-title"
            aria-describedby="reopen-stock-item-description"
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-cream/10 bg-mall-900 p-5 shadow-2xl sm:rounded-2xl sm:p-6"
          >
            <p className="font-mono-tag text-[9px] uppercase tracking-[0.16em] text-mall-orange">Stock decision correction</p>
            <h2 id="reopen-stock-item-title" className="mt-1 font-display text-xl text-cream">Reopen this item?</h2>
            <p id="reopen-stock-item-description" className="mt-2 text-sm leading-relaxed text-cream/60">
              <span className="font-medium text-cream">{reopenTarget.item.name}</span> will return to pending so you can check it again. Its saved supplier and price values will remain available to edit.
              {reopenTarget.requestStatus === "quoted" && " This will withdraw the active quote. The 12-hour quote restarts only after the required stock checks are complete."}
            </p>
            <label htmlFor="reopen-stock-item-reason" className="mt-5 block text-xs font-medium text-cream/70">Why are you correcting this decision?</label>
            <textarea
              id="reopen-stock-item-reason"
              data-dialog-initial-focus
              required
              minLength={8}
              maxLength={500}
              rows={3}
              value={reopenReason}
              onChange={(event) => {
                setReopenReason(event.target.value);
                setReopenError("");
              }}
              placeholder="For example: supplier confirmed the quantity has changed."
              className="mt-2 w-full resize-y rounded-xl border border-cream/10 bg-mall-800 px-3 py-3 text-sm text-cream outline-none placeholder:text-cream/30 focus:border-mall-accent"
            />
            <p className="mt-1.5 text-[10px] text-cream/35">At least 8 characters. This reason is recorded in the request history.</p>
            {reopenError && <p role="alert" className="mt-3 text-xs text-red-300">{reopenError}</p>}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={reopenBusy}
                onClick={() => setReopenTarget(null)}
                className="min-h-11 rounded-xl border border-cream/15 px-4 text-sm text-cream/65 transition hover:text-cream disabled:opacity-40"
              >
                Keep decision
              </button>
              <button
                type="submit"
                disabled={reopenBusy || reopenReason.trim().length < 8}
                className="min-h-11 rounded-xl bg-amber-300 px-4 text-sm font-semibold text-mall-900 transition hover:bg-amber-200 disabled:opacity-50"
              >
                {reopenBusy ? "Reopening…" : "Reopen for recheck"}
              </button>
            </div>
          </form>
        </div>
      )}
      {releaseTarget && (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="presentation">
          <form
            ref={releaseDialogRef}
            onSubmit={submitPhysicalRelease}
            role="dialog"
            aria-modal="true"
            aria-busy={releaseBusy}
            aria-labelledby="physical-return-title"
            aria-describedby="physical-return-description"
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-cream/10 bg-mall-900 p-5 shadow-2xl sm:rounded-2xl sm:p-6"
          >
            <p className="font-mono-tag text-[9px] uppercase tracking-[0.16em] text-mall-orange">Supplier hold release</p>
            <h2 id="physical-return-title" className="mt-1 font-display text-xl text-cream">Confirm the physical return?</h2>
            <p id="physical-return-description" className="mt-2 text-sm leading-relaxed text-cream/60">
              Use this only after the held supplier units have been physically returned or released. This records that the supplier hold is available again and does not change catalog inventory.
            </p>
            <label className="mt-5 flex min-h-11 items-start gap-3 border border-cream/10 px-3 py-3 text-sm text-cream">
              <input
                type="checkbox"
                checked={physicallyReturned}
                data-dialog-initial-focus
                onChange={(event) => {
                  setPhysicallyReturned(event.target.checked);
                  setReleaseError("");
                }}
                className="mt-0.5 h-4 w-4 accent-emerald-300"
              />
              <span>The held supplier units were physically returned/released.</span>
            </label>
            {releaseError && <p role="alert" className="mt-3 text-xs text-red-300">{releaseError}</p>}
            {releaseBusy && <p role="status" aria-live="polite" className="mt-3 text-xs text-emerald-200">Recording supplier hold release…</p>}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={releaseBusy} onClick={() => setReleaseTarget(null)} className="min-h-11 rounded-xl border border-cream/15 px-4 text-sm text-cream/65 transition hover:text-cream disabled:opacity-40">
                Cancel
              </button>
              <button type="submit" disabled={releaseBusy || !physicallyReturned} className="min-h-11 rounded-xl bg-emerald-300 px-4 text-sm font-semibold text-mall-900 transition hover:bg-emerald-200 disabled:opacity-50">
                {releaseBusy ? "Recording…" : "Confirm returned"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function QueueMetric({ label, value, tone }) {
  return (
    <div className="px-3 py-3 first:pl-0">
      <p className={`font-display text-2xl leading-none ${tone}`}>{value}</p>
      <p className="mt-1 text-[11px] text-cream/55">{label}</p>
    </div>
  );
}

function RequestRow({ request, active, onOpen }) {
  const progress = getProgress(request.items);
  const reconciliation = getReconciliation(request, progress);
  const statusConfig = getStatusConfig(request, progress, reconciliation);
  const overdue = isRequestOverdue(request, progress, reconciliation);
  const names = (request.items || []).map((item) => item.name).filter(Boolean).join(", ");
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={active ? "true" : undefined} className={`block w-full px-3 py-3.5 text-left ${active ? "border-l-2 border-mall-accent bg-cream/[0.04]" : "border-l-2 border-transparent hover:bg-cream/[0.03]"}`}>
        <span className="flex items-center justify-between gap-3">
          <span className="font-mono-tag text-[11px] tracking-[0.08em] text-cream/55">#{String(request._id).slice(-6).toUpperCase()}</span>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusConfig.surface} ${statusConfig.tone}`}>{statusConfig.label}</span>
        </span>
        <span className="mt-1.5 block truncate text-[15px] font-semibold text-cream">{request.guestInfo?.name || "Customer"} · {request.items.length} {request.items.length === 1 ? "item" : "items"}</span>
        <span className="mt-0.5 block truncate text-xs text-cream/55">{names}</span>
        <span className={`mt-1.5 block text-xs font-bold ${overdue ? "text-amber-200" : request.status === "quoted" ? "text-emerald-200" : "text-cream/55"}`}>
          {request.status === "quoted" && request.quoteExpiresAt ? `Quote ends ${new Date(request.quoteExpiresAt).toLocaleString("en-KE", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}` : `${overdue ? "Overdue · " : "Sent "}${formatRelative(request.createdAt)}`}
        </span>
      </button>
    </li>
  );
}

function RequestCard({ request, queueIndex, suppliers, savingId, onConfirm, onUnavailable, onReopen, onAction, onRelease, onRefresh }) {
  const progress = getProgress(request.items);
  const reconciliation = getReconciliation(request, progress);
  const statusConfig = getStatusConfig(request, progress, reconciliation);
  const pendingCount = progress.pending;
  const freshnessRecheckCount = getFreshnessRecheckCount(request, progress);
  const nextAction = getNextAction(request, progress, reconciliation);
  const resolvedCount = progress.available + progress.unavailable;
  const railTone = reconciliation
    ? "bg-amber-300"
    : request.status === "customer_action"
      ? "bg-amber-300"
      : request.status === "quoted"
        ? "bg-emerald-300"
        : ["cancelled", "expired"].includes(request.status)
          ? "bg-red-300"
          : ["checking", "partial"].includes(request.status)
            ? "bg-mall-accent"
            : "bg-cream/30";

  return (
    <article className="relative border border-cream/10 bg-mall-800/20">
      <div className={`absolute inset-y-0 left-0 w-1 ${railTone}`} aria-hidden="true" />
      <header className="grid gap-3 border-b border-cream/10 px-4 py-3 pl-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5">
        <div className="grid min-w-0 grid-cols-[38px_minmax(0,1fr)] items-start gap-3">
          <div className="border-r border-cream/10 pr-3">
            <span className="font-mono-tag text-[9px] text-cream/30">NO.</span>
            <p className="mt-0.5 font-display text-xl leading-none text-cream/80">{String(queueIndex).padStart(2, "0")}</p>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono-tag text-[10px] uppercase tracking-[0.12em] text-mall-orange">#{String(request._id).slice(-6).toUpperCase()}</p>
              <span className={`border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${statusConfig.surface} ${statusConfig.tone}`}>{statusConfig.label}</span>
            </div>
            <h2 className="mt-1 truncate font-display text-lg leading-tight text-cream">{request.guestInfo?.name || "Registered customer"}</h2>
            <p className="mt-1 truncate text-[10px] text-cream/38">
              {[request.guestInfo?.phone, request.guestInfo?.email].filter(Boolean).join("  /  ") || "No contact supplied"}
            </p>
          </div>
        </div>
        <div className="pl-[50px] sm:pl-0 sm:text-right">
          <p className="font-mono-tag text-[9px] uppercase tracking-wide text-cream/32">{formatRelative(request.createdAt)}</p>
          {isRequestOverdue(request, progress, reconciliation) && (
            <p className="mt-1 text-[10px] font-semibold text-amber-200">Overdue · verification target passed</p>
          )}
          {!reconciliation && request.quoteExpiresAt && request.status === "quoted" && (
            <p className="mt-1.5 text-[10px] font-semibold text-emerald-200">Expires · {new Date(request.quoteExpiresAt).toLocaleString("en-KE")}</p>
          )}
          {!reconciliation && request.status === "quoted" && getQuoteIssuedAt(request) && (
            <p className="mt-1 text-[9px] text-emerald-200/65">Issued · {new Date(getQuoteIssuedAt(request)).toLocaleString("en-KE")}</p>
          )}
        </div>
      </header>

      <div className="px-4 py-3 pl-5 sm:px-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-cream/8 pb-3" aria-live="polite">
          <div className="flex min-w-0 items-start gap-2.5">
          {reconciliation ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-200" /> :
            request.status === "customer_action" ? <UserRoundCheck size={15} className="mt-0.5 shrink-0 text-amber-200" /> :
              request.status === "quoted" ? <Clock3 size={15} className="mt-0.5 shrink-0 text-emerald-200" /> :
                <PackageCheck size={15} className="mt-0.5 shrink-0 text-mall-accent" />}
          <p className="text-[11px] leading-relaxed text-cream/65">{nextAction}</p>
          </div>
          {reconciliation && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={savingId === request._id}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 border border-amber-300/25 px-3 text-[11px] font-medium text-amber-100 transition hover:border-amber-300/50 disabled:opacity-40"
            >
              <RefreshCw size={12} />
              Refresh status
            </button>
          )}
        </div>
        {["checking", "partial", "customer_action", "quoted"].includes(request.status) && (
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-cream/42">
            {resolvedCount} of {request.items.length} decisions complete
            <span className="px-2 text-cream/20">·</span>
            {pendingCount} need review
            {freshnessRecheckCount > 0 && <><span className="px-2 text-cream/20">·</span>{freshnessRecheckCount} need fresh confirmation</>}
          </p>
        )}

        <div className="border-y border-cream/10">
          <table className="hidden w-full table-fixed border-collapse 2xl:table" aria-label={`Product ledger for stock request ${String(request._id).slice(-6).toUpperCase()}`}>
            <thead>
              <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-cream/32">
                <th className="w-[18%] px-3 py-2.5">Product / qty</th>
                <th className="w-[13%] px-3 py-2.5">Supplier</th>
                <th className="w-[10%] px-3 py-2.5">Supplier cost</th>
                <th className="w-[10%] px-3 py-2.5">Customer price</th>
                <th className="w-[9%] px-3 py-2.5">Transfer</th>
                <th className="w-[11%] px-3 py-2.5">Outcome</th>
                <th className="w-[29%] px-3 py-2.5">Per-item decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream/8">
              {request.items.map((item, itemIndex) => (
                <ItemRow
                  key={item._id}
                  request={request}
                  item={item}
                  itemIndex={itemIndex}
                  suppliers={suppliers}
                  saving={savingId === `${request._id}:${item._id}`}
                  needsReconfirmation={needsReconfirmation(request, item, progress)}
                  finalLine={pendingCount + freshnessRecheckCount === 1
                    && (getAvailability(item) === "pending" || needsReconfirmation(request, item, progress))}
                  onConfirm={(fields) => onConfirm(request._id, item, fields)}
                  onUnavailable={(reason) => onUnavailable(request._id, item, reason)}
                  onReopen={() => onReopen(request._id, item, request.status)}
                />
              ))}
            </tbody>
          </table>

          <div className="divide-y divide-cream/8 2xl:hidden" role="list" aria-label="Stock request product ledger">
            {request.items.map((item, itemIndex) => (
              <ItemRowMobile
                key={item._id}
                request={request}
                item={item}
                itemIndex={itemIndex}
                suppliers={suppliers}
                saving={savingId === `${request._id}:${item._id}`}
                needsReconfirmation={needsReconfirmation(request, item, progress)}
                finalLine={pendingCount + freshnessRecheckCount === 1
                  && (getAvailability(item) === "pending" || needsReconfirmation(request, item, progress))}
                onConfirm={(fields) => onConfirm(request._id, item, fields)}
                onUnavailable={(reason) => onUnavailable(request._id, item, reason)}
                onReopen={() => onReopen(request._id, item, request.status)}
              />
            ))}
          </div>
        </div>

        <RequestActions request={request} saving={savingId === request._id} onAction={onAction} onRelease={onRelease} />
      </div>
    </article>
  );
}

function ItemRow({ request, item, itemIndex, suppliers, saving, finalLine, needsReconfirmation, onConfirm, onUnavailable, onReopen }) {
  const [fields, setFields] = useState({
    supplierId: idOf(item.supplier),
    supplierUnitCost: item.supplierUnitCost ?? "",
    confirmedCustomerPrice: item.confirmedCustomerPrice ?? item.catalogPrice ?? "",
    transferTimeHours: item.transferTimeHours ?? "",
  });
  const [reason, setReason] = useState("");
  const availability = getAvailability(item);
  const supplierName = suppliers.find((supplier) => String(supplier._id) === String(fields.supplierId))?.name;
  const progress = getProgress(request.items);
  const rowAccent = availability === "available"
    ? "border-l-emerald-300"
    : availability === "unavailable"
      ? "border-l-red-300"
      : "border-l-cream/20";
  const finalAvailable = finalLine && progress.unavailable === 0;

  return (
    <tr className={`border-l-2 ${rowAccent} align-top text-[11px]`}>
      <td className="px-3 py-3">
        <p className="font-mono-tag text-[9px] text-cream/28">L{String(itemIndex + 1).padStart(2, "0")}</p>
        <h3 className="mt-1 text-[13px] font-semibold leading-snug text-cream">{item.name}{item.variantName ? ` / ${item.variantName}` : ""}</h3>
        <p className="mt-1 text-[9px] uppercase tracking-[0.12em] text-cream/35">Qty <span className="text-sm text-cream/85">{item.quantity}</span></p>
      </td>

      {availability === "available" && !needsReconfirmation ? (
        <>
          <td className="px-3 py-3 text-cream/65">{supplierName || item.supplier?.name || "Confirmed supplier"}</td>
          <td className="px-3 py-3 text-cream/65">KSh {Number(item.supplierUnitCost || 0).toLocaleString()}</td>
          <td className="px-3 py-3 text-cream/65">KSh {Number(item.confirmedCustomerPrice || 0).toLocaleString()}</td>
          <td className="px-3 py-3 text-cream/65">{item.transferTimeHours ?? "—"} hr</td>
          <td className="px-3 py-3"><StateBadge availability={availability} requestStatus={request.status} /><RecordedTime item={item} /><ReopenDecision request={request} item={item} saving={saving} onReopen={onReopen} /></td>
          <td className="px-3 py-3 text-cream/45">
            Exact quantity held
            {item.confirmedQuantity != null && <span className="mt-1 block text-[10px] text-emerald-200/70">{item.confirmedQuantity} units reserved</span>}
          </td>
        </>
      ) : availability === "unavailable" ? (
        <>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3"><StateBadge availability={availability} requestStatus={request.status} /><RecordedTime item={item} /><ReopenDecision request={request} item={item} saving={saving} onReopen={onReopen} /></td>
          <td className="px-3 py-3 text-red-100/70">{item.unavailableReason || "No reason provided"}</td>
        </>
      ) : ["checking", "partial"].includes(request.status) ? (
        <>
          <td className="px-3 py-3">
            <label className="text-[9px] uppercase tracking-wide text-cream/35">
              Supplier
              <select value={fields.supplierId} onChange={(event) => setFields({ ...fields, supplierId: event.target.value })} className={fieldClass}>
                <option value="">Select</option>
                {suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
              </select>
            </label>
          </td>
          <td className="px-3 py-3">
            <label className="text-[9px] uppercase tracking-wide text-cream/35">
              Cost
              <input aria-label={`Supplier cost for ${item.name}`} type="number" min="0" step="0.01" value={fields.supplierUnitCost} onChange={(event) => setFields({ ...fields, supplierUnitCost: event.target.value })} className={fieldClass} />
            </label>
          </td>
          <td className="px-3 py-3">
            <label className="text-[9px] uppercase tracking-wide text-cream/35">
              Price
              <input aria-label={`Customer price for ${item.name}`} type="number" min="0" step="0.01" value={fields.confirmedCustomerPrice} onChange={(event) => setFields({ ...fields, confirmedCustomerPrice: event.target.value })} className={fieldClass} />
            </label>
          </td>
          <td className="px-3 py-3">
            <label className="text-[9px] uppercase tracking-wide text-cream/35">
              Hours
              <input aria-label={`Transfer hours for ${item.name}`} type="number" min="1" step="1" value={fields.transferTimeHours} onChange={(event) => setFields({ ...fields, transferTimeHours: event.target.value })} className={fieldClass} />
            </label>
          </td>
          <td className="px-3 py-3"><StateBadge availability={availability} requestStatus={request.status} /></td>
          <td className="px-3 py-3">
            {needsReconfirmation && (
              <p className="mb-2 text-[9px] font-semibold uppercase tracking-wide text-amber-200">
                {item.confirmedAt ? "Confirmation is older than 2 hours" : "Recheck required before quote"}
              </p>
            )}
            <button
              type="button"
              aria-busy={saving}
              disabled={saving || !fields.supplierId || fields.supplierUnitCost === "" || fields.confirmedCustomerPrice === "" || fields.transferTimeHours === ""}
              onClick={() => onConfirm(fields)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 border border-emerald-300/25 bg-emerald-300/5 px-2 text-[10px] font-semibold text-emerald-200 transition enabled:hover:border-emerald-300/50 enabled:hover:bg-emerald-300/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PackageCheck size={13} />
              {saving ? "Confirming…" : needsReconfirmation
                ? (finalLine && progress.unavailable === 0 ? "Reconfirm & start 12-hour quote" : "Reconfirm availability")
                : finalAvailable ? "Confirm & start 12-hour quote" : finalLine ? "Set aside exact qty · customer choice" : `Set aside ${item.quantity} · available`}
            </button>
            <div className="mt-2 flex gap-1.5">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Unavailable reason</span>
                <input aria-label={`Unavailable reason for ${item.name}`} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason (optional)" className="min-h-10 w-full border border-cream/10 bg-mall-800 px-2 text-[10px] text-cream outline-none focus:border-red-300/50" />
              </label>
              <button type="button" disabled={saving} onClick={() => onUnavailable(reason)} className="inline-flex min-h-10 shrink-0 items-center gap-1 border border-red-300/20 px-2 text-[10px] font-medium text-red-200 transition enabled:hover:border-red-300/45 disabled:opacity-40" title="Mark unavailable">
                <PackageX size={12} />
                <span className="sr-only">Mark unavailable</span>
              </button>
            </div>
          </td>
        </>
      ) : (
        <>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3 text-cream/35">—</td>
          <td className="px-3 py-3"><StateBadge availability={availability} requestStatus={request.status} /></td>
          <td className="px-3 py-3 text-cream/45">Read-only in this request state</td>
        </>
      )}
    </tr>
  );
}

function ItemRowMobile({ request, item, itemIndex, suppliers, saving, finalLine, needsReconfirmation, onConfirm, onUnavailable, onReopen }) {
  const [fields, setFields] = useState({
    supplierId: idOf(item.supplier),
    supplierUnitCost: item.supplierUnitCost ?? "",
    confirmedCustomerPrice: item.confirmedCustomerPrice ?? item.catalogPrice ?? "",
    transferTimeHours: item.transferTimeHours ?? "",
  });
  const [reason, setReason] = useState("");
  const availability = getAvailability(item);
  const progress = getProgress(request.items);
  const supplierName = suppliers.find((supplier) => String(supplier._id) === String(fields.supplierId))?.name;
  const rowAccent = availability === "available"
    ? "border-l-emerald-300"
    : availability === "unavailable"
      ? "border-l-red-300"
      : "border-l-cream/20";
  const finalAvailable = finalLine && progress.unavailable === 0;

  return (
    <article role="listitem" className={`border-l-2 ${rowAccent} px-3 py-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-tag text-[9px] text-cream/28">L{String(itemIndex + 1).padStart(2, "0")}</p>
          <h3 className="mt-1 text-[13px] font-semibold leading-snug text-cream">{item.name}{item.variantName ? ` / ${item.variantName}` : ""}</h3>
          <p className="mt-1 text-[9px] uppercase tracking-[0.12em] text-cream/35">Qty <span className="text-sm text-cream/85">{item.quantity}</span></p>
        </div>
        <StateBadge availability={availability} requestStatus={request.status} />
      </div>

      {availability === "available" && !needsReconfirmation ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-cream/8 pt-3 text-[11px]">
          <ReadOnlyValue label="Supplier" value={supplierName || item.supplier?.name || "Confirmed supplier"} />
          <ReadOnlyValue label="Supplier cost" value={`KSh ${Number(item.supplierUnitCost || 0).toLocaleString()}`} />
          <ReadOnlyValue label="Customer price" value={`KSh ${Number(item.confirmedCustomerPrice || 0).toLocaleString()}`} />
          <ReadOnlyValue label="Transfer" value={`${item.transferTimeHours ?? "—"} hour${Number(item.transferTimeHours) === 1 ? "" : "s"}`} />
          <div className="col-span-2"><RecordedTime item={item} /></div>
          <div className="col-span-2"><ReopenDecision request={request} item={item} saving={saving} onReopen={onReopen} /></div>
        </dl>
      ) : availability === "unavailable" ? (
        <div className="mt-3 border-t border-cream/8 pt-3 text-[11px]">
          <p className="text-[9px] uppercase tracking-wide text-cream/30">Reason</p>
          <p className="mt-1 text-red-100/70">{item.unavailableReason || "No reason provided"}</p>
          <RecordedTime item={item} />
          <ReopenDecision request={request} item={item} saving={saving} onReopen={onReopen} />
        </div>
      ) : ["checking", "partial"].includes(request.status) ? (
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-cream/8 pt-3">
          {needsReconfirmation && (
            <p className="col-span-2 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
              {item.confirmedAt ? "Confirmation is older than 2 hours" : "Recheck required before quote"}
            </p>
          )}
          <label className="col-span-2 text-[10px] text-cream/45">
            Supplier
            <select value={fields.supplierId} onChange={(event) => setFields({ ...fields, supplierId: event.target.value })} className={fieldClass}>
              <option value="">Select supplier</option>
              {suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
            </select>
          </label>
          <label className="text-[10px] text-cream/45">
            Supplier cost
            <input aria-label={`Supplier cost for ${item.name}`} type="number" min="0" step="0.01" value={fields.supplierUnitCost} onChange={(event) => setFields({ ...fields, supplierUnitCost: event.target.value })} className={fieldClass} />
          </label>
          <label className="text-[10px] text-cream/45">
            Customer price
            <input aria-label={`Customer price for ${item.name}`} type="number" min="0" step="0.01" value={fields.confirmedCustomerPrice} onChange={(event) => setFields({ ...fields, confirmedCustomerPrice: event.target.value })} className={fieldClass} />
          </label>
          <label className="col-span-2 text-[10px] text-cream/45">
            Transfer time (hours)
            <input aria-label={`Transfer hours for ${item.name}`} type="number" min="1" step="1" value={fields.transferTimeHours} onChange={(event) => setFields({ ...fields, transferTimeHours: event.target.value })} className={fieldClass} />
          </label>
          <button
            type="button"
            aria-busy={saving}
            disabled={saving || !fields.supplierId || fields.supplierUnitCost === "" || fields.confirmedCustomerPrice === "" || fields.transferTimeHours === ""}
            onClick={() => onConfirm(fields)}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 border border-emerald-300/25 bg-emerald-300/5 px-3 text-xs font-semibold text-emerald-200 transition enabled:hover:border-emerald-300/50 enabled:hover:bg-emerald-300/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <PackageCheck size={14} />
            {saving ? "Confirming…" : needsReconfirmation
              ? (finalLine && progress.unavailable === 0 ? "Reconfirm & start 12-hour quote" : "Reconfirm availability")
              : finalAvailable ? "Confirm & start 12-hour quote" : finalLine ? "Set aside exact qty · customer choice" : `Set aside ${item.quantity} · available`}
          </button>
          <label className="col-span-2 text-[10px] text-cream/45">
            <span className="sr-only">Unavailable reason</span>
            <input aria-label={`Unavailable reason for ${item.name}`} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Unavailable reason (optional)" className={`${fieldClass} mt-0`} />
          </label>
          <button type="button" disabled={saving} onClick={() => onUnavailable(reason)} className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 border border-red-300/20 px-3 text-xs font-medium text-red-200 transition enabled:hover:border-red-300/45 enabled:hover:bg-red-300/5 disabled:opacity-40">
            <PackageX size={14} />
            Mark unavailable
          </button>
        </div>
      ) : (
        <p className="mt-3 border-t border-cream/8 pt-3 text-[11px] text-cream/45">Read-only in this request state</p>
      )}
    </article>
  );
}

function RecordedTime({ item }) {
  if (!item.confirmedAt) return null;
  return <p className="mt-1 text-[9px] text-cream/35">Decision · {new Date(item.confirmedAt).toLocaleString("en-KE")}</p>;
}

function ReopenDecision({ request, item, saving, onReopen }) {
  const availability = getAvailability(item);
  const canReopen = ["checking", "partial", "customer_action", "quoted"].includes(request.status)
    && availability !== "pending"
    && (request.status !== "quoted" || availability === "available");
  if (!canReopen) return null;
  return (
    <button
      type="button"
      disabled={saving}
      onClick={onReopen}
      className="mt-2 block text-[9px] font-medium text-amber-200/75 underline decoration-amber-200/25 underline-offset-2 transition hover:text-amber-100 disabled:opacity-40"
    >
      Correct decision
    </button>
  );
}

function ReadOnlyValue({ label, value }) {
  return <p><span className="block text-[9px] uppercase tracking-wide text-cream/30">{label}</span><span className="mt-0.5 block text-cream/65">{value}</span></p>;
}

function StateBadge({ availability, requestStatus }) {
  if (availability === "available") {
    if (["expired", "cancelled"].includes(requestStatus)) {
      return <span className="inline-flex h-7 items-center gap-1.5 border-b border-amber-300/35 px-1 text-[9px] font-semibold uppercase tracking-wide text-amber-200"><Clock3 size={11} />Held · return pending</span>;
    }
    if (requestStatus === "released") {
      return <span className="inline-flex h-7 items-center gap-1.5 border-b border-cream/20 px-1 text-[9px] font-semibold uppercase tracking-wide text-cream/60"><CheckCircle2 size={11} />Returned to available</span>;
    }
    return <span className="inline-flex h-7 items-center gap-1.5 border-b border-emerald-300/35 px-1 text-[9px] font-semibold uppercase tracking-wide text-emerald-200"><CheckCircle2 size={11} />Held for quote / set aside</span>;
  }
  if (availability === "unavailable") {
    return <span className="inline-flex h-7 items-center gap-1.5 border-b border-red-300/35 px-1 text-[9px] font-semibold uppercase tracking-wide text-red-200"><PackageX size={11} />Unavailable</span>;
  }
  return <span className="inline-flex h-7 items-center gap-1.5 border-b border-cream/15 px-1 text-[9px] font-semibold uppercase tracking-wide text-cream/50"><CircleDashed size={11} />Pending</span>;
}

function RequestActions({ request, saving, onAction, onRelease }) {
  const reconciliation = getReconciliation(request, getProgress(request.items));
  if (reconciliation) return null;
  if (request.status === "quoted") {
    const canExtend = Number(request.quoteExtensionCount || 0) < 1
      && request.quoteExpiresAt
      && new Date(request.quoteExpiresAt).getTime() > Date.now();
    const canExpire = request.quoteExpiresAt
      && new Date(request.quoteExpiresAt).getTime() <= Date.now();
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-cream/8 pt-3">
        <p className="text-[11px] text-emerald-200">Customer: choose delivery and payment, then complete checkout before the quote expires.</p>
        <div className="flex flex-wrap gap-2">
          {canExtend && <button type="button" disabled={saving} onClick={() => onAction(request._id, "extend")} className="min-h-10 border border-mall-accent/25 px-3 text-xs text-mall-accent disabled:opacity-40">Extend once</button>}
          {canExpire && <button type="button" disabled={saving} onClick={() => onAction(request._id, "expire")} className="min-h-10 border border-amber-300/25 px-3 text-xs text-amber-100 disabled:opacity-40">Expire quote</button>}
        </div>
      </div>
    );
  }
  if (["expired", "cancelled"].includes(request.status)) {
    const heldItems = getProgress(request.items).available;
    if (heldItems === 0) return null;
    return (
      <div className="mt-3 border-t border-cream/8 pt-3">
        <p className="mb-3 text-[11px] leading-relaxed text-cream/55">
          {request.status === "expired"
            ? request.quoteRefreshRequestedAt
              ? `Customer requested a fresh quote on ${new Date(request.quoteRefreshRequestedAt).toLocaleString("en-KE")}. Verify current supplier availability and prices before issuing a new quote.`
              : "The quote expired and supplier units remain held. Recheck stock and price for fresh verification, or confirm only after the physically set-aside units were returned."
            : "This cancelled request may still have held supplier units. Confirm return only after the physically set-aside units were released."}
        </p>
        <div className="flex flex-wrap gap-2">
          {request.status === "expired" && (
            <button type="button" aria-busy={saving} disabled={saving} onClick={() => onAction(request._id, "recheck")} className="min-h-10 border border-mall-accent/30 px-3 text-xs text-mall-accent disabled:opacity-40">
              {saving ? "Starting recheck…" : request.quoteRefreshRequestedAt ? "Start requested recheck" : "Recheck stock & price"}
            </button>
          )}
          <button type="button" disabled={saving} onClick={() => onRelease(request._id)} className="min-h-10 border border-emerald-300/20 px-3 text-xs text-emerald-200 disabled:opacity-40">
            Confirm returned to available stock
          </button>
        </div>
      </div>
    );
  }
  return null;
}

const fieldClass = "mt-1 min-h-11 w-full border border-cream/10 bg-mall-800 px-2.5 text-xs text-cream outline-none focus:border-mall-accent";

function getProgress(items = []) {
  return items.reduce((result, item) => {
    result[getAvailability(item)] += 1;
    return result;
  }, { available: 0, unavailable: 0, pending: 0 });
}

function getAvailability(item) {
  if (item.availabilityStatus === "unavailable") return "unavailable";
  if (item.availabilityStatus === "available"
    || (item.confirmedQuantity != null && Number(item.confirmedQuantity) === Number(item.quantity))) {
    return "available";
  }
  return "pending";
}

function getReconciliation(request, progress) {
  if (["checking", "partial"].includes(request.status) && progress.pending === 0) return true;
  if (request.status === "customer_action" && progress.pending > 0) return true;
  if (request.status === "quoted" && (progress.pending > 0 || progress.unavailable > 0 || !request.quoteExpiresAt)) return true;
  if (request.status === "quoted" && !getQuoteIssuedAt(request)) return true;
  return false;
}

function needsReconfirmation(request, item, progress = getProgress(request.items)) {
  if (!["checking", "partial"].includes(request.status) || getAvailability(item) !== "available") return false;
  return !isStockConfirmationFresh(item)
    || (progress.pending === 0 && progress.unavailable === 0);
}

function getFreshnessRecheckCount(request, progress) {
  return request.items.filter((item) => needsReconfirmation(request, item, progress)).length;
}

function isRequestOverdue(request, progress, reconciliation) {
  const staffWork = ["checking", "partial"].includes(request.status)
    && (progress.pending > 0 || getFreshnessRecheckCount(request, progress) > 0 || reconciliation);
  return staffWork && request.verificationTargetAt
    && new Date(request.verificationTargetAt).getTime() <= Date.now();
}

function getQuoteIssuedAt(request) {
  return [...(request.events || [])].reverse().find((event) => event.type === "quote_issued")?.createdAt || null;
}

function getStatusConfig(request, progress, reconciliation) {
  if (reconciliation) {
    return { label: "Needs reconciliation", tone: "text-amber-200", surface: "bg-amber-300/10 border-amber-300/20" };
  }
  if (["checking", "partial"].includes(request.status)) {
    const resolved = progress.available + progress.unavailable;
    return resolved === 0 ? STATUS_CONFIG.checking : STATUS_CONFIG.partial;
  }
  return STATUS_CONFIG[request.status] || STATUS_CONFIG.checking;
}

function getNextAction(request, progress, reconciliation) {
  if (reconciliation) {
    if (request.status === "quoted") {
      return "The quote status does not match the item outcomes or expiry returned by the backend. Refresh before taking action; no quote timer is being assumed.";
    }
    if (progress.available === request.items.length) {
      return "Every line has a saved outcome, but no quote was issued. Reconfirm each line to verify stock and start the 12-hour quote.";
    }
    if (progress.unavailable === request.items.length) {
      return "Every line is already resolved unavailable. The backend status is stale. Refresh to reconcile before any customer choice is shown.";
    }
    return "Every requested line has an outcome, but the backend status is not reconciled. Refresh to load the correct customer or quote state.";
  }
  if (request.status === "customer_action") {
    return progress.available > 0
      ? "Waiting on the customer: continue with available items or cancel. The 12-hour quote has not started."
      : "Waiting on the customer to cancel; no requested items are available.";
  }
  if (request.status === "quoted") {
    return `Quote active. All availability outcomes are resolved. Expires ${request.quoteExpiresAt ? new Date(request.quoteExpiresAt).toLocaleString("en-KE") : "at an unknown time"}.`;
  }
  if (["checking", "partial"].includes(request.status)) {
    const staleCount = getFreshnessRecheckCount(request, progress);
    if (staleCount > 0) {
      return `${progress.pending} item${progress.pending === 1 ? "" : "s"} need a decision; ${staleCount} saved confirmation${staleCount === 1 ? "" : "s"} need a fresh stock check.`;
    }
    return `${progress.pending} item${progress.pending === 1 ? "" : "s"} still need${progress.pending === 1 ? "s" : ""} a final availability decision.`;
  }
  if (request.status === "expired") {
    return request.quoteRefreshRequestedAt
      ? "Customer requested a fresh quote. Recheck current supplier availability and prices before issuing a new quote."
      : "Quote expired. Confirm release only after physically returning held stock, or recheck current stock and price.";
  }
  if (request.status === "released") return "Held stock has been released.";
  if (request.status === "cancelled") return "Request cancelled.";
  if (request.status === "converted") return "Request converted to an order.";
  return "No staff action is currently required.";
}

function queuePriority(request) {
  const progress = getProgress(request.items);
  if (getReconciliation(request, progress)) return 1;
  if (["checking", "partial"].includes(request.status) && progress.pending > 0) return 0;
  if (["checking", "partial"].includes(request.status) && progress.pending === 0) return 1;
  if (request.status === "customer_action") return 2;
  if (request.status === "quoted") return 3;
  if (["expired", "cancelled"].includes(request.status)) return 4;
  return 5;
}

function idOf(reference) {
  return String(reference?._id || reference || "");
}

function formatRelative(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const elapsed = Date.now() - date.getTime();
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}
