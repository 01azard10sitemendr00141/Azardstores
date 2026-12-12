import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import AuthLayout from "../components/AuthLayout";
import AuthInput from "../components/AuthInput";
import PhonePrefix from "../components/PhonePrefix";
import PasswordToggle from "../components/PasswordToggle";
import GoogleButton from "../components/GoogleButton";

export default function Login() {
  const { login } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const goAfterLogin = useCallback((user) => {
    if (location.state?.from && location.state.from.pathname !== "/login") {
      const { pathname, search, hash } = location.state.from;
      navigate(pathname.startsWith("/admin") && user?.role !== "admin"
        ? "/dashboard"
        : `${pathname}${search || ""}${hash || ""}`, { replace: true });
    } else if (user?.role === "admin") navigate("/admin");
    else navigate("/");
  }, [location.state, navigate]);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password.trim()) { setError("Enter your phone or email and your password."); return; }
    setLoading(true);
    try {
      goAfterLogin(await login(identifier.trim(), password));
    } catch (err) {
      const status = err.response?.status;
      if (status === 429) {
        setError("Too many attempts. Try again in a few minutes, or reset your password.");
      } else if (status === 401) {
        // Deliberately the same message for a wrong password and an unknown account.
        setError("That phone, email or password is not right. Try again, or reset your password.");
      } else if (axios.isAxiosError(err) && !err.response) {
        setError("Can't reach Azard Stores. Check your connection and try again.");
      } else {
        setError(err.response?.data?.message || "Log in is unavailable right now. Try again shortly.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      image="https://images.unsplash.com/photo-1567401893414-76b7b1e5a7a5?w=1600&auto=format&fit=crop"
      quote="Everything you need. One address."
      subquote="Hundreds of brands, one cart, delivered fast, day or night."
    >
      <h1 className="font-display text-3xl mb-6">Log in</h1>

      <GoogleButton onSignedIn={goAfterLogin} />

      <form onSubmit={handleLogin} noValidate>
        <AuthInput
          label="Phone or email" id="login-identifier" name="username" autoComplete="username" type="text" inputMode="email"
          value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="07XX XXX XXX or you@example.com"
          prefix={<PhonePrefix value={identifier} />}
        />
        <AuthInput
          label="Password" id="login-password" name="password" autoComplete="current-password"
          type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
          suffix={<PasswordToggle shown={showPw} onToggle={() => setShowPw((s) => !s)} />}
        />
        <div className="flex justify-end -mt-1 mb-5">
          <Link to="/forgot-password" className="text-sm text-cream/70 hover:text-mall-accent transition">Forgot password?</Link>
        </div>

        {error ? (
          <div role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
            <p>{error}</p>
            {settings.whatsappNumber ? (
              <a href={`https://wa.me/${settings.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block underline">Need help? WhatsApp us</a>
            ) : null}
          </div>
        ) : null}

        <button type="submit" disabled={loading} className="w-full h-12 rounded-xl bg-mall-accent text-mall-900 font-semibold hover:bg-mall-accentDark transition disabled:opacity-60">
          {loading ? "Logging in…" : "Log in"}
        </button>
      </form>

      <p className="text-center text-cream/70 text-sm mt-6">
        New here?{" "}
        <Link to="/signup" className="text-mall-accent font-semibold hover:underline">Create account</Link>
      </p>
      <p className="text-center mt-4">
        <Link to="/track-order" className="text-xs text-cream/50 hover:text-cream/80 transition">Track your order</Link>
      </p>
    </AuthLayout>
  );
}
