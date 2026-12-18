import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import api from "../api/client";

const POLL_MS = 60_000;

function timeAgo(value) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// The customer's bell: updates newest first, unread marked with a count, each
// one opens the customer's orders. Checks quietly once a minute while the page
// is visible.
export default function NotificationBell() {
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/my-notifications");
      setItems(res.data.items);
      setUnreadCount(res.data.unreadCount);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) { if (event.key === "Escape") setOpen(false); }
    function onClick(event) { if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false); }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      await load();
      if (unreadCount > 0) {
        // Keep the unread dots visible while the list is open, clear the count.
        api.post("/my-notifications/seen").then(() => setUnreadCount(0)).catch(() => {});
      }
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="true"
        aria-label={unreadCount > 0 ? `Updates, ${unreadCount} unread` : "Updates"}
        className="relative flex h-9 w-9 items-center justify-center rounded-full bg-mall-800 text-cream transition hover:bg-mall-700">
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mall-accent px-1 text-[10px] font-bold text-mall-900">{unreadCount > 9 ? "9+" : unreadCount}</span>
        )}
      </button>
      {open && (
        <div role="region" aria-label="Updates" className="absolute right-0 z-50 mt-2 max-h-[70vh] w-[min(92vw,22rem)] overflow-y-auto rounded-2xl border border-cream/10 bg-mall-900 p-2">
          {failed && <p className="p-3 text-xs text-cream/60">Couldn't load updates. Try again shortly.</p>}
          {!failed && items.length === 0 && <p className="p-4 text-center text-sm text-cream/60">No updates yet. We'll tell you here when something changes on your orders.</p>}
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <Link to={item.targetId ? `/dashboard?o=${item.targetId}#orders` : "/dashboard#orders"} onClick={() => setOpen(false)} className="flex gap-3 rounded-xl p-3 hover:bg-mall-800">
                  <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.unread ? "bg-mall-accent" : "bg-transparent"}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-cream">{item.title}{item.unread && <span className="sr-only"> (new)</span>}</span>
                    <span className="block text-xs text-cream/70">{item.message}</span>
                    <span className="mt-0.5 block text-[11px] text-cream/45">{timeAgo(item.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
