import { Link } from "react-router-dom";
import { ArrowRight, Minus, Package, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "../context/CartContext";

const money = (value) => `KSh ${Number(value || 0).toLocaleString()}`;

// The cart is a plain list, not cards. On phones the total and the main button sit in a bar pinned to the
// bottom; on iPad and laptop the same total sits in a panel beside the list.
export default function Cart() {
  const { items, updateQuantity, removeItem, totalAmount } = useCart();
  const itemCount = items.reduce((count, item) => count + item.quantity, 0);

  if (!items.length) {
    return (
      <main className="flex min-h-[65vh] flex-col items-center justify-center gap-3 bg-mall-900 px-6 text-center">
        <ShoppingBag size={44} className="text-cream/30" aria-hidden="true" />
        <h1 className="font-display text-3xl text-cream">Your cart is empty</h1>
        <p className="max-w-sm text-sm leading-relaxed text-cream/70">Find something you like in the mall, then come back here and we will check it is in stock for you.</p>
        <Link to="/directory" className="mt-2 inline-flex h-11 items-center gap-2 rounded-full bg-mall-accent px-6 text-sm font-semibold text-mall-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream">
          Browse the mall <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </main>
    );
  }

  const hasProblem = items.some((item) => item.stockUnconfirmed);

  return (
    <main className="min-h-screen bg-mall-900 pb-28 md:pb-10">
      <div className="mx-auto max-w-6xl px-4 pt-5 md:px-6 md:pt-8 md:grid md:grid-cols-[minmax(0,1fr)_20rem] md:gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14">
        <section aria-label="Cart items">
          <div className="flex items-end justify-between gap-3 pb-3">
            <h1 className="font-display text-2xl text-cream md:text-3xl">Cart</h1>
            <p className="text-sm text-cream/60">{itemCount} {itemCount === 1 ? "item" : "items"}</p>
          </div>

          <ul className="divide-y divide-cream/10 border-t border-cream/10">
            {items.map((item) => {
              const maxQuantity = Math.min(99, Number.isFinite(Number(item.availableStock)) ? Number(item.availableStock) : 99);
              const tooMany = !item.stockUnconfirmed && item.availableStock != null && Number.isFinite(Number(item.availableStock)) && item.quantity > Number(item.availableStock);
              return (
                <li key={`${item.productId}::${item.variantId || ""}`} className="flex gap-3 py-4 md:gap-4 md:py-5">
                  <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-lg bg-mall-800 md:h-24 md:w-24">
                    {item.image ? (
                      <img src={item.image} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center"><Package size={22} className="text-cream/30" aria-hidden="true" /></div>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="line-clamp-2 break-words text-[15px] font-medium leading-snug text-cream">{item.name}</h2>
                        {item.variantName ? <p className="mt-0.5 truncate text-sm text-cream/60">{item.variantName}</p> : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId, item.variantId)}
                        aria-label={`Remove ${item.name}`}
                        className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-cream/50 transition hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3 pt-2">
                      <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${item.name}`}>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, Math.max(1, item.quantity - 1), item.variantId)}
                          disabled={item.quantity <= 1}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-mall-700 text-cream transition hover:bg-mall-accent hover:text-mall-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent disabled:opacity-30 disabled:hover:bg-mall-700 disabled:hover:text-cream"
                        >
                          <Minus size={14} aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-sm font-medium text-cream" aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity + 1, item.variantId)}
                          disabled={item.stockUnconfirmed || item.quantity >= maxQuantity}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-mall-700 text-cream transition hover:bg-mall-accent hover:text-mall-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent disabled:opacity-30 disabled:hover:bg-mall-700 disabled:hover:text-cream"
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-lg leading-none text-mall-accent">{money(item.price * item.quantity)}</p>
                        {item.quantity > 1 ? <p className="mt-1 text-xs text-cream/50">{money(item.price)} each</p> : null}
                      </div>
                    </div>

                    {item.stockUnconfirmed ? <p role="alert" className="mt-2 text-xs leading-relaxed text-amber-200">Stock is not confirmed for this item yet. We will confirm it when you check availability.</p> : null}
                    {tooMany ? <p role="alert" className="mt-2 text-xs leading-relaxed text-amber-200">Only {item.availableStock} were in stock when you added this. Lower the quantity, or we will confirm what we can supply.</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>

          <Link to="/directory" className="mt-4 inline-flex h-10 items-center gap-1.5 text-sm text-mall-accent hover:text-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mall-accent rounded">
            Keep shopping <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>

        {/* iPad and laptop: the total sits beside the list, flat, with a line on its left. */}
        <aside aria-label="Order summary" className="hidden md:block md:sticky md:top-32 md:self-start md:border-l md:border-cream/10 md:pl-8 md:pt-14">
          <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Summary</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-cream/70">Items ({itemCount})</dt><dd className="text-cream">{money(totalAmount)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-cream/70">Delivery</dt><dd className="text-cream/70">Chosen after we confirm</dd></div>
          </dl>
          <div className="mt-4 flex items-baseline justify-between gap-4 border-t border-cream/10 pt-4">
            <span className="text-sm font-semibold text-cream">Items total</span>
            <span className="font-display text-2xl text-cream">{money(totalAmount)}</span>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-cream/60">We check each item is in stock and confirm the price. You pay only after that, and nothing is charged now.</p>
          <Link to="/stock-check" className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-mall-accent px-5 text-sm font-semibold text-mall-900 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream">
            Check availability <ArrowRight size={15} aria-hidden="true" />
          </Link>
          {hasProblem ? <p className="mt-3 text-xs text-amber-200">Some items need confirming. That is what this step does.</p> : null}
        </aside>
      </div>

      {/* Phones: total and main button pinned to the bottom. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream/10 bg-mall-900/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-4">
          <div className="min-w-0">
            <p className="text-xs text-cream/60">Items total · {itemCount}</p>
            <p className="font-display text-xl leading-tight text-cream">{money(totalAmount)}</p>
          </div>
          <Link to="/stock-check" className="ml-auto flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-mall-accent px-5 text-sm font-semibold text-mall-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream">
            Check availability <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
