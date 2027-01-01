import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Search } from "lucide-react";
import api from "../../api/client";
import { connectRealtime } from "../../api/realtime";
import AdminLoadError from "../../components/AdminLoadError";
import { FilterPills, PageHeader } from "../../components/admin/AdminUI";
import AdminStockRequests from "./AdminStockRequests";
import AdminPagination from "../../components/AdminPagination";
import { downloadCsv } from "../../utils/downloadCsv";
import { FULFILMENT_LABEL, ago, customerOf, fulfilmentOf, isCash, money, nextStep, problemNote } from "../../utils/orderJourney";

function OrderRow({ order, note }) {
  const customer = customerOf(order);
  const next = nextStep(order);
  const items = (order.items || []).map((item) => item.name).filter(Boolean).join(", ");
  const owes = order.paymentStatus !== "paid" && ["cod", "cash_on_delivery", "cash on delivery"].includes(order.paymentMethod);
  let line = next.label || next.waiting || "";
  if (note) line = note;
  if (order.staffCancelRequest?.status === "pending") line = `Cancel request from ${order.staffCancelRequest.requestedByName || "staff"}: approve or decline`;
  return (
    <li>
      <Link to={`/admin/orders/${order._id}`} className="flex min-h-[72px] items-center gap-3 border-b border-cream/10 px-1 py-3 hover:bg-cream/[0.03]">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-semibold text-cream">{customer.name}</span>
            <span className="shrink-0 rounded-full border border-cream/15 px-2 py-0.5 text-[10px] text-cream/70">{FULFILMENT_LABEL[fulfilmentOf(order)]}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-cream/55">{items || `${order.items?.length || 0} items`}</span>
          <span className={`mt-1 block truncate text-xs font-semibold ${order.staffCancelRequest?.status === "pending" ? "text-amber-200" : next.label || note ? "text-mall-accent" : "text-cream/55"}`}>{line || `#${String(order._id).slice(-6).toUpperCase()}`} · {ago(order.updatedAt || order.createdAt)}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-display text-sm text-cream">{money(order.totalAmount)}</span>
          {owes && <span className="block text-[11px] text-amber-200">Cash to receive</span>}
        </span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-cream/30" />
      </Link>
    </li>
  );
}

const TABS = [{ value: "requests", label: "Requests" }, { value: "today", label: "Today" }, { value: "ready", label: "Ready" }, { value: "all", label: "All" }];
const STAGES = [
  { value: "", label: "All" }, { value: "confirmed", label: "Preparing" }, { value: "shipped", label: "Shipped" },
  { value: "ready_for_collection", label: "Ready" }, { value: "collected", label: "Collected" }, { value: "delivered", label: "Delivered" },
  { value: "loading", label: "Loading zone" }, { value: "pending", label: "Awaiting stock" }, { value: "unavailable", label: "Unavailable" },
  { value: "cancelled", label: "Cancelled" }, { value: "expired", label: "Expired" },
];

const list = (status, limit = 50) => api.get("/orders", { params: { status, limit } }).then((res) => res.data.orders || []);
const unique = (orders) => { const seen = new Set(); return orders.filter((o) => (seen.has(o._id) ? false : seen.add(o._id))); };
const isOverdue = (order) => order.status === "ready_for_collection" && order.pickup?.collectBy && new Date(order.pickup.collectBy) < new Date();
const collectNote = (order) => {
  const code = order.pickup?.collectionCode ? `Code ${order.pickup.collectionCode}` : "";
  const by = order.pickup?.collectBy ? `${isOverdue(order) ? "Overdue since" : "Collect by"} ${new Date(order.pickup.collectBy).toLocaleDateString("en-KE", { day: "numeric", month: "short" })}` : "";
  return [code, by].filter(Boolean).join(" · ");
};

function Section({ title, count, children }) {
  return (
    <section aria-label={title} className="mb-6 min-w-0">
      <h2 className="mb-1 font-mono-tag text-[11px] uppercase tracking-[0.14em] text-cream/55">{title}{count ? ` · ${count}` : ""}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, to }) {
  return (
    <Link to={to} className="min-w-0 flex-1 border-r border-cream/10 px-3 py-3 last:border-r-0 hover:bg-cream/[0.03] first:pl-0">
      <span className="block font-display text-2xl leading-none text-cream">{value}</span>
      <span className="mt-1.5 block text-[11px] text-cream/55">{label}</span>
    </Link>
  );
}

