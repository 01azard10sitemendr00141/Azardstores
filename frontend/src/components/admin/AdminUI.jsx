// Shared building blocks so every admin screen looks and behaves the same.

export function PageHeader({ eyebrow = "Admin", title, meta, actions }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-cream/10 pb-4">
      <div className="min-w-0">
        <p className="font-mono-tag text-[10px] uppercase tracking-[0.16em] text-mall-accent">{eyebrow}</p>
        <h1 className="mt-1 font-display text-[28px] leading-none text-cream">{title}</h1>
        {meta ? <p className="mt-1.5 text-xs text-cream/55">{meta}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

// items: [{ value, label, count? }]
export function FilterPills({ items, value, onChange, label = "Filters" }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
      {items.map((item) => {
        const on = value === item.value;
        return (
          <button key={item.value || "all"} type="button" role="tab" aria-selected={on} onClick={() => onChange(item.value)} className={`h-9 shrink-0 rounded-full border px-4 text-[13px] font-semibold ${on ? "border-cream bg-cream text-mall-900" : "border-cream/15 text-cream"}`}>
            {item.label}
            {item.count !== undefined ? <span className="ml-1.5 opacity-70">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyNote({ children }) {
  return <p className="py-14 text-center text-sm text-cream/55">{children}</p>;
}
