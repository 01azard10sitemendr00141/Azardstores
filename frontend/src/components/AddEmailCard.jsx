import { useState } from "react";
import { Mail, Send } from "lucide-react";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

// Shown to customers who joined with a phone number and have no email yet.
// Adding one sends a verification link; the email must be verified before paying.
export default function AddEmailCard({ className = "" }) {
  const { updateCurrentUser } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!email.trim()) { setError("Enter your email address"); return; }
    setBusy(true);
    try {
      const res = await api.post("/auth/add-email", { email: email.trim() });
      setSent(true);
      updateCurrentUser(res.data.user);
    } catch (err) {
      setError(err.response?.data?.message || "Could not add this email. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`rounded-xl bg-mall-800/70 p-3.5 ${className}`}>
      <div className="flex items-start gap-2.5 mb-3">
        <Mail size={15} className="text-mall-accent shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-cream text-sm font-medium">Add your email</p>
          <p className="text-cream/75 text-xs mt-0.5">We need a verified email before you can pay. We'll send you a link.</p>
        </div>
      </div>
      <div className="flex gap-2">
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-label="Email address"
          maxLength={254}
          className="min-h-11 min-w-0 flex-1 rounded-lg bg-mall-700 px-3 py-2.5 text-sm text-cream outline-none focus:ring-1 focus:ring-mall-accent"
        />
        <button type="submit" disabled={busy || sent} className="min-h-11 flex items-center gap-2 rounded-lg bg-mall-accent px-3 text-xs font-semibold text-mall-900 disabled:opacity-50">
          <Send size={13} /> {busy ? "Sending..." : "Send link"}
        </button>
      </div>
      {error && <p role="alert" className="text-red-400 text-xs mt-2">{error}</p>}
    </form>
  );
}
