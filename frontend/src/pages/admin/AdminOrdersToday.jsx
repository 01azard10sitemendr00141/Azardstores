import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Search } from "lucide-react";
import api from "../../api/client";
import { connectRealtime } from "../../api/realtime";
import AdminLoadError from "../../components/AdminLoadError";
import { PageHeader } from "../../components/admin/AdminUI";
import { FULFILMENT_LABEL, ago, customerOf, fulfilmentOf, money, nextStep } from "../../utils/orderJourney";

const GROUPS = [
  { key: "needs", title: "Needs you", statuses: ["cancel_requests"], empty: "" },
  { key: "prepare", title: "To prepare", statuses: ["confirmed"], empty: "Nothing to prepare." },
  { key: "waiting", title: "Out and waiting", statuses: ["shipped", "ready_for_collection"], empty: "Nothing waiting for a customer." },
  { key: "done", title: "Finished recently", statuses: ["collected", "delivered"], empty: "", limit: 5 },
];

function OrderRow({ order }) {
  const customer = customerOf(order);
  const next = nextStep(order);
  const items = (order.items || []).map((item) => item.name).filter(Boolean).join(", ");
  const owes = order.paymentStatus !== "paid" && ["cod", "cash_on_delivery", "cash on delivery"].includes(order.paymentMethod);
  let line = next.label || next.waiting || "";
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
          <span className={`mt-1 block truncate text-xs font-semibold ${order.staffCancelRequest?.status === "pending" ? "text-amber-200" : next.label ? "text-mall-accent" : "text-cream/55"}`}>{line || `#${String(order._id).slice(-6).toUpperCase()}`} · {ago(order.updatedAt || order.createdAt)}</span>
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

export default function AdminOrdersToday() {
  const navigate = useNavigate();
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(() => {
    const all = GROUPS.flatMap((group) => group.statuses);
    return Promise.all(all.map((status) => api.get("/orders", { params: { status, limit: status === "collected" || status === "delivered" ? 5 : 30 } }).then((res) => [status, res.data.orders || []])))
      .then((pairs) => { setData(Object.fromEntries(pairs)); setError(""); })
      .catch(() => setError("Orders could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const socket = connectRealtime();
    const refresh = () => { if (!document.hidden) load(); };
    ["new-order", "order-status-updated", "order-details-updated", "order-cancellation-updated"].forEach((name) => socket.on(name, refresh));
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); socket.disconnect(); };
  }, [load]);

  function submitSearch(event) {
    event.preventDefault();
    navigate(`/admin/orders/all${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`);
  }

  const grouped = GROUPS.map((group) => {
    const merged = group.statuses.flatMap((status) => data[status] || []);
    const seen = new Set();
    const orders = merged.filter((order) => (seen.has(order._id) ? false : seen.add(order._id))).sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)).slice(0, group.limit || 50);
    return { ...group, orders };
  });
  const todo = grouped.filter((group) => group.key !== "done").reduce((sum, group) => sum + group.orders.length, 0);

  return (
    <div>
      <PageHeader eyebrow="Orders" title="Today" meta={loading ? "Loading…" : todo ? `${todo} order${todo === 1 ? "" : "s"} need${todo === 1 ? "s" : ""} something` : "All caught up"} actions={<Link to="/admin/orders/all" className="inline-flex h-10 items-center rounded-xl border border-cream/15 px-4 text-sm font-semibold text-cream/80 hover:text-cream">All orders</Link>} />
      <form onSubmit={submitSearch} className="relative mb-4">
        <label className="sr-only" htmlFor="orders-search">Search orders by customer name</label>
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cream/35" />
        <input id="orders-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search a customer or order" className="h-11 w-full rounded-xl border border-cream/10 bg-mall-900/70 px-10 text-sm text-cream outline-none placeholder:text-cream/30 focus:border-mall-accent" />
      </form>
      {error ? <AdminLoadError message={error} onRetry={load} /> : loading ? (
        <p className="py-14 text-center text-sm text-cream/45">Loading orders…</p>
      ) : (
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-10">
          {grouped.map((group) => (group.orders.length === 0 && !group.empty ? null : (
            <section key={group.key} aria-label={group.title} className="mb-6 min-w-0">
              <h2 className="mb-1 font-mono-tag text-[11px] uppercase tracking-[0.14em] text-cream/55">{group.title}{group.orders.length ? ` · ${group.orders.length}` : ""}</h2>
              {group.orders.length ? <ul>{group.orders.map((order) => <OrderRow key={order._id} order={order} />)}</ul> : <p className="border-b border-cream/10 py-5 text-sm text-cream/45">{group.empty}</p>}
            </section>
          )))}
        </div>
      )}
    </div>
  );
}
