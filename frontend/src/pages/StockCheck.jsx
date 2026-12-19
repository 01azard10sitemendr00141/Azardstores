import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Clock3, Mail, Phone, ShieldCheck, User } from "lucide-react";
import api, { setSessionToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";

export default function StockCheck() {
  const { items, clearCart } = useCart();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [accountExists, setAccountExists] = useState(false);
  const [submissionComplete, setSubmissionComplete] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [submittedStockRequest, setSubmittedStockRequest] = useState(null);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setPhone(user.phone || "");
      setEmail(user.email || "");
    }
  }, [user?.id]);

  if (!items.length && !submissionComplete) return <Navigate to="/cart" replace />;

  async function openDashboard() {
    setError("");
    try {
      if (createdAccount) await refreshUser();
      navigate(`/dashboard?o=${submittedStockRequest?._id || orderId}#orders`, {
        replace: true,
        state: submittedStockRequest ? { submittedStockRequest } : undefined,
      });
    } catch {
      setError("Your order was created, but your dashboard session could not be refreshed. Try again shortly; the order is saved.");
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setAccountExists(false);
    setSubmitting(true);
    try {
      const response = await api.post("/stock-requests", {
        items: items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId || undefined,
          quantity: item.quantity,
        })),
        guestInfo: user ? undefined : { name: name.trim(), phone: phone.trim(), email: email.trim() },
      });
      const createdStockRequest = {
        _id: String(response.data._id),
        status: response.data.status,
        createdAt: response.data.createdAt,
        items: (response.data.items || []).map((item) => ({
          _id: String(item._id),
          name: item.name,
          variantName: item.variantName || "",
          quantity: item.quantity,
          confirmedQuantity: item.confirmedQuantity,
          confirmedCustomerPrice: item.confirmedCustomerPrice,
        })),
      };
      setSubmittedStockRequest(createdStockRequest);
      clearCart();
      setSubmissionComplete(true);
      setCreatedAccount(Boolean(response.data.accountCreated));
      setOrderId(String(response.data.orderId || ""));
      if (response.data.accountCreated) {
        if (response.data.token) setSessionToken(response.data.token);
        try {
          await refreshUser();
        } catch {
          setError("Your order was created, but your dashboard session could not be refreshed. Try again shortly; the order is saved.");
          return;
        }
      }
      if (response.data.accountCreated) {
        navigate(`/finish-account?o=${createdStockRequest._id}`, { replace: true });
        return;
      }
      navigate(`/dashboard?o=${createdStockRequest._id}#orders`, { replace: true, state: { submittedStockRequest: createdStockRequest } });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The stock check could not be submitted.");
      setAccountExists(requestError.response?.data?.code === "ACCOUNT_EXISTS");
    } finally {
      setSubmitting(false);
    }
  }

  const field = "mt-1.5 flex h-12 items-center gap-2.5 rounded-xl bg-mall-800 px-3.5 ring-1 ring-cream/10 focus-within:ring-mall-accent";
  const input = "h-full min-w-0 flex-1 bg-transparent text-[15px] text-cream outline-none placeholder:text-cream/40";

  if (submissionComplete) {
    return (
      <main className="min-h-[70vh] bg-mall-900 px-5 py-10">
        <section className="mx-auto max-w-md text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-mall-accent/15 text-mall-accent"><ShieldCheck size={26} aria-hidden="true" /></span>
          <h1 className="mt-4 font-display text-3xl text-cream">Request sent</h1>
          <p className="mt-2 text-sm leading-relaxed text-cream/70">
            {orderId ? `Order #${orderId.slice(-6).toUpperCase()} is saved.` : "Your order is saved."}{" "}We are checking availability and prices. No payment is due yet.
          </p>
          {error ? <p role="alert" className="mt-4 text-xs text-amber-200">{error}</p> : null}
          <button type="button" onClick={openDashboard} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-mall-accent text-sm font-semibold text-mall-900">
            View my order <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>
      </main>
    );
  }

  const itemCount = items.reduce((count, item) => count + item.quantity, 0);
  const canSubmit = !submitting && (user ? Boolean(phone.trim()) : Boolean(name.trim() && phone.trim() && email.trim()));

  return (
    <main className="min-h-screen bg-mall-900 pb-28 md:pb-12">
      <div className="mx-auto max-w-5xl px-5 pt-5 md:grid md:grid-cols-[minmax(0,1fr)_20rem] md:gap-14 md:px-6 md:pt-10">
        <form onSubmit={submit} id="stock-check-form" className="min-w-0">
          <h1 className="font-display text-3xl text-cream">Check availability</h1>
          <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-cream/70">
            <Clock3 size={16} className="mt-0.5 shrink-0 text-mall-accent" aria-hidden="true" />
            We confirm each item is in stock and the price, usually within 2 business hours. You pay only after that.
          </p>

          <h2 className="mt-7 font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Your details</h2>
          {user ? (
            <div className="mt-2 divide-y divide-cream/10 border-y border-cream/10 text-[15px]">
              <p className="flex items-center gap-3 py-3 text-cream"><User size={16} className="text-cream/50" aria-hidden="true" />{user.name}</p>
              <p className="flex items-center gap-3 py-3 text-cream"><Mail size={16} className="text-cream/50" aria-hidden="true" />{user.email}</p>
              <p className="flex items-center gap-3 py-3 text-cream"><Phone size={16} className="text-cream/50" aria-hidden="true" />{phone || "No phone number yet"}</p>
              {!user.phone ? <p className="py-3 text-xs text-amber-200">Add a phone number in <Link to="/dashboard#settings" className="underline">account settings</Link> before sending.</p> : null}
            </div>
          ) : (
            <div className="mt-1 space-y-3">
              <label className="block"><span className="text-xs text-cream/60">Full name</span><span className={field}><User size={16} className="text-cream/50" aria-hidden="true" /><input required maxLength={100} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className={input} /></span></label>
              <label className="block"><span className="text-xs text-cream/60">Phone number</span><span className={field}><Phone size={16} className="text-cream/50" aria-hidden="true" /><input required maxLength={18} inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={phone} onChange={(event) => setPhone(event.target.value)} className={input} /></span></label>
              <label className="block"><span className="text-xs text-cream/60">Email for your confirmed quote</span><span className={field}><Mail size={16} className="text-cream/50" aria-hidden="true" /><input required type="email" maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={input} /></span></label>
            </div>
          )}

          {error ? <p role="alert" className="mt-4 text-sm text-red-300">{error}</p> : null}
          {accountExists ? <Link to="/login" state={{ from: { pathname: "/stock-check" }, identifier: email.trim() || phone.trim() }} className="mt-3 block text-sm text-mall-accent underline">Continue with this email or phone to finish your account</Link> : null}

          <button type="submit" disabled={!canSubmit} className="mt-6 hidden h-12 w-full items-center justify-center gap-2 rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50 md:flex">
            {submitting ? "Sending…" : "Send for availability check"} <ArrowRight size={15} aria-hidden="true" />
          </button>
          <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-cream/50"><ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />No payment is taken, and stock is not held until we confirm it.</p>
        </form>

        <aside aria-label="Your items" className="mt-8 md:mt-0 md:self-start md:border-l md:border-cream/10 md:pl-8 md:pt-12">
          <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">{itemCount} {itemCount === 1 ? "item" : "items"}</h2>
          <ul className="mt-2 divide-y divide-cream/10 border-y border-cream/10">
            {items.map((item) => (
              <li key={`${item.productId}::${item.variantId || ""}`} className="flex items-center gap-3 py-3">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-mall-800">{item.image ? <img src={item.image} alt="" className="h-full w-full object-cover" /> : null}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm text-cream">{item.name}</span><span className="block text-xs text-cream/50">{item.variantName ? `${item.variantName} · ` : ""}Qty {item.quantity}</span></span>
              </li>
            ))}
          </ul>
          <Link to="/cart" className="mt-3 inline-block text-sm text-mall-accent hover:text-cream">Change items</Link>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream/10 bg-mall-900/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
        <button type="submit" form="stock-check-form" disabled={!canSubmit} className="mx-auto flex h-12 w-full max-w-xl items-center justify-center gap-2 rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">
          {submitting ? "Sending…" : "Send for availability check"} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </main>
  );
}
