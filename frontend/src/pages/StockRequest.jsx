import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Clock3, MapPin, MessageCircle, RefreshCw, ShieldCheck } from "lucide-react";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { connectRealtime } from "../api/realtime";
import { getCbdDeliveryFee, hasFreeCbdDelivery } from "../utils/deliveryPricing";

function itemAvailability(item) {
  if (item?.availabilityStatus === "unavailable") return "unavailable";
  if (item?.availabilityStatus === "available" || (item?.confirmedQuantity != null && item.confirmedQuantity === item.quantity)) return "available";
  return "pending";
}

export default function StockRequest() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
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
  const [paymentMethod, setPaymentMethod] = useState("");
  const [fulfilment, setFulfilment] = useState(""); // "pickup" | "cbd" | "parcel"
  const [step, setStep] = useState("availability"); // availability | delivery | review | pay
  const [pickupPayInFull, setPickupPayInFull] = useState(false);
  const [pickupCash, setPickupCash] = useState(false);
  const [someoneElse, setSomeoneElse] = useState(false);
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [storeBalance, setStoreBalance] = useState(Number(user?.storeBalance || 0));
  const [balanceInput, setBalanceInput] = useState("");
  const [caps, setCaps] = useState(null);
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [emailCodeBusy, setEmailCodeBusy] = useState(false);
  const [emailCodeError, setEmailCodeError] = useState("");
  const [emailCodeMessage, setEmailCodeMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [saveAddress, setSaveAddress] = useState(false);
  const [recheckBusy, setRecheckBusy] = useState(false);
  const [decisionSubmitting, setDecisionSubmitting] = useState("");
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
    if (!request || !["checking", "partial", "customer_action"].includes(request.status)) return undefined;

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
  }, [request?.status, id, user?.id, contact]);

  // The store updates the request live: refresh when it tells us this one changed.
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
  ])].filter((value) => String(value).trim().toLowerCase() !== "nairobi cbd").sort();
  const isCbd = fulfilment === "cbd";
  const effCounty = isCbd ? "Nairobi" : county;
  const effTown = isCbd ? "Nairobi CBD" : town;
  const availableRoutes = routes.filter((route) => route.active !== false && String(route.county).trim().toLowerCase() === selectedCounty && String(route.town).trim().toLowerCase() === String(town).trim().toLowerCase());
  const selectedRoute = availableRoutes.find((route) => String(route._id) === routeId) || null;
  const availableItems = useMemo(() => (request?.items || []).filter((item) => itemAvailability(item) === "available"), [request]);
  const unavailableCount = (request?.items || []).filter((item) => itemAvailability(item) === "unavailable").length;
  const availableCount = availableItems.length;
  const subtotal = useMemo(() => availableItems.reduce((sum, item) => sum + Number(item.confirmedCustomerPrice || 0) * item.quantity, 0), [availableItems]);
  const isPickup = fulfilment === "pickup";
  const deliveryFee = isPickup ? 0 : isCbd ? getCbdDeliveryFee(subtotal, settings) : Number(selectedRoute?.fee || 0);
  const total = subtotal + deliveryFee;
  const addressOk = address.trim().length >= 8;
  const recipientOk = !someoneElse || (recipientName.trim().length >= 2 && recipientPhone.replace(/\D/g, "").length >= 9);
  const deliveryChosen = isPickup || (isCbd ? addressOk && cbdConfirmed : Boolean(fulfilment === "parcel" && county && town && selectedRoute && (selectedRoute.serviceType !== "direct" || addressOk)));
  // Store Balance the customer chooses to use, never more than they have or than the total.
  const cashAtZone = isPickup && pickupCash;
  const balanceApplied = user && !cashAtZone ? Math.min(Math.max(0, Number(balanceInput) || 0), storeBalance, total) : 0;
  const amountDue = Math.max(0, total - balanceApplied);
  const storeBalanceCoversTotal = Boolean(user && total > 0 && balanceApplied >= total);
  // Pickup zone: a fixed 50% deposit reserves the order; the rest is paid at the zone.
  const pickupDeposit = Math.round(total * 50) / 100;
  const payNow = cashAtZone ? 0 : isPickup ? (pickupPayInFull ? amountDue : Math.max(0, pickupDeposit - balanceApplied)) : (paymentMethod === "cod" ? 0 : amountDue);
  const payAtZone = cashAtZone ? amountDue : isPickup && !pickupPayInFull ? Math.max(0, amountDue - payNow) : 0;
  const needsEmailVerification = Boolean(user && caps?.email && !user.isEmailVerified);
  const money = (value) => `KSh ${Number(value || 0).toLocaleString()}`;
  const quoteActive = request?.status === "quoted" && request.quoteExpiresAt && new Date(request.quoteExpiresAt).getTime() > Date.now();
  const accountSetupComplete = !user || !user.accountSetupStage || user.accountSetupStage === "complete";
  const addressRequired = isCbd || selectedRoute?.serviceType === "direct";
  const requestReference = id ? `#${id.slice(-6).toUpperCase()}` : "";
  const whatsappNumber = String(settings?.whatsappNumber || "").replace(/\D/g, "");
  const whatsappMessage = `Hi, I'm following up on stock request ${requestReference}. Could you please share an update?`;
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`;

  // Start from the delivery address saved on the account.
  useEffect(() => {
    const saved = user?.savedDeliveryAddress;
    if (!saved) return;
    const savedCbd = String(saved.county || "").trim().toLowerCase() === "nairobi" && String(saved.town || "").trim().toLowerCase() === "nairobi cbd";
    setAddress(saved.address || "");
    if (savedCbd) { setFulfilment("cbd"); return; }
    setCounty(saved.county || "");
    setTown(saved.town || "");
    setRouteId(saved.routeId || "");
    if (saved.county && saved.town) setFulfilment("parcel");
  }, [user?.id]);

  async function submitDecision(decision) {
    setDecisionSubmitting(decision);
    setError("");
    try {
      const response = await api.post(`/stock-requests/${id}/decision`, { decision, ...(user ? {} : { contact: contact.trim() }) });
      setRequest(response.data);
      setLastRefresh(new Date());
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Your choice could not be saved.");
    } finally {
      setDecisionSubmitting("");
    }
  }

  async function askFreshQuote() {
    setRecheckBusy(true);
    setError("");
    try {
      const response = await api.post(`/stock-requests/${id}/request-refresh`, user ? {} : { contact: contact.trim() });
      setRequest(response.data);
      setLastRefresh(new Date());
    } catch (requestError) {
      setError(requestError.response?.data?.message || "We could not ask for a fresh quote. Please message Azard Stores.");
    } finally {
      setRecheckBusy(false);
    }
  }

  useEffect(() => {
    api.get("/auth/verification-methods").then((res) => setCaps(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    setStoreBalance(Number(user.storeBalance || 0));
    api.get("/auth/store-balance")
      .then((res) => { if (alive) setStoreBalance(Number(res.data.balance || 0)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?.id]);

  // M-Pesa is chosen first. Cash on delivery only exists for Nairobi CBD delivery.
  useEffect(() => {
    const codAllowed = isCbd && !isPickup;
    if (paymentMethod === "cod" && !codAllowed) setPaymentMethod("");
    if (!paymentMethod || (paymentMethod === "cod" && !codAllowed)) {
      if (settings.paymentMethods?.mpesa) setPaymentMethod("mpesa");
      else if (settings.paymentMethods?.paystack) setPaymentMethod("paystack");
      else if (codAllowed) setPaymentMethod("cod");
    }
  }, [isCbd, isPickup, paymentMethod, settings.paymentMethods?.mpesa, settings.paymentMethods?.paystack]);

  async function sendEmailCode() {
    setEmailCodeError("");
    setEmailCodeMessage("");
    setEmailCodeBusy(true);
    try {
      const res = await api.post("/auth/send-checkout-email-otp");
      if (res.data.verified) {
        await refreshUser();
        setEmailCodeMessage(res.data.message);
      } else {
        setEmailCodeSent(true);
        setEmailCodeMessage(res.data.message || "A code was sent to your email.");
      }
    } catch (err) {
      setEmailCodeError(err.response?.data?.message || "We could not send the code. Please try again.");
    } finally {
      setEmailCodeBusy(false);
    }
  }

  async function verifyEmailCode() {
    setEmailCodeError("");
    setEmailCodeMessage("");
    setEmailCodeBusy(true);
    try {
      const res = await api.post("/auth/verify-checkout-email-otp", { code: emailCode });
      await refreshUser();
      setEmailCodeSent(false);
      setEmailCode("");
      setEmailCodeMessage(res.data.message || "Email verified.");
    } catch (err) {
      setEmailCodeError(err.response?.data?.message || "That code could not be verified. Check it and try again.");
    } finally {
      setEmailCodeBusy(false);
    }
  }

  async function placeOrder(event) {
    event.preventDefault();
    if (!request || !quoteActive) return;
    if (step !== "pay") return goNext();
    if (needsEmailVerification) return setError("Verify your email to continue.");
    if (!deliveryChosen) { setStep("delivery"); return setError("Finish choosing how you get your order."); }
    if (!isPickup && isCbd && paymentMethod === "cod" && !cbdConfirmed) return setError("Confirm that the address is inside Nairobi CBD to pay on delivery.");
    if (!paymentMethod && !storeBalanceCoversTotal && !cashAtZone) return setError("Online payment is not available yet. Please contact Azard Stores.");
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
        deliveryAddress: isPickup ? "Azard Stores Pickup Zone" : selectedRoute?.serviceType === "parcel" ? selectedRoute.officeAddress : address.trim(),
        deliveryInstructions: !isPickup && selectedRoute?.serviceType === "parcel" ? address.trim() : "",
        deliveryArea: isPickup ? "pickup" : isCbd ? "nairobi-cbd" : selectedRoute?.serviceType === "direct" ? "nairobi-direct" : "other",
        deliveryCounty: isPickup ? "Nairobi" : effCounty,
        deliveryTown: isPickup ? "Pickup zone" : effTown,
        deliveryRouteId: isPickup ? undefined : selectedRoute?._id,
        pickupPayInFull: isPickup ? pickupPayInFull && !pickupCash : undefined,
        recipientName: someoneElse ? recipientName.trim() : undefined,
        recipientPhone: someoneElse ? recipientPhone.trim() : undefined,
        expectedDeliveryFee: deliveryFee,
        cbdDeliveryConfirmed: isPickup ? false : cbdConfirmed,
        paymentMethod: cashAtZone ? "cod" : storeBalanceCoversTotal ? "store_balance" : paymentMethod || "cod",
        storeBalanceAmount: balanceApplied,
        guestInfo,
      });
      if (user && saveAddress && !isPickup) {
        try {
          await api.put("/auth/me", {
            name: user.name,
            phone: user.phone,
            savedDeliveryAddress: { county: effCounty.trim(), town: effTown.trim(), address: selectedRoute?.serviceType === "direct" || isCbd ? address.trim() : "", routeId: selectedRoute?._id || "" },
          });
          await refreshUser();
        } catch {
          // The order is placed; a failed address save should not get in the way.
        }
      }
      // Signed-in customers pay from their order page; guests keep the confirmation page.
      if (user) navigate(`/dashboard?o=${response.data._id}#orders`, { replace: true });
      else navigate("/order-success", { state: { order: response.data }, replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The order could not be created.");
    } finally {
      setSubmitting(false);
    }
  }

  const stepOrder = ["availability", "delivery", "review", "pay"];
  function goTo(next) {
    setError("");
    setStep(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function goNext() {
    const next = stepOrder[stepOrder.indexOf(step) + 1];
    if (next) goTo(next);
  }
  function goBack() {
    const prev = stepOrder[stepOrder.indexOf(step) - 1];
    if (prev) goTo(prev);
  }
  const live = ["checking", "partial", "customer_action"].includes(request?.status);
  const canAskFresh = Boolean(request) && request.status === "expired" && !request.quoteRefreshRequestedAt;
  const freshAsked = Boolean(request) && request.status === "expired" && Boolean(request.quoteRefreshRequestedAt);
  const statusTitle = !request ? "" : request.status === "checking" ? "Checking availability" : request.status === "partial" ? "Confirming the remaining items" : request.status === "customer_action" ? "Your choice needed" : request.status === "quoted" ? (quoteActive ? "Confirmed and ready" : "Quote expired") : request.status === "converted" ? "Order placed" : request.status === "cancelled" ? "Request cancelled" : "Stock hold released";
  const statusNote = !request ? "" : request.status === "checking" ? "We are confirming each item and its price. This page updates by itself, usually within 2 business hours." : request.status === "partial" ? "We are confirming availability and prices for the remaining items." : request.status === "customer_action" ? `${availableCount} item${availableCount === 1 ? "" : "s"} available and ${unavailableCount} unavailable. Continue with the available ones, or cancel the request.` : quoteActive ? `Prices are held until ${new Date(request.quoteExpiresAt).toLocaleString("en-KE", { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : "This quote is no longer active. Message us and we will check again.";
  const select = "mt-1.5 h-12 w-full rounded-xl bg-mall-800 px-3 text-[15px] text-cream ring-1 ring-cream/10 focus:outline-none focus:ring-mall-accent";
  const steps = ["Request", "Availability", "Delivery", "Review", "Pay"];
  const stepNow = !request ? 0 : request.status === "converted" ? 5 : quoteActive ? { availability: 1, delivery: 2, review: 3, pay: 4 }[step] : 1;

  const methods = [
    ...(settings.paymentMethods?.mpesa ? [["mpesa", "M-Pesa", "Approve a prompt on your phone"]] : []),
    ...(settings.paymentMethods?.paystack ? [["paystack", "Card", "Pay securely online"]] : []),
    ...(isCbd && !isPickup ? [["cod", "Cash on delivery", "Pay the rider in Nairobi CBD"]] : []),
  ];
  const confirmLabel = submitting ? "Placing order…" : storeBalanceCoversTotal || cashAtZone ? "Place order" : paymentMethod === "cod" && !isPickup ? "Place order" : `Continue · ${money(payNow)} to pay`;
  const canPlace = !submitting && !needsEmailVerification && deliveryChosen && recipientOk && (Boolean(paymentMethod) || storeBalanceCoversTotal || cashAtZone);
  const stepReady = quoteActive && accountSetupComplete;
  const primary = step === "availability" ? { label: "Continue to delivery", disabled: !stepReady || availableCount === 0 }
    : step === "delivery" ? { label: "Continue to review", disabled: !deliveryChosen || !recipientOk }
    : step === "review" ? { label: "Continue to pay", disabled: needsEmailVerification }
    : { label: confirmLabel, disabled: !canPlace };
  const primaryIsSubmit = step === "pay";
  const cbdFee = getCbdDeliveryFee(subtotal, settings);
  const pickupAddress = settings.pickupZoneAddress || "Azard Stores Pickup Zone, Nairobi";
  const deliveryLine = isPickup ? "Pickup zone (free)" : isCbd ? `Nairobi CBD · ${address.trim()}` : `${town}${county ? `, ${county}` : ""}${address.trim() ? ` · ${address.trim()}` : ""}`;

  return (
    <main className="min-h-screen bg-mall-900 pb-32 md:pb-12">
      <div className="mx-auto max-w-2xl px-5 pt-5 md:pt-9">
        <header>
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-3xl text-cream">Order {requestReference}</h1>
            {request ? <span role="status" className={`shrink-0 rounded-full px-3 py-1 font-mono-tag text-[10px] uppercase tracking-wide ${quoteActive ? "bg-emerald-400/15 text-emerald-200" : live ? "bg-mall-accent/15 text-mall-accent" : "bg-amber-300/10 text-amber-200"}`}>{statusTitle}</span> : null}
          </div>
          {request ? (
            <ol aria-label="Progress" className="mt-4 flex items-center gap-1.5 text-[11px]">
              {steps.map((label, index) => {
                const target = ["", "availability", "delivery", "review", "pay"][index];
                const canJump = quoteActive && stepReady && index >= 1 && index < stepNow;
                const body = (
                  <>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${index < stepNow ? "bg-mall-accent text-mall-900" : index === stepNow ? "bg-cream text-mall-900" : "bg-mall-700 text-cream/50"}`}>{index < stepNow ? <Check size={11} aria-hidden="true" /> : index + 1}</span>
                    <span className={`hidden truncate sm:block ${index === stepNow ? "text-cream" : "text-cream/50"}`}>{label}</span>
                  </>
                );
                return (
                  <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5">
                    {canJump ? <button type="button" onClick={() => goTo(target)} aria-label={`Back to ${label}`} className="flex min-w-0 items-center gap-1.5">{body}</button> : <span className="flex min-w-0 items-center gap-1.5" aria-current={index === stepNow ? "step" : undefined}>{body}</span>}
                    {index < steps.length - 1 ? <span className={`h-px flex-1 ${index < stepNow ? "bg-mall-accent" : "bg-cream/15"}`} aria-hidden="true" /> : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </header>

        {!request && (
          <form onSubmit={(event) => { event.preventDefault(); load(contact); }} className="mt-8">
            <label className="block text-sm text-cream/70">Phone or email used for the request
              <input required value={contact} onChange={(event) => setContact(event.target.value)} className="mt-2 h-12 w-full rounded-xl bg-mall-800 px-3 text-[15px] text-cream ring-1 ring-cream/10 focus:outline-none focus:ring-mall-accent" />
            </label>
            {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
            <button type="submit" disabled={loading} className="mt-4 h-12 w-full rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">{loading ? "Checking…" : "View request"}</button>
          </form>
        )}

        {request && (
          <form onSubmit={placeOrder} id="order-form">
            {/* 1 · Availability */}
            {step === "availability" || !stepReady ? (
            <section aria-labelledby="ch-availability" className="mt-7">
              <h2 id="ch-availability" className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Availability</h2>
              <p className="mt-2 text-sm leading-relaxed text-cream/70">{statusNote}</p>
              {live ? (
                <p className="mt-2 flex items-center gap-2 text-xs text-cream/50" role="status" aria-live="polite">
                  <span className="h-2 w-2 rounded-full bg-mall-accent motion-safe:animate-pulse" aria-hidden="true" />
                  {lastRefresh ? `Last checked ${lastRefresh.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Checking now"}
                </p>
              ) : null}
              {refreshError ? (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-red-300" role="alert">{refreshError}
                  <button type="button" onClick={refreshRequestDetails} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-mall-accent"><RefreshCw size={13} aria-hidden="true" />Retry</button>
                </p>
              ) : null}
              <ul className="mt-3 divide-y divide-cream/10 border-y border-cream/10">
                {request.items.map((item) => {
                  const state = itemAvailability(item);
                  return (
                    <li key={item._id} className="flex items-start justify-between gap-3 py-3 text-[15px]">
                      <div className="min-w-0"><p className={state === "unavailable" ? "text-cream/50 line-through" : "text-cream"}>{item.name}</p>{item.variantName ? <p className="text-xs text-cream/50">{item.variantName}</p> : null}<p className="mt-0.5 text-xs text-cream/50">Qty {item.quantity}{state === "unavailable" ? ` · Unavailable${item.unavailableReason ? `: ${item.unavailableReason}` : ""}` : ""}</p></div>
                      {state === "available" && item.confirmedCustomerPrice != null ? <p className="shrink-0 font-medium text-cream">{money(Number(item.confirmedCustomerPrice) * item.quantity)}</p> : state === "unavailable" ? <p className="shrink-0 text-xs text-amber-200">Unavailable</p> : <p className="shrink-0 text-xs text-cream/50">Checking…</p>}
                    </li>
                  );
                })}
              </ul>
              {request.status === "customer_action" ? (
                <div className="mt-4 space-y-2">
                  {availableCount > 0 ? <button type="button" disabled={Boolean(decisionSubmitting)} onClick={() => submitDecision("continue")} className="flex h-12 w-full items-center justify-center rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">{decisionSubmitting === "continue" ? "Saving…" : `Continue with ${availableCount} available item${availableCount === 1 ? "" : "s"}`}</button> : null}
                  <button type="button" disabled={Boolean(decisionSubmitting)} onClick={() => submitDecision("cancel")} className="flex h-12 w-full items-center justify-center rounded-full text-sm font-semibold text-cream ring-1 ring-cream/15 hover:ring-mall-accent disabled:opacity-50">{decisionSubmitting === "cancel" ? "Saving…" : "Cancel the request"}</button>
                  <p className="text-xs text-cream/55">Nothing is charged. If you continue, we recheck stock and prices before sending your quote.</p>
                </div>
              ) : null}
              {freshAsked ? <p role="status" className="mt-4 text-sm text-cream/70">Fresh quote requested. Waiting for the store to recheck.</p> : null}
              {canAskFresh ? (
                <button type="button" onClick={askFreshQuote} disabled={recheckBusy} className="mt-4 flex h-12 w-full items-center justify-center rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">
                  {recheckBusy ? "Asking…" : "Ask for a fresh quote"}
                </button>
              ) : null}
              {error && request && !quoteActive ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
              {whatsappNumber ? (
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-mall-accent hover:text-cream">
                  <MessageCircle size={15} aria-hidden="true" /> Ask us on WhatsApp
                </a>
              ) : null}
            </section>
            ) : null}

            {quoteActive && !accountSetupComplete ? (
              <p className="mt-7 text-sm leading-relaxed text-cream/70">Your quote is ready. Finish setting your password and verifying your email on <Link to={`/finish-account?o=${id}`} className="text-mall-accent underline">the account step</Link>, then come back to choose delivery and pay.</p>
            ) : null}

            {quoteActive && accountSetupComplete ? (
              <>
                {step === "delivery" ? (
                  <section aria-labelledby="ch-delivery" className="mt-8">
                    <h2 id="ch-delivery" className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Delivery</h2>
                    <p className="mt-2 text-[17px] text-cream">How do you want to get it?</p>
                    <div role="radiogroup" aria-label="How do you want to get it?" className="mt-3 divide-y divide-cream/10 border-y border-cream/10">
                      {[
                        ["pickup", "Pickup zone", "Free. Ready for collection once your order is confirmed. Pay 50% now, in full online, or cash when you collect."],
                        ["cbd", "Nairobi CBD delivery", `${cbdFee > 0 ? money(cbdFee) : "Free"}. Pay the rider when it arrives.${settings.cbdDeliveryEstimate ? ` ${settings.cbdDeliveryEstimate}.` : ""}`],
                        ["parcel", "Parcel to another town", "Fee depends on the area. Pay online before it is sent."],
                      ].map(([value, title, note]) => (
                        <label key={value} className="flex cursor-pointer items-start gap-3 py-3.5">
                          <input type="radio" name="fulfilment" checked={fulfilment === value} onChange={() => { setFulfilment(value); setError(""); }} className="mt-1 h-4 w-4 accent-[#1683FF]" />
                          <span className="min-w-0 flex-1"><span className="block text-[15px] text-cream">{title}</span><span className="block text-xs text-cream/60">{note}</span></span>
                        </label>
                      ))}
                    </div>

                    {isPickup ? (
                      <div className="mt-4">
                        <div className="border-l-2 border-mall-accent/60 pl-3.5 text-sm">
                          <p className="font-medium text-cream">{pickupAddress}</p>
                          {settings.pickupZoneHours ? <p className="mt-0.5 text-xs text-cream/70">Open: {settings.pickupZoneHours}</p> : null}
                          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickupAddress)}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-mall-accent hover:underline"><MapPin size={13} aria-hidden="true" /> Open in Maps</a>
                        </div>
                        <div role="radiogroup" aria-label="Pickup payment" className="mt-3 divide-y divide-cream/10 border-y border-cream/10">
                          {[["deposit", `Pay 50% deposit · ${money(pickupDeposit)}`, "Reserves it. Collect within 3 days and pay the rest at the pickup zone."], ["full", `Pay in full · ${money(total)}`, "Reserves it. Collect within 7 days. You can ask once for 3 more days."], ["cash", `Pay cash at the pickup zone · ${money(total)}`, "Nothing to pay now. We do not hold the item until you collect, so it may sell out."]].map(([mode, title, note]) => (
                            <label key={mode} className="flex cursor-pointer items-start gap-3 py-3">
                              <input type="radio" name="pickup-payment" checked={mode === "cash" ? pickupCash : !pickupCash && (mode === "full") === pickupPayInFull} onChange={() => { setPickupCash(mode === "cash"); setPickupPayInFull(mode === "full"); }} className="mt-1 h-4 w-4 accent-[#1683FF]" />
                              <span><span className="block text-[15px] text-cream">{title}</span><span className="block text-xs text-cream/60">{note}</span></span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {isCbd ? (
                      <div className="mt-4 space-y-3">
                        <label className="block text-xs text-cream/60">Delivery address in Nairobi CBD<input required minLength={8} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Street, building, floor" className={select} /></label>
                        <label className="flex items-start gap-3 text-sm text-cream/80"><input type="checkbox" checked={cbdConfirmed} onChange={(event) => setCbdConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-[#1683FF]" />This address is inside Nairobi CBD.</label>
                        {user ? <label className="flex items-start gap-3 text-sm text-cream/80"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} className="mt-1 h-4 w-4 accent-[#1683FF]" />Save this address to my account.</label> : null}
                      </div>
                    ) : null}

                    {fulfilment === "parcel" ? (
                      <div className="mt-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="text-xs text-cream/60">County<select required value={county} onChange={(event) => { setCounty(event.target.value); setTown(""); setRouteId(""); }} className={select}><option value="">Choose county</option>{counties.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                          <label className="text-xs text-cream/60">Town or area<select required value={town} onChange={(event) => { setTown(event.target.value); setRouteId(""); }} className={select}><option value="">Choose town</option>{towns.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                        </div>
                        {town ? (
                          <label className="block text-xs text-cream/60">Delivery option<select required value={routeId} onChange={(event) => setRouteId(event.target.value)} className={select}><option value="">Choose one</option>{availableRoutes.map((route) => <option key={route._id} value={route._id}>{route.serviceType === "direct" ? "Direct delivery" : route.carrier || "Parcel"} · {money(route.fee)}</option>)}</select></label>
                        ) : null}
                        {selectedRoute?.serviceType === "direct" ? (
                          <label className="block text-xs text-cream/60">Delivery address<input required minLength={8} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Street, building, floor" className={select} /></label>
                        ) : selectedRoute ? (
                          <label className="block text-xs text-cream/60">Note for the courier (optional)<input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Name of the person collecting, landmark…" className={select} /></label>
                        ) : null}
                        {user ? <label className="flex items-start gap-3 text-sm text-cream/80"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} className="mt-1 h-4 w-4 accent-[#1683FF]" />Save this address to my account.</label> : null}
                      </div>
                    ) : null}
                    {fulfilment ? (
                      <div className="mt-5">
                        <label className="flex items-start gap-3 text-sm text-cream/80"><input type="checkbox" checked={someoneElse} onChange={(event) => setSomeoneElse(event.target.checked)} className="mt-1 h-4 w-4 accent-[#1683FF]" />Someone else will {isPickup ? "collect" : "receive"} it.</label>
                        {someoneElse ? (
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <label className="text-xs text-cream/60">Their name<input required value={recipientName} onChange={(event) => setRecipientName(event.target.value)} maxLength={120} autoComplete="off" className={select} /></label>
                            <label className="text-xs text-cream/60">Their phone<input required inputMode="tel" value={recipientPhone} onChange={(event) => setRecipientPhone(event.target.value)} maxLength={20} placeholder="07XX XXX XXX" autoComplete="off" className={select} /></label>
                            {isPickup ? <p className="text-xs text-cream/55 sm:col-span-2">You get a collection code on your order. Share it with them to collect.</p> : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </section>
                ) : null}

                {step === "review" ? (
                  <section aria-labelledby="ch-review" className="mt-8">
                    <h2 id="ch-review" className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Review</h2>
                    <ul className="mt-3 divide-y divide-cream/10 border-y border-cream/10">
                      {availableItems.map((item) => (
                        <li key={item._id} className="flex items-start justify-between gap-3 py-3 text-[15px]">
                          <div className="min-w-0"><p className="text-cream">{item.name}</p><p className="text-xs text-cream/50">Qty {item.quantity}</p></div>
                          <p className="shrink-0 text-cream">{money(Number(item.confirmedCustomerPrice || 0) * item.quantity)}</p>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex items-start justify-between gap-3 text-sm"><p className="text-cream/70">{deliveryLine}{someoneElse ? ` · for ${recipientName.trim()} (${recipientPhone.trim()})` : ""}</p><button type="button" onClick={() => goTo("delivery")} className="shrink-0 text-mall-accent hover:underline">Change</button></div>

                    {needsEmailVerification ? (
                      <div className="mt-5 border-l-2 border-mall-accent pl-4">
                        <p className="text-[15px] font-medium text-cream">Verify your email to continue</p>
                        <p className="mt-1 text-xs leading-relaxed text-cream/60">We send your receipt and order updates to {user?.email}.</p>
                        {emailCodeSent ? (
                          <div className="mt-3 flex gap-2">
                            <input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={emailCode} onChange={(event) => setEmailCode(event.target.value)} placeholder="Code" aria-label="Email code" className="h-11 w-32 rounded-xl bg-mall-800 px-3 text-[15px] text-cream ring-1 ring-cream/10 focus:outline-none focus:ring-mall-accent" />
                            <button type="button" onClick={verifyEmailCode} disabled={emailCodeBusy || !emailCode.trim()} className="h-11 rounded-full bg-mall-accent px-5 text-sm font-semibold text-mall-900 disabled:opacity-50">{emailCodeBusy ? "Checking…" : "Verify"}</button>
                          </div>
                        ) : (
                          <button type="button" onClick={sendEmailCode} disabled={emailCodeBusy} className="mt-3 h-11 rounded-full bg-mall-accent px-5 text-sm font-semibold text-mall-900 disabled:opacity-50">{emailCodeBusy ? "Sending…" : "Send verification code"}</button>
                        )}
                        {emailCodeMessage ? <p role="status" className="mt-2 text-xs text-emerald-200">{emailCodeMessage}</p> : null}
                        {emailCodeError ? <p role="alert" className="mt-2 text-xs text-red-300">{emailCodeError}</p> : null}
                      </div>
                    ) : null}

                    {user && storeBalance > 0 && !cashAtZone ? (
                      <div className="mt-5">
                        <label className="block text-sm text-cream/80" htmlFor="use-balance">Use Store Balance <span className="text-cream/50">({money(storeBalance)} available)</span></label>
                        <div className="mt-1.5 flex gap-2">
                          <input id="use-balance" inputMode="numeric" value={balanceInput} onChange={(event) => setBalanceInput(event.target.value.replace(/[^\d.]/g, ""))} placeholder="0" className="h-11 w-36 rounded-xl bg-mall-800 px-3 text-[15px] text-cream ring-1 ring-cream/10 focus:outline-none focus:ring-mall-accent" />
                          <button type="button" onClick={() => setBalanceInput(String(Math.min(storeBalance, total)))} className="h-11 rounded-full px-4 text-sm font-semibold text-mall-accent ring-1 ring-mall-accent/40 hover:bg-mall-accent/10">Use all</button>
                        </div>
                      </div>
                    ) : null}

                    <dl className="mt-5 space-y-2 text-[15px]">
                      <div className="flex justify-between gap-4"><dt className="text-cream/70">Items</dt><dd className="text-cream">{money(subtotal)}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-cream/70">{isPickup ? "Pickup zone" : "Delivery"}</dt><dd className="text-cream">{isPickup ? "Free" : money(deliveryFee)}</dd></div>
                      {balanceApplied > 0 ? <div className="flex justify-between gap-4"><dt className="text-cream/70">Store Balance</dt><dd className="text-emerald-200">− {money(balanceApplied)}</dd></div> : null}
                      <div className="flex items-baseline justify-between gap-4 border-t border-cream/10 pt-3"><dt className="font-semibold text-cream">Total</dt><dd className="font-display text-2xl text-cream">{money(total)}</dd></div>
                    </dl>
                  </section>
                ) : null}

                {step === "pay" ? (
                  <section aria-labelledby="ch-pay" className="mt-8">
                    <h2 id="ch-pay" className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Pay</h2>
                    <dl className="mt-3 space-y-2 text-[15px]">
                      <div className="flex items-baseline justify-between gap-4"><dt className="text-cream/70">Total</dt><dd className="font-display text-2xl text-cream">{money(total)}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-cream/70">{paymentMethod === "cod" && !isPickup ? "Pay the rider" : cashAtZone ? "Pay online now" : "Pay now"}</dt><dd className="text-cream">{money(paymentMethod === "cod" && !isPickup ? amountDue : payNow)}</dd></div>
                      {payAtZone > 0 ? <div className="flex justify-between gap-4 text-sm"><dt className="text-cream/70">Pay at the pickup zone</dt><dd className="text-cream">{money(payAtZone)}</dd></div> : null}
                    </dl>
                    {cashAtZone ? (
                      <p className="mt-5 text-sm leading-relaxed text-cream/70">Nothing to pay online. Pay {money(total)} in cash at the pickup zone when you collect. Your order page shows a collection code to bring with you. We do not hold the item until you collect.</p>
                    ) : storeBalanceCoversTotal ? (
                      <p className="mt-5 text-sm leading-relaxed text-cream/70">Your Store Balance covers this order. Nothing else to pay.</p>
                    ) : methods.length ? (
                      <div role="radiogroup" aria-label="Payment method" className="mt-5 divide-y divide-cream/10 border-y border-cream/10">
                        {methods.map(([value, label, note]) => (
                          <label key={value} className="flex cursor-pointer items-center gap-3 py-3.5">
                            <input type="radio" name="pay-method" checked={paymentMethod === value} onChange={() => setPaymentMethod(value)} className="h-4 w-4 accent-[#1683FF]" />
                            <span className="min-w-0 flex-1"><span className="block text-[15px] text-cream">{label}</span><span className="block text-xs text-cream/60">{note}</span></span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-5 text-sm leading-relaxed text-amber-200">Online payment is not switched on yet.{whatsappNumber ? <> <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="underline">Message us on WhatsApp</a> to pay for this order.</> : " Please contact Azard Stores to pay for this order."}</p>
                    )}
                    <p className="mt-3 text-xs leading-relaxed text-cream/60">You confirm the order here and pay on the next screen. Nothing is charged until you approve it.</p>
                  </section>
                ) : null}

                {error ? <p role="alert" className="mt-6 text-sm text-red-300">{error}</p> : null}
                <div className="mt-8 hidden items-center gap-3 md:flex">
                  {step !== "availability" ? <button type="button" onClick={goBack} className="h-12 rounded-full px-6 text-sm font-semibold text-cream ring-1 ring-cream/15 hover:ring-mall-accent">Back</button> : null}
                  <button type={primaryIsSubmit ? "submit" : "button"} onClick={primaryIsSubmit ? undefined : goNext} disabled={primary.disabled} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-mall-accent text-sm font-semibold text-mall-900 disabled:opacity-50">
                    {primary.label} <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : null}
          </form>
        )}
      </div>

      {request && stepReady ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream/10 bg-mall-900/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            {step !== "availability" ? <button type="button" onClick={goBack} aria-label="Back" className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-cream ring-1 ring-cream/15"><ArrowLeft size={17} aria-hidden="true" /></button> : null}
            <div className="shrink-0"><p className="text-xs text-cream/60">Total</p><p className="font-display text-xl leading-tight text-cream">{money(total)}</p></div>
            <button type={primaryIsSubmit ? "submit" : "button"} form={primaryIsSubmit ? "order-form" : undefined} onClick={primaryIsSubmit ? undefined : goNext} disabled={primary.disabled} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-mall-accent px-4 text-sm font-semibold text-mall-900 disabled:opacity-50">
              {primary.label}
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
