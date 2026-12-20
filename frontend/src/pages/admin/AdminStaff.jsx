import { useEffect, useState } from "react";
import api from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminLoadError from "../../components/AdminLoadError";

const LEVEL_NOTES = {
  owner: "Everything, including staff and settings",
  manager: "Everything except staff and payment settings",
  orders: "Orders, pickup, delivery and customers. No profit or costs",
  stock: "Products, stock, purchase orders and suppliers. No customer money",
};
const ACTION_TEXT = {
  staff_added: "added staff", staff_removed: "removed staff", staff_level_changed: "changed a level",
  store_balance_added: "added Store Balance", store_balance_deducted: "deducted Store Balance",
};

export default function AdminStaff() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [levels, setLevels] = useState([]);
  const [audit, setAudit] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [identifier, setIdentifier] = useState("");
  const [newLevel, setNewLevel] = useState("orders");

  useEffect(() => {
    setLoading(true); setLoadError("");
    Promise.all([api.get("/staff"), api.get("/staff/audit")])
      .then(([list, log]) => { setStaff(list.data.staff); setLevels(list.data.levels); setAudit(log.data); })
      .catch(() => setLoadError("Staff could not be loaded."))
      .finally(() => setLoading(false));
  }, [attempt]);

  async function run(request, success) {
    setError(""); setMessage("");
    try { await request(); setMessage(success); setAttempt((n) => n + 1); }
    catch (err) { setError(err.response?.data?.message || "That didn't work. Please try again."); }
  }

  if (loading) return <div className="flex justify-center py-16"><div className="h-5 w-5 animate-spin rounded-full border-2 border-mall-accent/30 border-t-mall-accent" /></div>;
  if (loadError) return <AdminLoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />;

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl text-cream mb-1">Staff</h1>
      <p className="mb-6 text-sm text-cream/60">Choose what each person can see and do. Changes sign them out so the new level applies straight away.</p>
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      {message && <p role="status" className="mb-4 text-sm text-emerald-300">{message}</p>}

      <div className="divide-y divide-cream/8 rounded-2xl border border-cream/10 mb-6">
        {staff.map((member) => {
          const isMe = String(member.id) === String(user?.id);
          return (
            <div key={member.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-cream">{member.name}{isMe ? " (you)" : ""}</p>
                <p className="truncate text-xs text-cream/50">{member.email || member.phone}</p>
              </div>
              {isMe ? <p className="text-sm text-cream/70">{member.levelLabel}</p> : (
                <div className="flex items-center gap-2">
                  <select aria-label={`Level for ${member.name}`} value={member.level}
                    onChange={(e) => run(() => api.put(`/staff/${member.id}`, { level: e.target.value }), "Level changed.")}
                    className="min-h-11 rounded-lg bg-mall-800 px-2 text-sm text-cream sm:min-h-0 sm:py-1.5">
                    {levels.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
                  </select>
                  <button type="button" onClick={() => window.confirm(`Remove ${member.name}'s staff access?`) && run(() => api.delete(`/staff/${member.id}`), "Staff access removed.")}
                    className="min-h-11 px-2 text-xs text-red-300 hover:text-red-200 sm:min-h-0">Remove</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); run(() => api.post("/staff", { identifier: identifier.trim(), level: newLevel }).then(() => setIdentifier("")), "Staff member added."); }}
        className="mb-8 rounded-2xl border border-cream/10 p-4 space-y-3">
        <p className="font-mono-tag text-[10px] uppercase tracking-widest text-mall-orange">Add staff</p>
        <p className="text-xs text-cream/60">They need an Azard Stores account with a verified email first. Enter their email or phone number.</p>
        <input aria-label="Email or phone" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="email or 07XX XXX XXX"
          className="min-h-11 w-full rounded-lg bg-mall-800 px-3 text-sm text-cream outline-none focus:ring-1 focus:ring-mall-accent" />
        <select aria-label="Level" value={newLevel} onChange={(e) => setNewLevel(e.target.value)} className="min-h-11 w-full rounded-lg bg-mall-800 px-3 text-sm text-cream">
          {levels.map((l) => <option key={l.key} value={l.key}>{l.label}: {LEVEL_NOTES[l.key]}</option>)}
        </select>
        <button type="submit" disabled={!identifier.trim()} className="min-h-11 rounded-lg bg-mall-accent px-4 text-sm font-semibold text-mall-900 disabled:opacity-50">Add staff member</button>
      </form>

      <p className="mb-3 font-mono-tag text-[10px] uppercase tracking-widest text-mall-orange">Recent changes</p>
      {audit.length === 0 ? <p className="text-sm text-cream/40">Nothing yet.</p> : (
        <ul className="divide-y divide-cream/8 text-sm">
          {audit.map((entry) => (
            <li key={entry.id} className="py-2.5 text-cream/70">
              <span className="text-cream">{entry.actor}</span> {ACTION_TEXT[entry.action] || entry.action}{entry.target ? ` for ${entry.target}` : ""}
              {entry.detail?.amount ? `: KSh ${Number(entry.detail.amount).toLocaleString()}` : ""}
              {entry.reason ? <span className="block text-xs text-cream/50">Reason: {entry.reason}</span> : null}
              <span className="block text-xs text-cream/35">{new Date(entry.createdAt).toLocaleString("en-KE")}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
