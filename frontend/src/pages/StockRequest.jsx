import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Clock3, MapPin, MessageCircle, Package, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import api from "../api/client";
import { connectRealtime } from "../api/realtime";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { getCbdDeliveryFee, hasFreeCbdDelivery } from "../utils/deliveryPricing";
import { isStockConfirmationFresh } from "../utils/stockRequestFreshness";

export default function StockRequest() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings } = useSettings();
  const [contact, setContact] = useState(location.state?.contact || "");
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [county, setCounty] = useState("");
  const [town, setTown] = useState("");
  const [routeId, setRouteId] = useState("");
  const [address, setAddress] = useState("");
  const [cbdConfirmed, setCbdConfirmed] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [submitting, setSubmitting] = useState(false);
  const [decisionSubmitting, setDecisionSubmitting] = useState(false);
  const [decision, setDecision] = useState("");
  const [quoteRefreshSubmitting, setQuoteRefreshSubmitting] = useState(false);
  const [quoteRefreshError, setQuoteRefreshError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [lastRefresh, setLastRefresh] = useState(null);

  async function load(nextContact = contact) {
    if (!user && !nextContact.trim()) return;
    setLoading(true);
    setError("");
    try {
      const response = await api.get(`/stock-requests/${id}`, user ? undefined : { params: { contact: nextContact.trim() } });
      setRequest(response.data);
      setLastRefresh(new Date());
      setRefreshError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The stock request could not be found.");
    } finally {
      setLoading(false);
    }
  }

  async function refreshRequestDetails() {
    if (!user && !contact.trim()) return;
    try {
      const response = await api.get(`/stock-requests/${id}`, user ? undefined : { params: { contact: contact.trim() } });
      setRequest(response.data);
      setLastRefresh(new Date());
      setRefreshError("");
    } catch (requestError) {
      setRefreshError(requestError.response?.data?.message || "The latest status could not be refreshed.");
    }
  }

  useEffect(() => {
    if (user) load();
    else if (location.state?.contact) load(location.state.contact);
  }, [id, user?.id]);

  useEffect(() => {
    if (!request) return undefined;
    const activeStatus = ["checking", "partial", "customer_action"].includes(request.status);
    const activeQuote = request.status === "quoted"
      && request.quoteExpiresAt
      && new Date(request.quoteExpiresAt).getTime() > Date.now();
    if (!activeStatus && !activeQuote) return undefined;

    let intervalId = null;

    const stopPolling = () => {
      if (intervalId) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startPolling = () => {
      if (document.visibilityState === "visible" && intervalId === null) {
        intervalId = window.setInterval(refreshRequestDetails, 15000);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshRequestDetails();
        startPolling();
      } else {
        stopPolling();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    startPolling();

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [request?.status, request?.quoteExpiresAt, id, user?.id, contact]);

  useEffect(() => {
    const socket = connectRealtime();
    const refreshForRequest = (event) => {
      if (String(event?.id || "") === String(id)) refreshRequestDetails();
    };
    socket.on("order-details-updated", refreshForRequest);
    socket.on("order-status-updated", refreshForRequest);
    return () => socket.disconnect();
  }, [id, user?.id, contact]);

  const routes = settings.deliveryRoutes || [];
  const counties = [...new Map(["Nairobi", ...(settings.deliveryCounties || []), ...routes.map((route) => route.county)].map((value) => [String(value).trim().toLowerCase(), String(value).trim()])).values()].sort();
  const selectedCounty = county.trim().toLowerCase();
  const towns = [...new Set([
    ...(settings.deliveryTowns || []).filter((entry) => String(entry.county).trim().toLowerCase() === selectedCounty).map((entry) => entry.town),
    ...routes.filter((route) => route.active !== false && String(route.county).trim().toLowerCase() === selectedCounty).map((route) => route.town),
  ])].sort();
  const isCbd = selectedCounty === "nairobi" && String(town).trim().toLowerCase() === "nairobi cbd";
  const availableRoutes = routes.filter((route) => route.active !== false && String(route.county).trim().toLowerCase() === selectedCounty && String(route.town).trim().toLowerCase() === String(town).trim().toLowerCase());
  const selectedRoute = availableRoutes.find((route) => String(route._id) === routeId) || null;
  const availableItems = useMemo(() => (request?.items || []).filter((item) => stockRequestItemAvailability(item) === "available"), [request]);
  const subtotal = useMemo(() => availableItems.reduce((sum, item) => sum + Number(item.confirmedCustomerPrice || 0) * item.quantity, 0), [availableItems]);
  const deliveryFee = isCbd ? getCbdDeliveryFee(subtotal, settings) : Number(selectedRoute?.fee || 0);
  const total = subtotal + deliveryFee;
  const quoteActive = request?.status === "quoted" && request.quoteExpiresAt && new Date(request.quoteExpiresAt).getTime() > Date.now();
  const accountSetupComplete = !user || !user.accountSetupStage || user.accountSetupStage === "complete";
  const addressRequired = isCbd || selectedRoute?.serviceType === "direct";
  const requestReference = id ? `#${id.slice(-6).toUpperCase()}` : "";
  const whatsappNumber = String(settings?.whatsappNumber || "").replace(/\D/g, "");
  const whatsappMessage = `Hi, I'm following up on stock request ${requestReference}. Could you please share an update?`;
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`;
  const unavailableCount = request?.items?.filter((item) => stockRequestItemAvailability(item) === "unavailable").length || 0;
  const pendingCount = request?.items?.filter((item) => stockRequestItemAvailability(item) === "pending").length || 0;
  const availableCount = availableItems.length;
  const staleAvailableCount = ["checking", "partial", "customer_action"].includes(request?.status)
    ? availableItems.filter((item) => !isStockConfirmationFresh(item)).length
    : 0;
  const stockRecheckRequired = ["checking", "partial"].includes(request?.status)
    && (staleAvailableCount > 0 || (pendingCount === 0 && unavailableCount === 0));
  const customerContinuePending = request?.status === "partial" && request.customerDecision === "continue";
  const requestOverdue = ["checking", "partial"].includes(request?.status)
    && request.verificationTargetAt
    && new Date(request.verificationTargetAt).getTime() <= Date.now();
  const verificationTarget = request?.verificationTargetAt
    ? new Date(request.verificationTargetAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : null;

  useEffect(() => {
    if (!isCbd && paymentMethod === "cod") setPaymentMethod(settings.paymentMethods?.mpesa ? "mpesa" : settings.paymentMethods?.paystack ? "paystack" : "");
  }, [isCbd, settings.paymentMethods?.mpesa, settings.paymentMethods?.paystack]);

  async function placeOrder(event) {
    event.preventDefault();
    if (!request || !quoteActive) return;
    if (!county || !town || (!isCbd && !selectedRoute)) return setError("Choose a valid delivery destination.");
    if (addressRequired && address.trim().length < 8) return setError("Enter a complete delivery address.");
    if (isCbd && !cbdConfirmed) return setError("Confirm that the address is inside Nairobi CBD.");
    if (isCbd && paymentMethod === "cod" && !cbdConfirmed) return setError("Confirm Nairobi CBD eligibility for COD.");
    setSubmitting(true);
    setError("");
    try {
      const guestInfo = user ? undefined : {
        name: request.guestInfo?.name,
        phone: request.guestInfo?.phone,
        email: request.guestInfo?.email,
      };
      const response = await api.post("/orders", {
        stockRequestId: request._id,
        items: availableItems.map((item) => ({
          productId: item.product,
          variantId: item.variantId || undefined,
          quantity: item.quantity,
          expectedPrice: item.confirmedCustomerPrice,
        })),
        channel: "cart",
        deliveryAddress: selectedRoute?.serviceType === "parcel" ? selectedRoute.officeAddress : address.trim(),
        deliveryInstructions: selectedRoute?.serviceType === "parcel" ? address.trim() : "",
        deliveryArea: isCbd ? "nairobi-cbd" : selectedRoute?.serviceType === "direct" ? "nairobi-direct" : "other",
        deliveryCounty: county,
        deliveryTown: town,
        deliveryRouteId: selectedRoute?._id,
        expectedDeliveryFee: deliveryFee,
        cbdDeliveryConfirmed: cbdConfirmed,
        paymentMethod: paymentMethod || "cod",
        guestInfo,
      });
      navigate("/order-success", { state: { order: response.data }, replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The order could not be created.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDecision(nextDecision) {
    setDecisionSubmitting(true);
    setError("");
    setDecision(nextDecision);
    try {
      const response = await api.post(`/stock-requests/${request._id}/decision`, {
        decision: nextDecision,
        ...(user ? {} : { contact: contact.trim() }),
      });
      setRequest(response.data);
      setLastRefresh(new Date());
      setRefreshError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Your choice could not be saved.");
    } finally {
      setDecisionSubmitting(false);
      setDecision("");
    }
  }

  async function requestFreshQuote() {
    if (!request || request.status !== "expired" || request.quoteRefreshRequestedAt) return;
    setQuoteRefreshSubmitting(true);
    setQuoteRefreshError("");
    try {
      const response = await api.post(`/stock-requests/${request._id}/request-refresh`, user ? {} : { contact: contact.trim() });
      setRequest(response.data);
      setLastRefresh(new Date());
      setRefreshError("");
    } catch (requestError) {
      setQuoteRefreshError(requestError.response?.data?.message || "A fresh quote could not be requested. Please try again.");
    } finally {
      setQuoteRefreshSubmitting(false);
    }
  }

  return (
    <main className="customer-stock-request-page min-h-screen bg-mall-900 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 border-b border-cream/15 pb-5">
          <Link to="/dashboard#orders" className="mb-4 inline-flex min-h-11 items-center gap-2 rounded px-3 text-sm text-cream/60 transition hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to my orders
          </Link>
          <p className="font-mono-tag text-[10px] uppercase tracking-[0.16em] text-mall-orange">Stock and price request</p>
          <h1 className="mt-1 font-display text-3xl text-cream">#{id.slice(-6).toUpperCase()}</h1>
        </header>
        {!request && (
          <form onSubmit={(event) => { event.preventDefault(); load(contact); }} className="rounded-2xl border border-cream/15 bg-mall-800 p-5">
            <label className="block text-xs text-cream/60">Phone or email used for the request<input required value={contact} onChange={(event) => setContact(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-cream/10 bg-mall-900 px-3 text-sm text-cream" /></label>
            {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
            <button type="submit" disabled={loading} className="mt-4 min-h-11 w-full rounded-xl bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">{loading ? "Checking…" : "View stock request"}</button>
          </form>
        )}
        {request && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="lg:col-span-2 flex flex-col gap-3 rounded-2xl border border-cream/15 bg-mall-800 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                {["checking", "partial", "customer_action"].includes(request.status) ? (
                  <div className="flex items-center gap-2 text-xs text-cream/60" role="status" aria-live="polite">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-mall-accent motion-safe:animate-pulse" aria-hidden="true" />
                    <span>
                      Live updates {lastRefresh ? `· Last checked ${lastRefresh.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "· Checking now"}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-cream/50">
                    {lastRefresh ? `Status last refreshed ${lastRefresh.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Status loaded"}
                  </p>
                )}
                {refreshError && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <p role="alert" className="text-xs text-red-300">{refreshError}</p>
                    <button type="button" onClick={refreshRequestDetails} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-mall-accent hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent">
                      <RefreshCw size={13} aria-hidden="true" />
                      Retry refresh
                    </button>
                  </div>
                )}
              </div>
            </div>
            <section className="min-w-0 rounded-2xl border border-cream/15 bg-mall-800 p-5">
              <div className="mb-5 flex items-start gap-3">
                <Clock3 size={18} className={quoteActive ? "text-mall-accent" : "text-amber-200"} />
                <div>
                  <p className="text-sm font-semibold text-cream">
                    {request.status === "checking" ? "I'm checking availability for your items"
                      : request.status === "partial" ? customerContinuePending ? "Your choice is saved; I'm rechecking stock" : stockRecheckRequired ? "I'm rechecking stock before issuing your quote" : pendingCount > 0 ? "Some items are confirmed; I'm checking the rest" : "Availability confirmed; preparing your quote"
                        : request.status === "customer_action" ? "One or more items are unavailable"
                          : request.status === "quoted" ? quoteActive ? unavailableCount > 0 ? "Quote ready for available items" : "Confirmed quote ready" : "Quote expired"
                            : request.status === "converted" ? "Converted to an order"
                              : request.status === "cancelled" ? "Request cancelled" : "Stock hold released"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-cream/50">
                    {request.status === "checking" ? requestOverdue
                      ? "This is taking longer than expected. We're still checking availability; no payment is due."
                      : `I'm confirming availability and current prices. I'll update you here as soon as I have an answer${verificationTarget ? `, by ${verificationTarget}` : " (usually within two hours)"}.`
                      : request.status === "partial" ? customerContinuePending
                        ? "You've chosen to continue with available items. I'm checking current stock and prices before starting your 12-hour quote."
                        : stockRecheckRequired
                        ? "A saved availability check needs to be refreshed before the 12-hour quote can start. No payment is due yet."
                        : `${availableCount} item${availableCount === 1 ? "" : "s"} available so far · ${pendingCount} still being checked.`
                        : request.status === "customer_action" ? `${availableCount} item${availableCount === 1 ? "" : "s"} available · ${unavailableCount} unavailable. Choose whether to continue with the available items or cancel the request.${staleAvailableCount > 0 ? " If you continue, we'll recheck stock and current prices before issuing the quote." : ""}`
                          : quoteActive ? `This quote expires ${new Date(request.quoteExpiresAt).toLocaleString("en-KE")}. ${unavailableCount > 0 ? "It covers only the available items." : "Availability and prices are confirmed for the quote period."}`
                            : "The confirmed quote is no longer active."}
                  </p>
                </div>
              </div>
              <div className="divide-y divide-cream/10">
                {request.items.map((item) => (
                  <div key={item._id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div><p className="text-cream">{item.name}</p>{item.variantName && <p className="text-xs text-cream/45">{item.variantName}</p>}<p className="mt-1 text-xs text-cream/40">Qty {item.quantity}</p></div>
                    <div className="shrink-0 text-right">
                      {stockRequestItemAvailability(item) === "available"
                        ? ["expired", "cancelled"].includes(request.status)
                          ? <><p className="text-xs font-medium text-amber-200">{request.status === "expired" ? "Previous quote expired" : "Request closed"}</p><p className="mt-0.5 max-w-48 text-[10px] text-cream/40">Supplier stock and price are not available for checkout.</p></>
                          : request.status === "released"
                            ? <p className="text-xs font-medium text-cream/55">Returned to available stock</p>
                          : ["checking", "partial", "customer_action"].includes(request.status) && !isStockConfirmationFresh(item)
                            ? <><p className="text-xs font-medium text-amber-200">Fresh stock check needed</p><p className="mt-0.5 max-w-48 text-[10px] text-cream/40">The previous availability and price must be reconfirmed before a quote is issued.</p></>
                            : <><p className="text-xs font-medium text-emerald-200">Available · set aside</p><p className="mt-0.5 text-xs text-cream">KSh {Number(item.confirmedCustomerPrice || 0).toLocaleString()} each · KSh {(Number(item.confirmedCustomerPrice || 0) * item.quantity).toLocaleString()}</p></>
                        : stockRequestItemAvailability(item) === "unavailable"
                          ? <><p className="text-xs font-medium text-red-200">Unavailable</p>{item.unavailableReason && <p className="mt-0.5 max-w-48 text-[10px] text-cream/40">{item.unavailableReason}</p>}</>
                          : <p className="text-xs text-cream/40">Checking availability and price</p>}
                    </div>
                  </div>
                ))}
              </div>
              {request.status === "customer_action" && (
                <div className="mt-4 rounded-xl border border-amber-200/15 bg-amber-200/5 p-4">
                  <p className="text-xs leading-relaxed text-cream/70">
                    {availableCount > 0
                      ? `Continue with ${availableCount} available item${availableCount === 1 ? "" : "s"} and leave ${unavailableCount} unavailable item${unavailableCount === 1 ? "" : "s"} out of the quote, or cancel the whole request.${staleAvailableCount > 0 ? " We'll recheck current stock and prices before issuing the quote." : ""}`
                      : "None of the requested items are available. Cancel this request; no quote or payment is due."}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {availableCount > 0 && <button type="button" disabled={decisionSubmitting} onClick={() => submitDecision("continue")} className="min-h-11 rounded-lg bg-mall-accent px-4 text-xs font-semibold text-mall-900 disabled:opacity-50">
                      {decisionSubmitting && decision === "continue" ? "Preparing quote…" : `Continue with ${availableCount} available item${availableCount === 1 ? "" : "s"}`}
                    </button>}
                    <button type="button" disabled={decisionSubmitting} onClick={() => submitDecision("cancel")} className="min-h-11 rounded-lg border border-cream/15 px-4 text-xs font-medium text-cream/70 disabled:opacity-50">
                      {decisionSubmitting && decision === "cancel" ? "Cancelling…" : "Cancel request"}
                    </button>
                  </div>
                  {error && <p role="alert" className="mt-3 text-xs text-red-200">{error}</p>}
                </div>
              )}
              {request.status === "expired" && (
                <div className="mt-4 rounded-xl border border-amber-200/15 bg-amber-200/5 p-4">
                  <p className="text-xs leading-relaxed text-cream/70">
                    {request.quoteRefreshRequestedAt
                      ? `You requested a fresh quote on ${new Date(request.quoteRefreshRequestedAt).toLocaleString("en-KE")}. The store will recheck stock and current prices before issuing another quote. No payment is due.`
                      : "This 12-hour quote has expired, so you can’t check out at the old price. Request a fresh quote and the store will check current stock and prices again. No payment is due."}
                  </p>
                  {!request.quoteRefreshRequestedAt && (
                    <>
                      <button
                        type="button"
                        aria-busy={quoteRefreshSubmitting}
                        disabled={quoteRefreshSubmitting}
                        onClick={requestFreshQuote}
                        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-mall-accent px-4 text-xs font-semibold text-mall-900 disabled:opacity-50"
                      >
                        {quoteRefreshSubmitting ? "Sending request…" : "Request a fresh quote"}
                      </button>
                      {quoteRefreshError && <p role="alert" className="mt-3 text-xs text-red-200">{quoteRefreshError}</p>}
                    </>
                  )}
                  {request.quoteRefreshRequestedAt && <p role="status" className="mt-3 text-xs font-medium text-amber-100">Fresh quote requested · waiting for the store to recheck</p>}
                </div>
              )}
              {whatsappNumber && (
                <div className="mt-4 flex justify-end">
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-mall-accent/30 px-3 text-xs font-semibold text-mall-accent transition hover:border-mall-accent hover:bg-mall-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent">
                    <MessageCircle size={14} aria-hidden="true" />
                    WhatsApp help
                  </a>
                </div>
              )}
            </section>
            {quoteActive && !accountSetupComplete && <p className="rounded-2xl border border-mall-accent/20 bg-mall-accent/5 p-4 text-sm text-cream/70">Your confirmed quote is ready. Finish setting your password and verifying your email on <Link to="/dashboard#orders" className="text-mall-accent underline">your account dashboard</Link> before continuing to delivery and payment.</p>}
            {quoteActive && accountSetupComplete && (
              <aside className="lg:col-start-1 lg:col-span-2">
                <form onSubmit={placeOrder} className="rounded-2xl border border-cream/15 bg-mall-800 p-5">
                  <h2 className="font-display text-xl text-cream">Choose delivery and payment</h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="text-xs text-cream/60">County<select required value={county} onChange={(event) => { setCounty(event.target.value); setTown(""); setRouteId(""); setCbdConfirmed(false); }} className="mt-1.5 min-h-11 w-full rounded-xl border border-cream/10 bg-mall-900 px-3 text-sm text-cream"><option value="">Choose county</option>{counties.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                    <label className="text-xs text-cream/60">Town / area<select required value={town} onChange={(event) => { setTown(event.target.value); setRouteId(""); setCbdConfirmed(false); }} className="mt-1.5 min-h-11 w-full rounded-xl border border-cream/10 bg-mall-900 px-3 text-sm text-cream"><option value="">Choose town</option>{towns.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                  </div>
                  {!isCbd && town && (
                    <label className="mt-3 block text-xs text-cream/60">Delivery option<select required value={routeId} onChange={(event) => setRouteId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-cream/10 bg-mall-900 px-3 text-sm text-cream"><option value="">Choose route</option>{availableRoutes.map((route) => <option key={route._id} value={route._id}>{route.serviceType === "direct" ? "Direct delivery" : "Parcel"} · {route.officeName || route.town} · KSh {Number(route.fee || 0).toLocaleString()}</option>)}</select></label>
                  )}
                  {(addressRequired || isCbd) && <label className="mt-3 block text-xs text-cream/60">Delivery address<input required minLength={8} value={address} onChange={(event) => setAddress(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-cream/10 bg-mall-900 px-3 text-sm text-cream" /></label>}
                  {isCbd && <label className="mt-3 flex min-h-11 items-start gap-3 rounded-xl border border-cream/10 p-3 text-xs text-cream/70"><input type="checkbox" checked={cbdConfirmed} onChange={(event) => setCbdConfirmed(event.target.checked)} className="mt-0.5" />I confirm this address is inside eligible Nairobi CBD for delivery.</label>}
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    {isCbd && <button type="button" onClick={() => setPaymentMethod("cod")} className={`min-h-11 rounded-xl border px-3 text-xs ${paymentMethod === "cod" ? "border-mall-orange bg-mall-orange text-mall-900" : "border-cream/15 text-cream/70"}`}>Cash on delivery</button>}
                    {settings.paymentMethods?.mpesa && <button type="button" onClick={() => setPaymentMethod("mpesa")} className={`min-h-11 rounded-xl border px-3 text-xs ${paymentMethod === "mpesa" ? "border-mall-orange bg-mall-orange text-mall-900" : "border-cream/15 text-cream/70"}`}>M-Pesa</button>}
                    {settings.paymentMethods?.paystack && <button type="button" onClick={() => setPaymentMethod("paystack")} className={`min-h-11 rounded-xl border px-3 text-xs ${paymentMethod === "paystack" ? "border-mall-orange bg-mall-orange text-mall-900" : "border-cream/15 text-cream/70"}`}>Card</button>}
                  </div>
                  <div className="mt-5 border-t border-cream/10 pt-4">
                    <div className="flex justify-between text-sm text-cream/70"><span>Confirmed items</span><span>KSh {subtotal.toLocaleString()}</span></div>
                    <div className="mt-2 flex justify-between text-sm text-cream/70"><span>Delivery</span><span>{county && town && (isCbd || selectedRoute) ? `KSh ${deliveryFee.toLocaleString()}` : "Choose destination"}</span></div>
                    <div className="mt-3 flex justify-between text-cream"><span className="text-sm font-semibold">Final total</span><span className="font-display text-xl">KSh {total.toLocaleString()}</span></div>
                  </div>
                  {error && <p role="alert" className="mt-4 text-xs text-red-300">{error}</p>}
                  <button type="submit" disabled={submitting || !paymentMethod || !county || !town || (!isCbd && !selectedRoute)} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-mall-orange text-sm font-semibold text-mall-900 disabled:opacity-50">
                    {submitting ? "Creating order…" : "Create order"} <ArrowRight size={15} />
                  </button>
                </form>
              </aside>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function stockRequestItemAvailability(item) {
  if (item?.availabilityStatus === "unavailable") return "unavailable";
  if (item?.availabilityStatus === "available"
    || (item?.confirmedQuantity != null && Number(item.confirmedQuantity) === Number(item.quantity))) {
    return "available";
  }
  return "pending";
}
