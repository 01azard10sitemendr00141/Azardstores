import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Layers, Store, Package, ShoppingBag, LogOut, Tag, Award, Users, Settings, BarChart3, Sparkles, Home, Menu, X, Truck, ClipboardList, ArrowRightLeft, Warehouse, PanelLeftClose, PanelLeftOpen, Inbox as InboxIcon, MoreHorizontal,
} from "lucide-react";
import api from "../api/client";
import { connectRealtime } from "../api/realtime";
import { useAuth } from "../context/AuthContext";

const NAV_GROUPS = [
  { label: "Workspace", links: [
    { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
    { perm: "analytics", to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  ] },
  { label: "Storefront", links: [
    { perm: "store", to: "/admin/homepage", label: "Homepage Studio", icon: Home },
    { perm: "store", to: "/admin/floors", label: "Floors", icon: Layers },
    { perm: "store", to: "/admin/shops", label: "Shops", icon: Store },
    { perm: "store", to: "/admin/categories", label: "Categories", icon: Tag },
    { perm: "store", to: "/admin/brands", label: "Brands", icon: Award },
    { perm: "store", to: "/admin/badges", label: "Badges", icon: Sparkles },
  ] },
  { label: "Operations", links: [
    { perm: "stock", to: "/admin/products", label: "Products", icon: Package },
    { perm: "stock", to: "/admin/stock-operations", label: "Stock Operations", icon: ArrowRightLeft },
    { perm: "orders", to: "/admin/orders", label: "Orders", icon: ShoppingBag },
    { perm: "stock", to: "/admin/purchase-orders", label: "Purchase Orders", icon: ClipboardList },
    { perm: "orders", to: "/admin/stock-requests", label: "Inbox", icon: Warehouse },
    { perm: "stock", to: "/admin/suppliers", label: "Suppliers", icon: Store },
    { perm: "orders", to: "/admin/delivery", label: "Delivery", icon: Truck },
    { perm: "customers", to: "/admin/customers", label: "Customers", icon: Users },
  ] },
  { label: "Configuration", links: [
    { perm: "settings", to: "/admin/settings", label: "Settings", icon: Settings },
    { perm: "staff", to: "/admin/staff", label: "Staff", icon: Users },
  ] },
];

const LEVEL_NAMES = { owner: "Owner", manager: "Manager", orders: "Orders staff", stock: "Stock staff" };
const TAB_LINKS = [
  { perm: "orders", to: "/admin/stock-requests", label: "Inbox", icon: InboxIcon },
  { perm: "orders", to: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { perm: "stock", to: "/admin/products", label: "Products", icon: Package },
];

function CountBadge({ value, className = "" }) {
  if (!value) return null;
  return <span aria-label={`${value} waiting`} className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mall-accent px-1 text-[10px] font-bold leading-none text-mall-900 ${className}`}>{value > 99 ? "99+" : value}</span>;
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  // Each staff level only sees the areas it may use (the server enforces this too).
  const permissions = user?.permissions || [];
  const visibleGroups = NAV_GROUPS
    .map((group) => ({ ...group, links: group.links.filter((link) => !link.perm || permissions.includes(link.perm)) }))
    .filter((group) => group.links.length > 0);
  const tabLinks = TAB_LINKS.filter((link) => permissions.includes(link.perm));
  const levelName = LEVEL_NAMES[user?.staffLevel] || "Staff";
  const navigate = useNavigate();
  const location = useLocation();
  const refreshRef = useRef(() => {});
  const [counts, setCounts] = useState({ inbox: 0, orders: 0 });
  const countFor = (to) => (to === "/admin/stock-requests" ? counts.inbox : to === "/admin/orders" ? counts.orders : 0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopNavOpen, setDesktopNavOpen] = useState(true);
  const mobileMenuButtonRef = useRef(null);
  const firstMobileLinkRef = useRef(null);
  const isHomepageArea = ["/admin/homepage", "/admin/home-sections", "/admin/hero", "/admin/home-content"]
    .some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));

  useEffect(() => {
    if (!permissions.includes("orders")) return undefined;
    let alive = true;
    const refresh = () => { if (!document.hidden) api.get("/admin-counts").then((res) => { if (alive) setCounts({ inbox: res.data.inbox || 0, orders: res.data.orders || 0 }); }).catch(() => {}); };
    refreshRef.current = refresh;
    refresh();
    const socket = connectRealtime();
    ["new-order", "order-status-updated", "order-details-updated", "order-cancellation-updated", "order-return-updated", "order-delivery-issue-updated", "order-resolution-updated"].forEach((name) => socket.on(name, refresh));
    const timer = setInterval(refresh, 60000);
    return () => { alive = false; clearInterval(timer); socket.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissions.includes("orders")]);
  useEffect(() => { refreshRef.current(); }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    firstMobileLinkRef.current?.focus();
    function handleMenuKeyDown(event) {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleMenuKeyDown);
    return () => window.removeEventListener("keydown", handleMenuKeyDown);
  }, [mobileNavOpen]);

  function handleLogout() {
    logout();
    navigate("/");
  }

  function closeMobileNavigation() {
    setMobileNavOpen(false);
    mobileMenuButtonRef.current?.focus();
  }

  return (
    <div className="min-h-screen bg-mall-900 flex">

      {/* ── Sidebar ───────────────────────────────────────────────── */}
      <aside id="desktop-admin-sidebar" className={`${desktopNavOpen ? "hidden md:flex" : "hidden"} sticky top-0 h-screen w-[72px] shrink-0 flex-col border-r border-cream/10 bg-mall-900 px-2 py-5 lg:w-56 lg:px-3`}>
        {/* Brand */}
        <button
          type="button"
          aria-expanded={desktopNavOpen}
          aria-controls="desktop-admin-sidebar"
          aria-label="Toggle admin sidebar"
          onClick={() => setDesktopNavOpen((open) => !open)}
          className="mb-6 flex h-12 w-full items-center justify-center border-b border-cream/8 px-0 pb-4 text-left lg:justify-between lg:px-3 transition hover:bg-mall-800/35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mall-accent"
        >
          <span aria-hidden="true" className="font-display text-lg text-cream lg:hidden">A</span>
          <span className="hidden min-w-0 lg:block">
            <span className="mb-1 block font-mono-tag text-[9px] uppercase tracking-[0.22em] text-mall-orange">Admin Panel</span>
            <span className="block font-display text-[16px] leading-none text-cream">Azard Stores</span>
          </span>
          <PanelLeftClose size={17} aria-hidden="true" className="hidden shrink-0 text-cream/45 lg:block" />
        </button>

        {/* Nav */}
        <nav aria-label="Admin navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-0.5 pb-4 pr-1">
          {visibleGroups.map((group) => (
            <section key={group.label} aria-labelledby={`desktop-nav-${group.label}`}>
              <p id={`desktop-nav-${group.label}`} className="mb-2 hidden px-3 font-mono-tag text-[9px] uppercase tracking-[0.18em] text-cream/45 lg:block">{group.label}</p>
              <div className="space-y-1">
                {group.links.map((link) => {
                  const Icon = link.icon;
                  return (
                    <NavLink
                      key={link.to}
                      to={link.to}
                      end={link.end}
                      title={link.label}
                      aria-label={link.to === "/admin/homepage" && isHomepageArea ? "Homepage Studio, current section" : link.label}
                      aria-current={link.to === "/admin/homepage" && isHomepageArea ? "page" : undefined}
                      className={({ isActive }) => {
                        const current = isActive || (link.to === "/admin/homepage" && isHomepageArea);
                        return `group relative flex min-h-10 items-center justify-center gap-3 rounded-xl border px-2.5 py-2 lg:justify-start text-[13px] font-medium transition-colors duration-150 ${
                          current
                            ? "border-mall-accent/35 bg-mall-accent/12 text-cream shadow-[inset_3px_0_0_#1683FF]"
                            : "border-transparent text-cream/60 hover:border-cream/8 hover:bg-mall-800/80 hover:text-cream focus-visible:bg-mall-800"
                        }`;
                      }}
                    >
                      <Icon
                        size={16}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        className={`shrink-0 transition-transform duration-150 group-hover:translate-x-px ${
                          (link.to === "/admin/homepage" && isHomepageArea) ? "text-mall-accent" : ""
                        }`}
                      />
                      <span className="hidden min-w-0 flex-1 truncate lg:inline">{link.label}</span>
                      <CountBadge value={countFor(link.to)} className="lg:static absolute right-1 top-1 lg:ml-auto" />
                    </NavLink>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>

        {/* User + logout */}
        <div className="mt-auto border-t border-cream/10 pt-3">
          <div className="rounded-xl border border-cream/8 bg-mall-800/70 px-1.5 py-2 lg:px-3 lg:py-3">
            <p className="mb-1 hidden truncate text-xs font-semibold text-cream/85 lg:block">{user?.name}</p>
            <p className="mb-1 hidden truncate text-[10px] text-cream/40 lg:block">{user?.email}</p>
            <p className="mb-3 hidden font-mono-tag text-[9px] uppercase tracking-[0.12em] text-mall-accent lg:block">{levelName}</p>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-red-300/15 bg-red-400/5 px-1 text-xs font-medium text-red-300 transition hover:border-red-300/25 hover:bg-red-400/10 hover:text-red-200 lg:px-3"
            >
              <LogOut size={13} aria-hidden="true" /> <span className="hidden lg:inline">Log out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* ── Mobile top nav ────────────────────────────────────────── */}
      <div className="fixed inset-x-0 top-0 z-50 border-b border-cream/10 bg-mall-900 px-4 py-3 md:hidden">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <p className="font-mono-tag text-[8px] uppercase tracking-[0.2em] text-mall-orange">Admin</p>
            <p className="font-display text-sm leading-tight text-cream">Azard Stores</p>
          </div>
          <span className="rounded-md bg-mall-800 px-2.5 py-1 font-mono-tag text-[10px] uppercase tracking-[0.12em] text-cream/70">{levelName}</span>
        </div>
        {mobileNavOpen && (
          <div id="mobile-admin-navigation" className="mt-3 max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain border-t border-cream/10 pt-3">
            <nav aria-label="Admin navigation" className="space-y-3">
              {visibleGroups.map((group) => (
                <section key={group.label} aria-labelledby={`mobile-nav-${group.label}`}>
                  <p id={`mobile-nav-${group.label}`} className="mb-1.5 px-1 font-mono-tag text-[9px] uppercase tracking-[0.16em] text-cream/45">{group.label}</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.links.map((link) => {
                      const Icon = link.icon;
                      return (
                        <NavLink
                          key={link.to}
                          ref={link.to === "/admin" ? firstMobileLinkRef : undefined}
                          to={link.to}
                          end={link.end}
                          aria-label={link.to === "/admin/homepage" && isHomepageArea ? "Homepage Studio, current section" : undefined}
                          aria-current={link.to === "/admin/homepage" && isHomepageArea ? "page" : undefined}
                          onClick={closeMobileNavigation}
                          className={({ isActive }) => {
                            const current = isActive || (link.to === "/admin/homepage" && isHomepageArea);
                            return `flex min-h-10 items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                              current
                                ? "border-mall-accent/50 bg-mall-accent text-mall-900"
                                : "border-transparent text-cream/65 hover:border-cream/8 hover:bg-mall-800 hover:text-cream"
                            }`;
                          }}
                        >
                          <Icon size={14} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                          <span className="min-w-0 flex-1 truncate">{link.label}</span>
                          <CountBadge value={countFor(link.to)} />
                        </NavLink>
                      );
                    })}
                  </div>
                </section>
              ))}
            </nav>
            <div className="mt-4 border-t border-cream/10 px-1 pt-3 pb-1">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-cream/85">{user?.name}</p>
                  <p className="mt-0.5 truncate text-[10px] text-cream/40">{user?.email}</p>
                </div>
                <button type="button" onClick={handleLogout} className="flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-red-300/15 px-3 text-xs text-red-300 transition hover:border-red-300/25 hover:bg-red-400/10 hover:text-red-200">
                  <LogOut size={13} aria-hidden="true" /> Log out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Phone bottom bar ─────────────────────────────────────── */}
      <nav aria-label="Admin main" className="fixed inset-x-0 bottom-0 z-50 flex border-t border-cream/10 bg-mall-900 pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabLinks.map((link) => {
          const Icon = link.icon;
          return (
            <NavLink key={link.to} to={link.to} onClick={() => setMobileNavOpen(false)} className={({ isActive }) => `relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${isActive && !mobileNavOpen ? "text-cream" : "text-cream/55"}`}>
              {({ isActive }) => (
                <>
                  <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
                  <span>{link.label}</span>
                  <CountBadge value={countFor(link.to)} className="absolute right-[calc(50%-24px)] top-1.5" />
                  {isActive && !mobileNavOpen && <span aria-hidden="true" className="absolute inset-x-4 top-0 h-[3px] rounded-b bg-mall-accent" />}
                </>
              )}
            </NavLink>
          );
        })}
        <button ref={mobileMenuButtonRef} type="button" aria-expanded={mobileNavOpen} aria-controls="mobile-admin-navigation" onClick={() => setMobileNavOpen((open) => !open)} className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${mobileNavOpen ? "text-cream" : "text-cream/55"}`}>
          <MoreHorizontal size={20} strokeWidth={1.9} aria-hidden="true" />
          <span>More</span>
          {mobileNavOpen && <span aria-hidden="true" className="absolute inset-x-4 top-0 h-[3px] rounded-b bg-mall-accent" />}
        </button>
      </nav>

      {/* ── Main content ──────────────────────────────────────────── */}
      <main className="min-h-screen min-w-0 flex-1 overflow-auto pt-16 pb-20 md:pt-0 md:pb-0">
        <div className={`sticky top-0 z-30 border-b border-cream/10 bg-mall-900/95 backdrop-blur ${desktopNavOpen ? "hidden" : "hidden md:block"}`}>
          <div className="mx-auto flex max-w-6xl justify-start 2xl:max-w-7xl px-4 py-2 sm:px-6">
            <button
              type="button"
              aria-expanded={false}
              aria-controls="desktop-admin-sidebar"
              aria-label="Show admin sidebar"
              onClick={() => setDesktopNavOpen((open) => !open)}
              className="flex min-h-10 items-center gap-3 border border-cream/10 px-3 text-left transition hover:border-cream/20 hover:bg-mall-800/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mall-accent"
            >
              <span>
                <span className="mb-1 block font-mono-tag text-[9px] uppercase tracking-[0.22em] text-mall-orange">Admin Panel</span>
                <span className="block font-display text-[16px] leading-none text-cream">Azard Stores</span>
              </span>
              <PanelLeftOpen size={17} aria-hidden="true" className="shrink-0 text-cream/45" />
            </button>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-2 sm:px-6 sm:pt-8 2xl:max-w-7xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
