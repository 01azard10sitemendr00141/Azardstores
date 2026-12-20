import { useEffect, useState } from "react";

export const PRICE_RANGES = [
  { label: "Under 5,000", min: "", max: "5000" },
  { label: "5,000 – 20,000", min: "5000", max: "20000" },
  { label: "20,000 – 50,000", min: "20000", max: "50000" },
  { label: "Over 50,000", min: "50000", max: "" },
];

const digits = (v) => String(v).replace(/[^\d]/g, "").slice(0, 9);

// Quick ranges plus your own Min and Max. onChange(min, max) gets digit strings ("" = no limit).
export default function PriceFilter({ min, max, onChange }) {
  const [minDraft, setMinDraft] = useState(min);
  const [maxDraft, setMaxDraft] = useState(max);
  useEffect(() => { setMinDraft(min); setMaxDraft(max); }, [min, max]);

  function apply(nextMin = minDraft, nextMax = maxDraft) {
    let lo = digits(nextMin);
    let hi = digits(nextMax);
    if (lo && hi && Number(lo) > Number(hi)) [lo, hi] = [hi, lo];
    onChange(lo, hi);
  }

  const box = "w-24 rounded-full border border-cream/10 bg-mall-800 px-3 py-2 text-sm text-cream placeholder-cream/30 outline-none focus:border-mall-accent";
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {PRICE_RANGES.map((r) => {
          const active = min === r.min && max === r.max;
          return (
            <button key={r.label} type="button" aria-pressed={active} onClick={() => (active ? apply("", "") : apply(r.min, r.max))}
              className={`rounded-full border px-3 py-1.5 font-mono-tag text-[10px] uppercase transition ${active ? "border-mall-accent bg-mall-accent font-semibold text-mall-900" : "border-cream/10 bg-mall-800 text-cream/60 hover:border-mall-accent hover:text-cream"}`}>
              {r.label}
            </button>
          );
        })}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); apply(); }} className="mt-3 flex items-center gap-2">
        <input aria-label="Lowest price" inputMode="numeric" value={minDraft} onChange={(e) => setMinDraft(e.target.value)} placeholder="Min" className={box} />
        <span aria-hidden="true" className="text-cream/30">to</span>
        <input aria-label="Highest price" inputMode="numeric" value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} placeholder="Max" className={box} />
        <button type="submit" className="rounded-full bg-mall-accent px-4 py-2 text-sm font-semibold text-mall-900">Apply</button>
      </form>
    </div>
  );
}
