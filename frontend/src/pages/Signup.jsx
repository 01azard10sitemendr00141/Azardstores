import { useCallback, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "../components/AuthLayout";
import AuthInput from "../components/AuthInput";
import PhonePrefix from "../components/PhonePrefix";
import PasswordToggle from "../components/PasswordToggle";
import GoogleButton from "../components/GoogleButton";
import { isValidPassword, PASSWORD_MIN_CHARACTERS } from "../utils/passwordPolicy";

// 0 = empty, 1 = too short, 2-4 = longer and mixed.
function passwordLevel(value) {
  const length = Array.from(value).length;
  if (!length) return 0;
  if (length < PASSWORD_MIN_CHARACTERS) return 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) return 4;
  if (/\d/.test(value)) return 3;
  return 2;
}

const LEVEL_LABEL = ["", "Too short", "OK", "Good", "Strong"];

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const claimOrderId = state?.claimOrderId || null;
  const goToAccount = useCallback((user) => navigate(user?.role === "admin" ? "/admin" : "/"), [navigate]);
  const [name, setName] = useState(state?.prefillName || "");
  const [identifier, setIdentifier] = useState(state?.prefillEmail || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const level = passwordLevel(password);

  async function handleSignup(e) {
    e.preventDefault();
    setError("");
    if (!name.trim() || !identifier.trim() || !password.trim()) { setError("Fill in your name, phone or email, and a password."); return; }
    if (!isValidPassword(password)) { setError(`Use a password with at least ${PASSWORD_MIN_CHARACTERS} characters.`); return; }
    if (password !== confirm) { setError("The two passwords don't match. Check them and try again."); return; }
    setLoading(true);
    try {
      await signup(name, identifier.trim(), password, claimOrderId);
      navigate("/");
    } catch (err) {
      setError(err.response?.data?.message || "Could not create your account. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      image="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600&auto=format&fit=crop"
      quote="The standard has changed."
      subquote="Every brand you want, one cart, zero hassle. Join in seconds."
    >
      <h1 className="font-display text-3xl mb-2">Create account</h1>
      <p className="text-sm text-cream/60 mb-6">
        {claimOrderId
          ? "Use the email from your order. We link your guest orders once you verify it."
          : "Browse and request items straight away. Verify your email before you pay."}
      </p>

      <GoogleButton onSignedIn={goToAccount} />

      <form onSubmit={handleSignup} noValidate>
        <AuthInput label="Full name" id="signup-name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <AuthInput
          label="Phone or email" id="signup-identifier" name="username" autoComplete="username" type="text" inputMode="email"
          value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="07XX XXX XXX or you@example.com"
          prefix={<PhonePrefix value={identifier} />}
        />
        <AuthInput
          label="Password" id="signup-password" name="new-password" autoComplete="new-password"
          type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
          placeholder={`At least ${PASSWORD_MIN_CHARACTERS} characters`} maxLength={72}
          suffix={<PasswordToggle shown={showPw} onToggle={() => setShowPw((s) => !s)} />}
          hint={
            <div className="mt-2 flex items-center gap-2" aria-live="polite">
              <div className="flex flex-1 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => <span key={n} className={`h-1 flex-1 rounded-full ${level >= n ? (level === 1 ? "bg-red-400" : "bg-mall-accent") : "bg-cream/15"}`} />)}
              </div>
              <span className="w-16 text-right text-xs text-cream/60">{LEVEL_LABEL[level]}</span>
            </div>
          }
        />

        <AuthInput
          label="Confirm password" id="signup-confirm" name="confirm-password" autoComplete="new-password"
          type={showPw ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" maxLength={72}
          suffix={<PasswordToggle shown={showPw} onToggle={() => setShowPw((s) => !s)} />}
          hint={confirm && password !== confirm ? <p className="mt-1.5 text-xs text-red-300">The passwords don't match yet.</p> : null}
        />

        {error ? <p role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}

        <button type="submit" disabled={loading} className="w-full h-12 rounded-xl bg-mall-accent text-mall-900 font-semibold hover:bg-mall-accentDark transition disabled:opacity-60">
          {loading ? "Creating account…" : "Create account"}
        </button>
        <p className="mt-3 text-center text-xs text-cream/50">
          By continuing you agree to our <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </form>

      <p className="text-center text-cream/70 text-sm mt-6">
        Already have an account?{" "}
        <Link to="/login" className="text-mall-accent font-semibold hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}
