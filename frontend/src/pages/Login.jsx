import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { ShoppingBag } from "lucide-react";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import AuthLayout from "../components/AuthLayout";
import AuthInput from "../components/AuthInput";
import PhonePrefix from "../components/PhonePrefix";
import PasswordToggle from "../components/PasswordToggle";
import GoogleButton from "../components/GoogleButton";
import { isValidPassword } from "../utils/passwordPolicy";

// Email or phone first. The server then says what comes next:
//   password  - a finished account asks for its password
//   setup     - an account made from a request but never finished: emailed code, then choose a password
//   new       - no account yet: go to sign-up with the contact filled in
export default function Login() {
  const { login, startSession } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState("identify");
  const [identifier, setIdentifier] = useState(location.state?.identifier || "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [setup, setSetup] = useState({ maskedEmail: "", canEmailCode: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const goAfterLogin = useCallback((user) => {
    const from = location.state?.from;
    if (from && typeof from === "object" && from.pathname && from.pathname !== "/login") {
      const { pathname, search, hash } = from;
      navigate(pathname.startsWith("/admin") && user?.role !== "admin"
        ? "/dashboard"
        : `${pathname}${search || ""}${hash || ""}`, { replace: true });
    } else if (user?.role === "admin") navigate("/admin");
    else navigate("/");
  }, [location.state, navigate]);

  function explain(err, fallback) {
    const status = err.response?.status;
    if (status === 429) return err.response?.data?.message || "Too many attempts. Try again in a few minutes.";
    if (axios.isAxiosError(err) && !err.response) return "Can't reach Azard Stores. Check your connection and try again.";
    return err.response?.data?.message || fallback;
  }

  async function sendCode() {
    setError("");
    try {
      const response = await api.post("/auth/setup-account/send", { identifier: identifier.trim() });
      setNotice(`We sent a 6-digit code to ${response.data.maskedEmail || setup.maskedEmail || "your email"}. It lasts 10 minutes.`);
    } catch (err) {
      setNotice("");
      setError(explain(err, "We couldn't send your code. Try again shortly."));
    }
  }

  async function handleContinue(e) {
    e.preventDefault();
    setError("");
    if (!identifier.trim()) { setError("Enter your email or phone number."); return; }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/identify", { identifier: identifier.trim() });
      if (data.state === "new") {
        navigate("/signup", { state: { prefillEmail: identifier.trim(), from: location.state?.from } });
        return;
      }
      if (data.state === "setup") {
        setSetup({ maskedEmail: data.maskedEmail, canEmailCode: data.canEmailCode });
        setStep("setup");
        if (data.canEmailCode) await sendCode();
        return;
      }
      setStep("password");
    } catch (err) {
      setError(explain(err, "Something went wrong. Try again shortly."));
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    if (!password.trim()) { setError("Enter your password."); return; }
    setLoading(true);
    try {
      goAfterLogin(await login(identifier.trim(), password));
    } catch (err) {
      setError(err.response?.status === 401 ? "That password is not right. Try again, or reset your password." : explain(err, "Log in is unavailable right now. Try again shortly."));
    } finally {
      setLoading(false);
    }
  }

  async function handleSetup(e) {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(code.trim())) { setError("Enter the 6-digit code from your email."); return; }
    if (!isValidPassword(password)) { setError("Choose a password with at least 8 characters."); return; }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/setup-account/verify", { identifier: identifier.trim(), code: code.trim(), password });
      const user = startSession(data.token, data.user);
      goAfterLogin(user);
    } catch (err) {
      setError(explain(err, "That code could not be verified."));
    } finally {
      setLoading(false);
    }
  }

  function back() {
    setStep("identify");
    setPassword("");
    setCode("");
    setError("");
    setNotice("");
  }

  useEffect(() => { setError(""); }, [step]);

  const identifierChip = (
    <div className="mb-5 flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0 truncate text-cream/80">{identifier.trim()}</span>
      <button type="button" onClick={back} className="shrink-0 text-mall-accent hover:underline">Change</button>
    </div>
  );

  const errorBox = error ? (
    <div role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
      <p>{error}</p>
      {settings.whatsappNumber ? (
        <a href={`https://wa.me/${settings.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block underline">Need help? WhatsApp us</a>
      ) : null}
    </div>
  ) : null;

  const primary = "w-full h-12 rounded-xl bg-mall-accent text-mall-900 font-semibold hover:bg-mall-accentDark transition disabled:opacity-60";

  return (
    <AuthLayout
      image="https://images.unsplash.com/photo-1567401893414-76b7b1e5a7a5?w=1600&auto=format&fit=crop"
      quote="Everything you need. One address."
      subquote="Hundreds of brands, one cart, delivered fast, day or night."
    >
      {step === "identify" ? (
        <>
          <h1 className="font-display text-3xl mb-6">Log in</h1>
          <GoogleButton onSignedIn={goAfterLogin} />
          <form onSubmit={handleContinue} noValidate>
            <AuthInput
              label="Email or phone" id="login-identifier" name="username" autoComplete="username" type="text" inputMode="email"
              value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="you@example.com or 07XX XXX XXX"
              prefix={<PhonePrefix value={identifier} />}
            />
            {errorBox}
            <button type="submit" disabled={loading} className={primary}>{loading ? "Checking…" : "Continue"}</button>
          </form>
        </>
      ) : null}

      {step === "password" ? (
        <>
          <h1 className="font-display text-3xl mb-4">Log in</h1>
          {identifierChip}
          <form onSubmit={handleLogin} noValidate>
            <AuthInput
              label="Password" id="login-password" name="password" autoComplete="current-password"
              type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
              suffix={<PasswordToggle shown={showPw} onToggle={() => setShowPw((s) => !s)} />}
            />
            <div className="flex justify-end -mt-1 mb-5">
              <Link to="/forgot-password" className="text-sm text-cream/70 hover:text-mall-accent transition">Forgot password?</Link>
            </div>
            {errorBox}
            <button type="submit" disabled={loading} className={primary}>{loading ? "Logging in…" : "Log in"}</button>
          </form>
        </>
      ) : null}

      {step === "setup" ? (
        <>
          <h1 className="font-display text-3xl mb-2">Finish your account</h1>
          <p className="mb-4 text-sm leading-relaxed text-cream/70">You started an order and we made an account for you. Confirm it is yours, then choose a password.</p>
          {identifierChip}
          {setup.canEmailCode ? (
            <form onSubmit={handleSetup} noValidate>
              {notice ? <p role="status" className="mb-4 text-sm text-emerald-200">{notice}</p> : null}
              <AuthInput
                label="6-digit code" id="setup-code" name="one-time-code" autoComplete="one-time-code" type="text" inputMode="numeric"
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" maxLength={6}
              />
              <AuthInput
                label="Choose a password" id="setup-password" name="new-password" autoComplete="new-password"
                type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" maxLength={72}
                suffix={<PasswordToggle shown={showPw} onToggle={() => setShowPw((s) => !s)} />}
                hint={<p className={`-mt-2 mb-4 text-xs ${password.length >= 8 ? "text-emerald-300" : "text-cream/55"}`}>{password.length >= 8 ? "Long enough." : `Use at least 8 characters (${password.length} so far).`}</p>}
              />
              {errorBox}
              <button type="submit" disabled={loading} className={primary}>{loading ? "Saving…" : "Save password and continue"}</button>
              <button type="button" onClick={sendCode} className="mt-3 w-full text-center text-sm text-cream/70 hover:text-mall-accent">Send another code</button>
            </form>
          ) : (
            <>
              {errorBox}
              <p className="text-sm leading-relaxed text-cream/70">We can't email a code for this account right now.{settings.whatsappNumber ? <> <a href={`https://wa.me/${settings.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="text-mall-accent underline">Message us on WhatsApp</a> and we will help you finish it.</> : " Please contact Azard Stores and we will help you finish it."}</p>
            </>
          )}
        </>
      ) : null}
      {step !== "setup" ? (
        <>
          <p className="text-center text-cream/70 text-sm mt-6">
            New here?{" "}
            <Link to="/signup" className="text-mall-accent font-semibold hover:underline">Create account</Link>
          </p>
          <p className="text-center mt-4">
            <Link to="/track-order" className="text-xs text-cream/50 hover:text-cream/80 transition">Track your order</Link>
          </p>
        </>
      ) : null}
      <div className="mt-5 pt-4 border-t border-cream/10">
        <Link to="/directory" className="flex items-center justify-center gap-2 text-cream/40 hover:text-cream/70 transition text-xs">
          <ShoppingBag size={12} /> Continue browsing without an account
        </Link>
      </div>
    </AuthLayout>
  );
}
