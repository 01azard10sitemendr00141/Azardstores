import { Suspense, lazy } from "react";
import { Plus, X } from "lucide-react";
import api from "../../api/client";

// The editor (and its library) loads only when an admin opens a product form.
const RichTextEditor = lazy(() => import("./RichTextEditor"));

const input = "w-full min-h-11 sm:min-h-0 bg-mall-800 border border-cream/10 rounded-xl px-3 py-2.5 text-cream text-sm placeholder-cream/40 outline-none focus:border-mall-accent transition";
const label = "font-mono-tag text-[10px] uppercase text-cream/65 tracking-widest block mb-1.5";

function RemoveButton({ onClick, what }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Remove ${what}`} className="flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-mall-800 text-cream/50 hover:text-red-300 transition">
      <X size={15} aria-hidden="true" />
    </button>
  );
}

function AddButton({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full border border-cream/15 px-3.5 py-2 text-xs text-cream/70 hover:border-mall-accent hover:text-cream transition">
      <Plus size={13} aria-hidden="true" />{children}
    </button>
  );
}

function ListField({ title, hint, items, onChange, placeholder, addLabel, max }) {
  const list = Array.isArray(items) ? items : [];
  return (
    <div>
      <p className={label}>{title} <span className="normal-case tracking-normal text-cream/35">(optional)</span></p>
      {hint ? <p className="mb-2 text-xs text-cream/40">{hint}</p> : null}
      <div className="space-y-2">
        {list.map((item, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label={`${title} ${i + 1}`} value={item} onChange={(e) => onChange(list.map((v, j) => (j === i ? e.target.value : v)))} placeholder={placeholder} maxLength={200} className={input} />
            <RemoveButton what={`${title} ${i + 1}`} onClick={() => onChange(list.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
      {list.length < max ? <div className="mt-2"><AddButton onClick={() => onChange([...list, ""])}>{addLabel}</AddButton></div> : null}
    </div>
  );
}

function SpecsField({ specs, onChange }) {
  const rows = Array.isArray(specs) ? specs : [];
  return (
    <div>
      <p className={label}>Specifications <span className="normal-case tracking-normal text-cream/35">(optional)</span></p>
      <p className="mb-2 text-xs text-cream/40">Name and value pairs, like Screen · 6.5 inch. Shown as a neat table on the product page.</p>
      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label={`Specification ${i + 1} name`} value={row.label} onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} placeholder="Name, e.g. Battery" maxLength={60} className={`${input} sm:w-2/5`} />
            <input aria-label={`Specification ${i + 1} value`} value={row.value} onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))} placeholder="Value, e.g. 5000mAh" maxLength={200} className={input} />
            <RemoveButton what={`specification ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
      {rows.length < 40 ? <div className="mt-2"><AddButton onClick={() => onChange([...rows, { label: "", value: "" }])}>Add a specification</AddButton></div> : null}
    </div>
  );
}

// form: the product form state; set(key, value) updates it.
export default function ProductContentFields({ form, set, descriptionId }) {
  return (
    <div className="space-y-6">
      <div>
        <label htmlFor={descriptionId} className={label}>Long description</label>
        <Suspense fallback={<div className="min-h-[12rem] rounded-xl border border-cream/10 bg-mall-800" />}>
          <RichTextEditor
            id={descriptionId}
            value={form.longDescriptionDoc}
            fallbackText={form.longDescription}
            onAutoFormat={async (text) => {
              const res = await api.post("/products/admin/format-preview", { text });
              const found = res.data || {};
              if (found.specs?.length) {
                const have = new Set((form.specs || []).map((r) => String(r.label).toLowerCase()));
                set("specs", [...(form.specs || []), ...found.specs.filter((r) => !have.has(r.label.toLowerCase()))]);
              }
              if (found.inTheBox?.length) {
                const have = new Set((form.inTheBox || []).map((v) => String(v).toLowerCase()));
                set("inTheBox", [...(form.inTheBox || []), ...found.inTheBox.filter((v) => !have.has(v.toLowerCase()))]);
              }
              return found.doc;
            }}
            onChange={(doc, empty) => {
              set("longDescriptionDoc", doc);
              if (empty) set("longDescription", "");
            }}
          />
        </Suspense>
      </div>
      <ListField title="Highlights" hint="The main selling points, one per line. Shown as short bullets near the top of the product page." items={form.highlights} onChange={(v) => set("highlights", v)} placeholder="e.g. 40 hours of battery life" addLabel="Add a highlight" max={12} />
      <SpecsField specs={form.specs} onChange={(v) => set("specs", v)} />
      <ListField title="What's in the box" items={form.inTheBox} onChange={(v) => set("inTheBox", v)} placeholder="e.g. Charging cable" addLabel="Add an item" max={25} />
    </div>
  );
}
