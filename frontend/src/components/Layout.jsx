import { Link, useLocation } from "react-router-dom";
import { Heart, Home, Package, ShoppingBag, User } from "lucide-react";
import Header from "./Header";
import Footer from "./Footer";
import { useCart } from "../context/CartContext";
import { useSettings } from "../context/SettingsContext";
import "./customer-app.css";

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

function activeSection(pathname, hash) {
  if (pathname === "/cart" || pathname === "/checkout" || pathname === "/stock-check") return "cart";
  if (pathname === "/dashboard" && hash === "#wishlist") return "saved";
  if (pathname === "/dashboard" && hash === "#settings") return "profile";
  if (pathname === "/dashboard" && hash === "#billing") return "profile";
  if (pathname === "/dashboard" || pathname.startsWith("/track-order/") || pathname.startsWith("/stock-request/")) return "orders";
  return "shop";
}

function CustomerBottomNavigation({ hidden }) {
  const { totalItems } = useCart();
  const { pathname, hash } = useLocation();
  if (hidden) return null;

  const active = activeSection(pathname, hash);
  const links = [
    { id: "shop", label: "Shop", to: "/", icon: Home },
    { id: "orders", label: "Orders", to: "/dashboard#orders", icon: Package },
    { id: "cart", label: totalItems ? `Cart · ${totalItems}` : "Cart", to: "/cart", icon: ShoppingBag },
    { id: "saved", label: "Saved", to: "/dashboard#wishlist", icon: Heart },
    { id: "profile", label: "Profile", to: "/dashboard#settings", icon: User },
  ];

  return (
    <nav aria-label="Customer navigation" className="customer-bottom-nav fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-cream/10 bg-mall-900/95 px-2 pt-2 backdrop-blur-md lg:hidden">
      {links.map(({ id, label, to, icon: Icon }) => (
        <Link
          key={id}
          to={to}
          aria-current={active === id ? "page" : undefined}
          aria-label={label}
          className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent ${active === id ? "text-mall-accent" : "text-cream/55 hover:text-cream"}`}
        >
          <span className={`flex h-8 w-9 items-center justify-center rounded-full transition ${id === "cart" && active === "cart" ? "bg-mall-accent text-mall-900" : ""}`}>
            <Icon size={19} strokeWidth={active === id ? 2.3 : 1.8} aria-hidden="true" />
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export default function Layout({ children }) {
  const { error: settingsError, refreshSettings } = useSettings();
  const location = useLocation();
  const focused = isFocusedPage(location.pathname);
  return (
    <div className={`customer-app min-h-screen flex flex-col bg-mall-900 ${focused ? "customer-app-focused" : ""}`}>
      <Header />
      {settingsError && <div role="alert" className="border-b border-amber-300/20 bg-amber-300/10 px-4 py-2 text-center text-xs text-amber-100">{settingsError} <button type="button" onClick={() => refreshSettings().catch(() => {})} className="ml-2 underline">Retry</button></div>}
      <main className={`flex-1 ${focused ? "" : "customer-main"}`}>{children}</main>
      {!focused && <div className="hidden lg:block"><Footer /></div>}
      <CustomerBottomNavigation hidden={focused} />
    </div>
  );
}
