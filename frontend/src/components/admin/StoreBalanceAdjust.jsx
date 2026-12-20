import { useState } from "react";
import api from "../../api/client";
import { useAuth } from "../../context/AuthContext";

// Owner and Manager only. Every change needs a reason and is recorded with
// who made it, so Store Balance can always be explained to a customer.
export default function StoreBalanceAdjust({ customerId, balance, onChanged }) {
  const { user } = useAuth();
  const [type, setType] = useState("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const current = Number(balance || 0);
  const canAdjust = user?.permissions?.includes("balance");

  async function submit(event) {
    event.preventDefault();
    setError(""); setDone("");
    const value = Number(amount);
    if (!(value > 0)) { setError("Enter an amount"); return; }
    if (reason.trim().length < 8) { setError("Write the reason (at least 8 characters)"); return; }
    if (!window.confirm(`${type === "add" ? "Add" : "Deduct"} KSh ${value.toLocaleString()} ${type === "add" ? "to" : "from"} this customer's Store Balance?\n\nReason: ${reason.trim()}\n\nThis is recorded under your name.`)) return;
    setBusy(true);
    try {
      const res = await api.post(`/auth/admin/users/${customerId}/store-balance`, { type, amount: value, reason: reason.trim() });
      onChanged(res.data.storeBalance);
      setAmount(""); setReason("");
      setDone("Saved and recorded.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not save this change. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border border-cream/10 rounded-2xl p-5 mb-6">
      <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest mb-0.5">Store Balance</p>
      <p className="font-display text-xl text-cream">KSh {current.toLocaleString()}</p>
      {canAdjust ? (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div role="group" aria-label="Add or deduct" className="grid grid-cols-2 gap-2">
            {[["add", "Add"], ["deduct", "Deduct"]].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}
                className={`min-h-11 rounded-xl border text-sm ${type === value ? "border-mall-orange bg-mall-orange/10 text-cream" : "border-cream/20 text-cream/70"}`}>{label}</button>
            ))}
          </div>
          <label className="block text-xs text-cream/70" htmlFor="balance-amount">Amount (KSh)</label>
          <input id="balance-amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="min-h-11 w-full rounded-lg bg-mall-800 px-3 text-sm text-cream outline-none focus:ring-1 focus:ring-mall-accent" />
          <label className="block text-xs text-cream/70" htmlFor="balance-reason">Reason (required)</label>
          <textarea id="balance-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg bg-mall-800 px-3 py-2 text-sm text-cream outline-none focus:ring-1 focus:ring-mall-accent" />
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          {done && <p role="status" className="text-xs text-emerald-300">{done}</p>}
          <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-mall-accent px-4 text-sm font-semibold text-mall-900 disabled:opacity-50">{busy ? "Saving..." : "Save change"}</button>
        </form>
      ) : (
        <p className="mt-2 text-xs text-cream/45">Only an Owner or Manager can change a customer's Store Balance.</p>
      )}
    </div>
  );
}
