import { useEffect } from "react";
import { X } from "lucide-react";

// Filters in a panel: slides up from the bottom on a phone, a centred dialog on bigger screens.
export default function FilterSheet({ open, title = "Filters", onClose, onClear, resultLabel, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <button type="button" aria-label="Close filters" onClick={onClose} className="absolute inset-0 bg-mall-900/70 backdrop-blur-sm" />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative flex max-h-[88vh] w-full flex-col rounded-t-3xl border border-cream/10 bg-mall-800 shadow-2xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="font-display text-xl text-cream">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-cream/60 hover:bg-mall-700 hover:text-cream"><X size={18} aria-hidden="true" /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-4">{children}</div>
        <div className="flex items-center gap-3 border-t border-cream/10 px-5 py-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          {onClear ? <button type="button" onClick={onClear} className="text-sm text-cream/60 hover:text-cream">Clear all</button> : null}
          <button type="button" onClick={onClose} className="ml-auto rounded-full bg-mall-accent px-6 py-2.5 text-sm font-semibold text-mall-900">{resultLabel || "Done"}</button>
        </div>
      </div>
    </div>
  );
}