export default function AdminOrdersHome() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "today";
  const setTab = (value) => setParams(value === "today" ? {} : { tab: value }, { replace: true });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [stage, setStage] = useState("");
  const [search, setSearch] = useState(params.get("search") || "");
  const [page, setPage] = useState(1);
  const [all, setAll] = useState({ orders: [], pages: 1 });

  const loadOverview = useCallback(() => {
    const safe = (promise, fallback) => promise.catch(() => fallback);
    return Promise.all([
      list("cancel_requests"), list("problems"), list("confirmed", 30), list("shipped", 30), list("ready_for_collection", 30),
      safe(api.get("/orders/review", { params: { limit: 20 } }).then((res) => res.data.orders || []), []),
      safe(api.get("/payments/unmatched").then((res) => (Array.isArray(res.data) ? res.data.length : 0)), 0),
    ]).then(([cancels, problems, prepare, shipped, ready, review, unmatched]) => {
      setData({ cancels, problems, prepare, shipped, ready, review, unmatched });
      setError("");
    }).catch(() => setError("Orders could not be loaded.")).finally(() => setLoading(false));
  }, []);

  const loadAll = useCallback(() => {
    setLoading(true);
    return api.get("/orders", { params: { status: stage || undefined, search: search.trim() || undefined, page, limit: 20 } })
      .then((res) => { setAll({ orders: res.data.orders || [], pages: res.data.pages || 1 }); setError(""); })
      .catch(() => setError("Orders could not be loaded."))
      .finally(() => setLoading(false));
  }, [stage, search, page]);

  const [requestCount, setRequestCount] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);
  useEffect(() => { api.get("/admin-counts").then((res) => setRequestCount(res.data.inbox || 0)).catch(() => {}); }, [tab]);
  const load = tab === "all" ? loadAll : loadOverview;
  useEffect(() => { if (tab === "requests") { setLoading(false); return; } setLoading(true); setError(""); load(); }, [tab, load]);
  useEffect(() => {
    const socket = connectRealtime();
    const refresh = () => { if (!document.hidden && tab !== "requests") load(); };
    ["new-order", "order-status-updated", "order-details-updated", "order-cancellation-updated"].forEach((name) => socket.on(name, refresh));
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); socket.disconnect(); };
  }, [load, tab]);

  const d = data || { cancels: [], problems: [], prepare: [], shipped: [], ready: [], review: [], unmatched: 0 };
  const cashOwed = unique([...d.prepare, ...d.shipped, ...d.ready]).filter((o) => isCash(o) && o.paymentStatus !== "paid").reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
  const overdue = d.ready.filter(isOverdue);
  const cancelIds = new Set([...d.cancels, ...d.problems].map((o) => o._id));
  const review = d.review.filter((o) => !cancelIds.has(o._id));
  const needsCount = new Set([...d.cancels, ...d.problems, ...review, ...overdue].map((o) => o._id)).size + (d.unmatched ? 1 : 0);
  const readyList = [...d.ready, ...d.shipped].sort((a, b) => {
    const ax = a.pickup?.collectBy ? new Date(a.pickup.collectBy).getTime() : Infinity;
    const bx = b.pickup?.collectBy ? new Date(b.pickup.collectBy).getTime() : Infinity;
    return ax - bx;
  });
  const meta = tab === "requests" ? (requestCount ? `${requestCount} to check` : "No requests waiting") : tab === "today" ? (loading && !data ? "Loading…" : needsCount ? `${needsCount} need${needsCount === 1 ? "s" : ""} you` : "All caught up") : tab === "ready" ? `${readyList.length} waiting` : "Every order";

  return (
    <div>
      {!(tab === "requests" && requestOpen) && <>
      <PageHeader eyebrow="Orders" title={TABS.find((t) => t.value === tab).label} meta={meta} />
      <FilterPills label="Orders view" items={TABS.map((t) => (t.value === "requests" ? { ...t, count: requestCount } : t))} value={tab} onChange={setTab} />
      </>}
      <div className="mt-4">
        {tab === "requests" ? <AdminStockRequests embedded onDetailChange={setRequestOpen} /> : error ? <AdminLoadError message={error} onRetry={load} /> : loading && !(tab === "all" ? all.orders.length : data) ? (
          <p className="py-14 text-center text-sm text-cream/45">Loading orders…</p>
        ) : tab === "today" ? (
          <>
            <div className="mb-6 flex border-y border-cream/10">
              <Stat label="To prepare" value={d.prepare.length} to="/admin/orders" />
              <Stat label="Ready to collect" value={d.ready.length} to="/admin/orders?tab=ready" />
              <Stat label="Cash to receive" value={money(cashOwed)} to="/admin/orders?tab=ready" />
            </div>
            <div className="lg:grid lg:grid-cols-2 lg:gap-x-10">
              <div className="min-w-0">
                {needsCount > 0 && (
                  <Section title="Needs you" count={needsCount}>
                    <ul>
                      {d.cancels.map((o) => <OrderRow key={`c${o._id}`} order={o} />)}
                      {d.problems.filter((o) => !d.cancels.some((c) => c._id === o._id)).map((o) => <OrderRow key={`p${o._id}`} order={o} note={problemNote(o)} />)}
                      {review.map((o) => <OrderRow key={`r${o._id}`} order={o} note={o.adminReviewFlags?.[0] || "Check this order"} />)}
                      {overdue.map((o) => <OrderRow key={`o${o._id}`} order={o} note={collectNote(o)} />)}
                      {d.unmatched > 0 && (
                        <li><Link to="/admin/orders/payments" className="flex min-h-[56px] items-center gap-3 border-b border-cream/10 px-1 py-3 text-sm font-semibold text-amber-200 hover:bg-cream/[0.03]"><span className="flex-1">{d.unmatched} payment{d.unmatched === 1 ? "" : "s"} not matched to an order</span><ChevronRight size={16} aria-hidden="true" className="text-cream/30" /></Link></li>
                      )}
                    </ul>
                  </Section>
                )}
                {needsCount === 0 && d.prepare.length === 0 && <p className="border-b border-cream/10 py-6 text-sm text-cream/55">Nothing to do right now. New orders appear here by themselves.</p>}
              </div>
              <div className="min-w-0">
                {d.prepare.length > 0 && <Section title="To prepare" count={d.prepare.length}><ul>{d.prepare.map((o) => <OrderRow key={o._id} order={o} />)}</ul></Section>}
              </div>
            </div>
          </>
        ) : tab === "ready" ? (
          readyList.length ? <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">{readyList.map((o) => <OrderRow key={o._id} order={o} note={o.status === "ready_for_collection" ? collectNote(o) : ""} />)}</ul>
            : <p className="border-b border-cream/10 py-6 text-sm text-cream/55">Nothing is waiting for a customer.</p>
        ) : (
          <>
            <form onSubmit={(e) => { e.preventDefault(); setPage(1); }} className="relative mb-3">
              <label className="sr-only" htmlFor="orders-search">Search orders by customer</label>
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cream/35" />
              <input id="orders-search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search a customer name, email or phone" className="h-11 w-full rounded-xl border border-cream/10 bg-mall-900/70 px-10 text-sm text-cream outline-none placeholder:text-cream/30 focus:border-mall-accent" />
            </form>
            <FilterPills label="Order stage" items={STAGES} value={stage} onChange={(v) => { setStage(v); setPage(1); }} />
            <div className="mt-3">
              {all.orders.length ? <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">{all.orders.map((o) => <OrderRow key={o._id} order={o} />)}</ul> : <p className="border-b border-cream/10 py-6 text-sm text-cream/55">No orders match.</p>}
              <AdminPagination page={page} pages={all.pages} onChange={setPage} />
            </div>
            <div className="mt-6"><button type="button" onClick={() => downloadCsv(api, "/orders/export", "orders-export.csv")} className="h-10 rounded-xl border border-cream/15 px-4 text-sm font-semibold text-cream/80 hover:text-cream">Export all orders (CSV)</button></div>
          </>
        )}
      </div>
    </div>
  );
}
