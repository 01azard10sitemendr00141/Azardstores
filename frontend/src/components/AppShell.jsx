import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "./NotificationBell";

// The customer app frame from the design boards: ONE top bar (mark, search,
// bell) with the five tabs inside it on phones, and the same five tabs as a
// left column on iPad and laptop. Inner pages swap the top bar for a back bar.

const TAB_ICONS = {
  shop: "M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 13h6",
  mall: "M4 21V8l8-5 8 5v13M9 21v-6h6v6",
  cart: "M3 4h2l2.5 11h11l2-8H6.5M9 20h.01M17 20h.01",
  orders: "M7 3h10l2 3v15H5V6zM9 11h6M9 15h6",
  account: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
};

function startsWithAny(path, prefixes) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

// Which tab a page belongs to.
export function activeTab(path) {
  if (startsWithAny(path, ["/cart", "/checkout", "/stock-check", "/stock-request", "/payment"])) return "cart";
  if (startsWithAny(path, ["/dashboard", "/order-success", "/track-order"])) return "orders";
  if (startsWithAny(path, ["/account", "/wishlist"])) return "account";
  if (startsWithAny(path, ["/directory", "/floor", "/shop", "/categories", "/subcategory", "/brand"])) return "mall";
  return "shop";
}

// Pages that open "inside" something: a back bar replaces the top bar.
const DETAIL_TITLES = [
  ["/product", ""],
  ["/floor", "Floor"],
  ["/shop", "Shop"],
  ["/categories", "Category"],
  ["/subcategory", "Category"],
  ["/brand", "Brand"],
  ["/search", "Search"],
  ["/checkout", "Checkout"],
  ["/stock-check", "Stock check"],
  ["/stock-request", "Your request"],
  ["/order-success", "Order placed"],
  ["/payment", "Payment"],
  ["/track-order", "Track your order"],
  ["/verify-email", "Verify email"],
  ["/how-it-works", "How it works"],
  ["/faq", "FAQs"],
  ["/contact", "Contact us"],
  ["/returns", "Returns and exchanges"],
  ["/delivery", "Delivery info"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/cookies", "Cookies"],
];

export function detailTitle(path) {
  const hit = DETAIL_TITLES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return hit ? hit[1] : null;
}

// The footer stays only on Shop, Mall, floor and shop pages.
export function showsFooter(path) {
  return path === "/" || startsWithAny(path, ["/directory", "/floor", "/shop"]);
}

// Sign-in pages are full-screen with no app frame.
export function isAuthPath(path) {
  return ["/login", "/signup", "/forgot-password", "/reset-password"].includes(path);
}

function TabIcon({ name, badge }) {
  return (
    <span className="relative flex">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICONS[name]} /></svg>
      {badge ? (
        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-mall-accent text-mall-900 text-[10px] font-bold flex items-center justify-center">{badge}</span>
      ) : null}
    </span>
  );
}

function useTabs() {
  const { totalItems } = useCart();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  return [
    { key: "shop", label: "Shop", to: "/" },
    { key: "mall", label: "Mall", to: "/directory" },
    { key: "cart", label: "Cart", to: "/cart", badge: totalItems > 0 ? String(totalItems) : "" },
    { key: "orders", label: "Orders", to: "/dashboard" },
    { key: "account", label: isAdmin ? "Admin" : "Account", to: isAdmin ? "/admin" : "/account" },
  ];
}

function SearchPill({ className = "" }) {
  return (
    <Link
      to="/search"
      aria-label="Search the mall"
      className={`h-11 px-4 rounded-full border border-cream/10 bg-mall-800 text-cream/60 text-sm items-center gap-2.5 hover:text-cream/80 transition ${className}`}
    >
      <Search size={18} aria-hidden="true" className="shrink-0" />
      <span className="truncate">Search the mall</span>
    </Link>
  );
}

function UserSlot() {
  const { user } = useAuth();
  // Logged-in customers get the bell. Logged-out visitors get nothing here:
  // the Account tab is how they reach Log in and Create account.
  if (user && user.role !== "admin") return <NotificationBell />;
  return null;
}

