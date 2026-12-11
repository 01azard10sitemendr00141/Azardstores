import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShoppingBag, Mail, CheckCircle, MessageCircle } from "lucide-react";
import api from "../api/client";
import AuthLayout from "../components/AuthLayout";
import AuthInput from "../components/AuthInput";

const POLL_MS = 3000;

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  // WhatsApp flow (phone numbers): { requestId, whatsappLink }
  const [whatsapp, setWhatsapp] = useState(null);
  // SMS flow (used when WhatsApp is not connected): { requestId }
  const [sms, setSms] = useState(null);
  const [smsCode, setSmsCode] = useState("");
  const timer = useRef(null);

  // While the customer sends the WhatsApp message, check for approval and
  // move on to "set a new password" as soon as it arrives.
  useEffect(() => {
    if (!whatsapp) return undefined;
    let stopped = false;
    async function check() {
      try {
        const res = await api.get("/auth/reset-status", { params: { requestId: whatsapp.requestId } });
        if (stopped) return;
        if (res.data.status === "approved" && res.data.token) {
          navigate(`/reset-password?token=${encodeURIComponent(res.data.token)}`, { replace: true });
          return;
        }
        if (res.data.status === "expired") {
          setWhatsapp(null);
          setError("That took too long, or the number didn't match an account. Please try again.");
          return;
        }
      } catch (err) {
        if (stopped) return;
        if (err.response?.status === 429) { /* slow down, keep polling */ }
        else if (err.response?.status === 400) { setWhatsapp(null); setError("Something went wrong. Please try again."); return; }
      }
      timer.current = setTimeout(check, POLL_MS);
    }
    timer.current = setTimeout(check, POLL_MS);
    return () => { stopped = true; clearTimeout(timer.current); };
  }, [whatsapp, navigate]);

  async function handleSmsCode(e) {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(smsCode.trim())) { setError("Enter the 6-digit code"); return; }
    setLoading(true);
    try {
      const res = await api.post("/auth/reset-by-code", { requestId: sms.requestId, code: smsCode.trim() });
      navigate(`/reset-password?token=${encodeURIComponent(res.data.token)}`, { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "That code is wrong or has expired.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!identifier.trim()) { setError("Please enter your phone or email"); return; }
    setLoading(true);
    try {
      const res = await api.post("/auth/forgot-password", { identifier: identifier.trim() });
      if (res.data.method === "whatsapp") {
        setWhatsapp({ requestId: res.data.requestId, whatsappLink: res.data.whatsappLink });
      } else if (res.data.method === "sms") {
        setMessage(res.data.message);
        setSms({ requestId: res.data.requestId });
      } else {
        setMessage(res.data.message || "Check your inbox for a reset link.");
        setSent(true);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      image="https://images.unsplash.com/photo-1567401893414-76b7b1e5a7a5?w=1600&auto=format&fit=crop"
      quote="Locked out happens to the best of us."
      subquote="Enter your phone or email and we'll get you back into your Azard Stores account."
    >
      <p className="font-mono-tag text-[10px] uppercase text-mall-orange tracking-widest mb-2">Account recovery</p>
      <h1 className="font-display text-2xl sm:text-3xl text-cream mb-6">Reset your password</h1>

      {sms ? (
        <form onSubmit={handleSmsCode} className="mb-5">
          <p className="text-cream/70 text-sm leading-relaxed mb-4">{message}</p>
          <AuthInput id="forgot-sms-code" name="one-time-code" autoComplete="one-time-code" label="6-digit code" type="text" inputMode="numeric" maxLength={6}
            value={smsCode} onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" />
          {error && <p role="alert" className="text-red-400 text-xs mb-4 mt-1">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-mall-accent text-mall-900 font-semibold py-3.5 rounded-xl hover:bg-mall-accentDark transition disabled:opacity-50 text-sm">
            {loading ? "Checking..." : "Continue"} {!loading && <ArrowRight size={14} />}
          </button>
        </form>
      ) : whatsapp ? (
        <div className="mb-5">
          <p className="text-cream/70 text-sm leading-relaxed mb-4">
            Tap the button, then press <strong>Send</strong> in WhatsApp. The message is ready for you. We'll move on as soon as it arrives.
          </p>
          <a href={whatsapp.whatsappLink} target="_blank" rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 bg-mall-accent text-mall-900 font-semibold py-3.5 rounded-xl hover:bg-mall-accentDark transition text-sm mb-3">
            <MessageCircle size={14} /> Open WhatsApp
          </a>
          <p role="status" className="text-cream/40 text-xs text-center">Waiting for your message…</p>
        </div>
      ) : sent ? (
        <div className="flex items-start gap-3 bg-emerald-400/10 border border-emerald-400/20 rounded-xl p-4 mb-5">
          <CheckCircle size={16} className="text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-cream/70 text-sm leading-relaxed">{message}</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <AuthInput
            id="forgot-identifier"
            name="username"
            autoComplete="username"
            label="Phone or email"
            type="text"
            inputMode="email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="07XX XXX XXX or you@example.com"
            suffix={<Mail size={14} className="text-cream/30 shrink-0" />}
          />
          {error && <p role="alert" className="text-red-400 text-xs mb-4 mt-1">{error}</p>}
          <button type="submit" disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-mall-accent text-mall-900 font-semibold py-3.5 rounded-xl hover:bg-mall-accentDark transition disabled:opacity-50 text-sm mb-5">
            {loading ? "Please wait..." : "Continue"}
            {!loading && <ArrowRight size={14} />}
          </button>
        </form>
      )}

      <p className="text-center text-cream/30 text-sm mb-5">
        Remembered it after all?{" "}
        <Link to="/login" className="text-mall-accent hover:underline font-medium">Log in</Link>
      </p>

      <div className="pt-4 border-t border-cream/10">
        <Link to="/directory" className="flex items-center justify-center gap-2 text-cream/25 hover:text-cream/50 transition text-xs">
          <ShoppingBag size={12} /> Continue browsing without an account
        </Link>
      </div>
    </AuthLayout>
  );
}
