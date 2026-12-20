import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, ShoppingBag } from "lucide-react";
import { useCurrentCrumbs } from "../context/BreadcrumbContext";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import NotificationBell from "./NotificationBell";
import SearchBox from "./SearchBox";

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
export function activeTab(path, hash = "") {
  if (startsWithAny(path, ["/cart", "/checkout", "/stock-check", "/stock-request", "/payment"])) return "cart";
  // The account pages (billing, saved items, settings) live on /dashboard too.
  if (path === "/dashboard" && ["#billing", "#wishlist", "#settings"].includes(hash)) return "account";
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
  ["/finish-account", "Your account"],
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
        <img src="/pics/azard-stores-logo.webp" alt="Azard Stores" width="256" height="171" className="lg:hidden h-12 w-auto object-contain" />
        <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" className="hidden lg:block h-14 w-auto object-contain" />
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
              className={`relative rounded-xl flex items-center justify-center lg:justify-start lg:gap-3 lg:px-3.5 flex-col lg:flex-row gap-1 py-2 lg:py-0 min-h-[58px] lg:min-h-[46px] text-[11px] lg:text-sm font-semibold transition ${on ? "text-mall-accent" : "text-cream/60 hover:text-cream"}`}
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

// Phone tabs: a floating rounded bar under the top row. The active tab fills
// orange; Cart carries its item count.
function PhoneTabs({ tabs, current }) {
  return (
    <nav aria-label="Main" className="md:hidden flex items-stretch px-1">
      {tabs.map((t) => {
        const on = t.key === current;
        return (
          <NavLink
            key={t.key}
            to={t.to}
            end
            aria-current={on ? "page" : undefined}
            aria-label={t.badge ? `${t.label}, ${t.badge} items` : t.label}
            className={`relative flex-1 min-w-0 h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${on ? "text-mall-accent" : "text-cream/60"}`}
          >
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TAB_ICONS[t.key]} /></svg>
            <span className="truncate">{t.label}</span>
            {t.badge ? <span className="absolute top-1.5 right-[22%] min-w-[17px] h-[17px] px-1 rounded-full bg-mall-accent text-mall-900 text-[10px] font-bold flex items-center justify-center">{t.badge}</span> : null}
            <span aria-hidden="true" className={`absolute left-[22%] right-[22%] bottom-0 h-[3px] rounded-sm ${on ? "bg-mall-accent" : "bg-transparent"}`} />
          </NavLink>
        );
      })}
    </nav>
  );
}

function TopBar({ tabs, current }) {
  return (
    <header className="sticky top-0 z-40 bg-mall-900 border-b border-cream/10">
      <div className="max-w-6xl mx-auto px-3 md:px-6 pt-2 md:py-2.5 flex items-center gap-2">
        <Link to="/" aria-label="Azard Stores home" className="md:hidden shrink-0 flex items-center">
          <img src="/pics/azard-stores-logo.webp" alt="Azard Stores" width="256" height="171" fetchPriority="high" className="h-11 w-auto object-contain" />
        </Link>
        <SearchBox className="flex-1 min-w-0 md:max-w-xl" />
        <div className="md:ml-auto shrink-0"><UserSlot /></div>
      </div>
      <PhoneTabs tabs={tabs} current={current} />
    </header>
  );
}

// Steps of a purchase or a check: just the title and the bell, nothing to wander off to.
const FLOW_PREFIXES = ["/checkout", "/payment", "/order-success", "/stock-check", "/finish-account", "/stock-request", "/verify-email", "/track-order"];

function CartLink() {
  const { totalItems: cartCount } = useCart();
  return (
    <Link to="/cart" aria-label={cartCount ? `Cart, ${cartCount} items` : "Cart"} className="relative shrink-0 w-10 h-10 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition">
      <ShoppingBag size={19} aria-hidden="true" />
      {cartCount > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-mall-accent text-mall-900 text-[10px] font-bold flex items-center justify-center">{cartCount > 99 ? "99+" : cartCount}</span>
      ) : null}
    </Link>
  );
}

// Mall > Floor 2 > Oraimo. Each step goes up one level; the arrow goes back to
// where you just were. Scrolls sideways on narrow screens, ending on the current page.
function CrumbTrail({ crumbs }) {
  const ref = useRef(null);
  const key = crumbs.map((c) => c.label).join("|");
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [key]);
  if (!crumbs.length) return null;
  return (
    <nav aria-label="Breadcrumb" ref={ref} className="max-w-6xl mx-auto px-4 md:px-6 pb-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ol className="flex items-center gap-1.5 text-[13px] whitespace-nowrap w-max">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${i}`} className="flex items-center gap-1.5">
              {i > 0 ? <ChevronRight size={13} aria-hidden="true" className="text-cream/30" /> : null}
              {last || !crumb.to ? (
                <span aria-current={last ? "page" : undefined} className={`${last ? "text-mall-accent font-medium" : "text-cream/60"} max-w-[14rem] truncate`}>{crumb.label}</span>
              ) : (
                <Link to={crumb.to} className="text-cream/60 hover:text-cream max-w-[10rem] truncate">{crumb.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function BackBar({ title, flow, backTo = "/" }) {
  const navigate = useNavigate();
  const crumbs = useCurrentCrumbs();
  function goBack() {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate(backTo);
  }
  return (
    <header className="sticky top-0 z-40 bg-mall-900 border-b border-cream/10">
      <div className="max-w-6xl mx-auto px-3 md:px-6 py-2 flex items-center gap-2">
        <button type="button" onClick={goBack} aria-label="Back" className="shrink-0 w-10 h-10 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        {flow && title ? <p className="font-display text-[19px] font-semibold leading-tight truncate ml-1">{title}</p> : null}
        <div className="flex-1" />
        {flow ? null : <SearchBox compact />}
        {flow ? null : <CartLink />}
        <UserSlot />
      </div>
      {flow ? null : crumbs.length ? <CrumbTrail crumbs={crumbs} /> : title ? <p className="max-w-6xl mx-auto px-4 md:px-6 pb-2.5 text-[13px] text-mall-accent font-medium">{title}</p> : null}
    </header>
  );
}

// True on phones. On iPad and laptop an open order sits beside the list instead of replacing the top bar.
function useIsPhone() {
  const query = "(min-width: 768px)";
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && !window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setPhone(!media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return phone;
}

export default function AppShell({ children, footer }) {
  const { pathname, search, hash } = useLocation();
  const tabs = useTabs();
  const isPhone = useIsPhone();
  const current = activeTab(pathname, hash);
  // On a phone, an open order is its own page: the top bar gives way to a back arrow.
  const orderOpen = isPhone && pathname === "/dashboard" && new URLSearchParams(search).has("o") && (hash === "" || hash === "#orders");
  const title = orderOpen ? "Your order" : detailTitle(pathname);
  const isDetail = title !== null;

  return (
    <div className="min-h-screen bg-mall-900 text-cream md:flex">
      <Rail tabs={tabs} current={current} />
      <div className="flex-1 min-w-0 flex flex-col">
        {isDetail ? <BackBar title={title} flow={orderOpen || startsWithAny(pathname, FLOW_PREFIXES)} backTo={orderOpen ? "/dashboard" : "/"} /> : <TopBar tabs={tabs} current={current} />}
        {children}
        {showsFooter(pathname) ? footer : null}
      </div>
    </div>
  );
}
