import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AccountSetupPanel from "../components/AccountSetupPanel";

// Full-screen step right after a first request: choose a password, then confirm the email code.
export default function AccountSetup() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const orderId = new URLSearchParams(location.search).get("o") || location.state?.orderId || "";
  const orderHref = orderId ? `/dashboard?o=${orderId}#orders` : "/dashboard#orders";

  if (loading) return <main className="min-h-[60vh] bg-mall-900" />;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.accountSetupStage || user.accountSetupStage === "complete") return <Navigate to={orderHref} replace />;

  return (
    <main className="min-h-screen bg-mall-900 px-5 py-8">
      <div className="mx-auto max-w-md">
        <p className="font-mono-tag text-[10px] uppercase tracking-widest text-mall-accent">Request sent</p>
        <h1 className="mt-2 font-display text-3xl text-cream">One last step</h1>
        <p className="mt-2 text-sm leading-relaxed text-cream/70">We made an account for you so you can follow this order and pay when it is ready. We never email passwords: you choose your own.</p>
        <AccountSetupPanel />
      </div>
    </main>
  );
}