// Left column for iPad and laptop. Icons only on iPad, icons + wordmark on laptop.
function Rail({ tabs, current }) {
  return (
    <aside className="hidden md:flex sticky top-0 h-screen shrink-0 w-[88px] lg:w-[212px] flex-col gap-2 border-r border-cream/10 bg-mall-900 px-2.5 py-4">
      <Link to="/" aria-label="Azard Stores home" className="mb-3 self-center lg:self-start lg:px-2.5">
        <span className="lg:hidden w-10 h-10 rounded-xl bg-mall-accent text-mall-900 font-display font-bold text-[22px] flex items-center justify-center">A</span>
        <span className="hidden lg:block font-display text-[22px] font-bold tracking-tight text-cream">Azard<span className="text-mall-accent">Stores</span></span>
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {tabs.map((t) => {
          const on = t.key === current;
          return (
            <NavLink
              key={t.key}
              to={t.to}
              end
              aria-current={on ? "page" : undefined}
              className={`relative rounded-xl flex items-center justify-center lg:justify-start lg:gap-3 lg:px-3.5 flex-col lg:flex-row gap-1 py-2 lg:py-0 min-h-[58px] lg:min-h-[46px] text-[11px] lg:text-sm font-semibold transition ${on ? "bg-mall-800 text-cream" : "text-cream/60 hover:text-cream"}`}
            >
              <TabIcon name={t.key} badge={t.badge} />
              <span>{t.label}</span>
              {on ? <span aria-hidden="true" className="absolute -left-2.5 top-2.5 bottom-2.5 w-[3px] rounded-sm bg-mall-accent" /> : null}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}

// Phone tabs: one row of big icons under the logo row. Cart is the raised
// orange button in the middle; the active tab turns orange.
function PhoneTabs({ tabs, current }) {
  return (
    <nav aria-label="Main" className="md:hidden grid grid-cols-5 items-end px-2 pb-2">
      {tabs.map((t) => {
        const on = t.key === current;
        if (t.key === "cart") {
          return (
            <NavLink key={t.key} to={t.to} end aria-current={on ? "page" : undefined} aria-label={t.badge ? `Cart, ${t.badge} items` : "Cart"} className="flex flex-col items-center gap-1 -mt-1">
              <span className="relative w-14 h-14 rounded-full bg-mall-accent text-mall-900 flex items-center justify-center shadow-lg shadow-mall-accent/30">
                <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICONS.cart} /></svg>
                {t.badge ? <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-cream text-mall-900 text-[11px] font-bold flex items-center justify-center">{t.badge}</span> : null}
              </span>
              <span className={`text-xs font-semibold ${on ? "text-mall-accent" : "text-cream/60"}`}>Cart</span>
            </NavLink>
          );
        }
        return (
          <NavLink key={t.key} to={t.to} end aria-current={on ? "page" : undefined} className={`flex flex-col items-center justify-end gap-1 pt-3 min-h-[60px] text-xs font-semibold transition ${on ? "text-mall-accent" : "text-cream/60"}`}>
            <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICONS[t.key]} /></svg>
            <span>{t.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

function SearchButton({ className = "" }) {
  return (
    <Link to="/search" aria-label="Search the mall" className={`${className} shrink-0 w-11 h-11 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition`}>
      <Search size={20} aria-hidden="true" />
    </Link>
  );
}

function TopBar({ tabs, current }) {
  return (
    <header className="sticky top-0 z-40 bg-mall-900 border-b border-cream/10">
      <div className="max-w-6xl mx-auto px-4 md:px-6 pt-3 pb-1 md:py-2.5 flex items-center gap-2.5">
        <Link to="/" aria-label="Azard Stores home" className="md:hidden shrink-0">
          <img src="/pics/azard-stores-logo.webp" alt="Azard Stores" width="256" height="171" className="h-12 w-auto object-contain" />
        </Link>
        <div className="flex-1" />
        <SearchPill className="hidden md:flex w-full max-w-md" />
        <SearchButton className="md:hidden" />
        <UserSlot />
      </div>
      <PhoneTabs tabs={tabs} current={current} />
    </header>
  );
}

function BackBar({ title }) {
  const navigate = useNavigate();
  function goBack() {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate("/");
  }
  return (
    <header className="sticky top-0 z-40 bg-mall-900 border-b border-cream/10">
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-2.5 flex items-center gap-3">
        <button type="button" onClick={goBack} aria-label="Back" className="shrink-0 w-10 h-10 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        {title ? <p className="font-display text-[19px] font-semibold leading-tight truncate">{title}</p> : null}
        <div className="flex-1" />
        <UserSlot />
      </div>
    </header>
  );
}

export default function AppShell({ children, footer }) {
  const { pathname } = useLocation();
  const tabs = useTabs();
  const current = activeTab(pathname);
  const title = detailTitle(pathname);
  const isDetail = title !== null;

  return (
    <div className="min-h-screen bg-mall-900 text-cream md:flex">
      <Rail tabs={tabs} current={current} />
      <div className="flex-1 min-w-0 flex flex-col">
        {isDetail ? <BackBar title={title} /> : <TopBar tabs={tabs} current={current} />}
        {children}
        {showsFooter(pathname) ? footer : null}
      </div>
    </div>
  );
}
