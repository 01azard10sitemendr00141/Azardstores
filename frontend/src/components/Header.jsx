import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, Heart, LayoutDashboard, LogOut, Search, Settings, ShoppingBag, User, X } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";

function isFocusedPage(pathname) {
  return pathname === "/checkout"
    || pathname === "/stock-check"
    || pathname === "/order-success"
    || pathname === "/payment/callback"
    || pathname === "/login"
    || pathname === "/signup"
    || pathname === "/forgot-password"
    || pathname === "/reset-password"
    || pathname.startsWith("/stock-request/")
    || /^\/track-order\/[^/]+/.test(pathname);
}

function isBrowsePage(pathname) {
  return pathname === "/"
    || pathname.startsWith("/floor/")
    || pathname.startsWith("/shop/")
    || pathname.startsWith("/product/")
    || pathname === "/search"
    || pathname.startsWith("/categories/")
    || pathname.startsWith("/subcategory/")
    || pathname.startsWith("/brand/");
}

function BrandMark() {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <img src="/pics/azard-stores-logo.webp" alt="" width="256" height="171" decoding="async" className="h-7 w-8 object-contain sm:h-8 sm:w-9" />
      <span className="text-[14px] font-black italic tracking-tight sm:text-base">AZARD <span className="text-mall-accent">STORES</span></span>
    </span>
  );
}

export default function Header() {
  const { totalItems } = useCart();
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const panelRef = useRef(null);
  const focused = isFocusedPage(location.pathname);
  const backTarget = location.pathname === "/checkout" || location.pathname === "/stock-check"
    ? "/cart"
    : ["/login", "/signup", "/forgot-password", "/reset-password"].includes(location.pathname)
      ? "/"
      : isAdmin ? "/admin" : user ? "/dashboard#orders" : "/track-order";
  const backLabel = location.pathname === "/checkout" || location.pathname === "/stock-check"
    ? "Back to cart"
    : location.pathname.startsWith("/stock-request/") || location.pathname.startsWith("/track-order/") || ["/order-success", "/payment/callback"].includes(location.pathname)
      ? "Back to orders"
      : "Back to shop";

  useEffect(() => setProfileOpen(false), [location.pathname]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (panelRef.current && !panelRef.current.contains(event.target)) setProfileOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleLogout() {
    logout();
    setProfileOpen(false);
    navigate("/");
  }

  return (
    <header ref={panelRef} className="customer-header sticky top-0 z-50 border-b border-cream/10 bg-mall-900 text-cream">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:h-[68px] lg:px-8">
        {focused ? (
          <>
            <button type="button" onClick={() => navigate(location.key === "default" ? backTarget : -1)} aria-label="Go back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mall-800 text-cream transition hover:bg-mall-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent">
              <span aria-hidden="true" className="text-xl leading-none">‹</span>
            </button>
            <Link to={backTarget} className="min-w-0 text-xs font-medium text-cream/70 transition hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent">
              {backLabel}
            </Link>
            <Link to="/" className="ml-auto flex shrink-0 items-center" aria-label="Azard Stores home">
              <BrandMark />
            </Link>
          </>
        ) : (
          <>
            <Link to="/" className="flex shrink-0 items-center" aria-label="Azard Stores home">
              <BrandMark />
            </Link>

            <Link
              to="/search"
              className="hidden min-w-0 max-w-md flex-1 items-center gap-2 rounded-xl border border-cream/10 bg-mall-800 px-3.5 py-2 text-sm text-cream/55 transition hover:border-cream/20 hover:text-cream/80 md:flex"
            >
              <Search size={16} className="shrink-0" aria-hidden="true" />
              <span>Explore the mall</span>
              <span className="ml-auto font-mono-tag text-[9px] text-cream/35">SEARCH</span>
            </Link>

            <nav aria-label="Main navigation" className="ml-auto hidden items-center gap-1 lg:flex">
              <Link to="/" aria-current={isBrowsePage(location.pathname) ? "page" : undefined} className={`rounded-lg px-3 py-2 text-sm transition hover:bg-cream/5 hover:text-cream ${isBrowsePage(location.pathname) ? "text-cream" : "text-cream/60"}`}>Shop</Link>
              <Link to="/directory" aria-current={location.pathname === "/directory" ? "page" : undefined} className={`rounded-lg px-3 py-2 text-sm transition hover:bg-cream/5 hover:text-cream ${location.pathname === "/directory" ? "text-cream" : "text-cream/60"}`}>Directory</Link>
              {!isAdmin && <Link to="/dashboard#orders" aria-current={location.pathname === "/dashboard" && location.hash !== "#wishlist" && location.hash !== "#settings" && location.hash !== "#billing" ? "page" : undefined} className={`rounded-lg px-3 py-2 text-sm transition hover:bg-cream/5 hover:text-cream ${location.pathname === "/dashboard" && (!location.hash || location.hash === "#orders") ? "text-cream" : "text-cream/60"}`}>Orders</Link>}
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:ml-0 lg:gap-2">
              <Link to="/search" aria-label="Search products" className="flex h-10 w-10 items-center justify-center rounded-full text-cream/75 transition hover:bg-mall-800 hover:text-cream md:hidden">
                <Search size={18} />
              </Link>
              {!isAdmin && <Link
                to={user ? "/dashboard#orders" : "/track-order"}
                aria-label="Notifications and order updates"
                className="flex h-10 w-10 items-center justify-center rounded-full text-cream/75 transition hover:bg-mall-800 hover:text-cream"
              >
                <Bell size={18} />
              </Link>}
              {!isAdmin && <Link
                to="/cart"
                aria-label={`Cart, ${totalItems} item${totalItems === 1 ? "" : "s"}`}
                className="relative flex h-10 w-10 items-center justify-center rounded-full text-cream/75 transition hover:bg-mall-800 hover:text-cream"
              >
                <ShoppingBag size={18} />
                {totalItems > 0 && <span className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mall-accent px-1 text-[10px] font-bold text-mall-900">{totalItems}</span>}
              </Link>}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((value) => !value)}
                  aria-expanded={profileOpen}
                  aria-controls="account-menu-panel"
                  aria-label={isAdmin ? "Admin account menu" : "Account menu"}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent ${profileOpen ? "bg-mall-accent text-mall-900" : "text-cream/75 hover:bg-mall-800 hover:text-cream"}`}
                >
                  <User size={18} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {!focused && <div
        id="account-menu-panel"
        className={`overflow-hidden border-t border-mall-700/0 transition-[max-height] duration-300 ease-in-out ${profileOpen ? "max-h-80 border-mall-700/60" : "max-h-0"}`}
      >
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          {user ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-display text-xl">{isAdmin ? "Admin workspace" : `Hi, ${user.name?.split(" ")[0] || "there"}`}</p>
                <p className="text-sm text-cream/55">{user.email}</p>
              </div>
              <nav aria-label="Account navigation" className="flex flex-col gap-1 sm:flex-row sm:gap-2">
                {isAdmin ? (
                  <Link to="/admin" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm transition hover:bg-mall-800"><LayoutDashboard size={16} /> Admin Dashboard</Link>
                ) : <>
                  <Link to="/dashboard#orders" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm transition hover:bg-mall-800"><ShoppingBag size={16} /> My Orders</Link>
                  <Link to="/dashboard#wishlist" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm transition hover:bg-mall-800"><Heart size={16} /> Saved items</Link>
                  <Link to="/dashboard#settings" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm transition hover:bg-mall-800"><Settings size={16} /> Account settings</Link>
                </>}
                <button type="button" onClick={handleLogout} className="flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-cream/75 transition hover:bg-mall-800 hover:text-cream"><LogOut size={16} /> Log out</button>
                <button type="button" onClick={() => setProfileOpen(false)} aria-label="Close account menu" className="hidden h-9 w-9 items-center justify-center rounded-full text-cream/50 hover:bg-mall-800 hover:text-cream sm:flex"><X size={16} /></button>
              </nav>
            </div>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-cream/70">Sign in to keep track of your orders and saved items.</p>
              <div className="flex gap-2">
                <Link to="/login" onClick={() => setProfileOpen(false)} className="inline-flex min-h-10 items-center rounded-lg border border-cream/20 px-4 text-sm transition hover:border-cream/40">Log in</Link>
                <Link to="/signup" onClick={() => setProfileOpen(false)} className="inline-flex min-h-10 items-center rounded-lg bg-mall-accent px-4 text-sm font-medium text-mall-900 transition hover:bg-mall-accentDark">Create account</Link>
              </div>
            </div>
          )}
        </div>
      </div>}
    </header>
  );
}
