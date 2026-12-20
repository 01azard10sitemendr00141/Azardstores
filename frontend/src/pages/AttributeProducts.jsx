import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Package, Tag, ArrowUpDown, SlidersHorizontal } from "lucide-react";
import api from "../api/client";
import Breadcrumbs from "../components/Breadcrumbs";
import StripProductCard from "../components/StripProductCard";
import PriceFilter from "../components/PriceFilter";
import FilterSheet from "../components/FilterSheet";

const SORTS = {
  new: { label: "Newest", params: { sort: "createdAt", order: "desc" } },
  low: { label: "Price: low to high", params: { sort: "price", order: "asc" } },
  high: { label: "Price: high to low", params: { sort: "price", order: "desc" } },
};

// ─── Browse-by-attribute page ──────────────────────────────────────────────────
// Used for brand, category, and subcategory routes — "attribute" tells it which
// product field to match against. The backend
// filters exactly (case-insensitively) on this field, so unlike the old
// version of this page, results aren't capped by however many products
// happened to fit in one over-fetched batch.
export default function AttributeProducts({ attribute, parentAttribute, label }) {
  const { name, category } = useParams();
  // React Router already URL-decodes route params, so use it as-is.
  // (Re-decoding here would throw on names containing a literal "%".)
  const decoded = (name || "").trim();
  const decodedParent = (category || "").trim();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loadMoreError, setLoadMoreError] = useState("");
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const requestGeneration = useRef(0);
  const [sortKey, setSortKey] = useState("new");
  const [categoryInfo, setCategoryInfo] = useState(null);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const priceActive = Boolean(minPrice || maxPrice);

  // The category (for its picture and subcategories), so the page can offer them as circles.
  const categoryName = attribute === "category" ? decoded : parentAttribute === "category" ? decodedParent : "";
  useEffect(() => {
    setCategoryInfo(null);
    if (!categoryName) return undefined;
    let active = true;
    api.get("/categories").then((res) => {
      if (!active) return;
      const found = (Array.isArray(res.data) ? res.data : []).find((c) => String(c.name).toLowerCase() === categoryName.toLowerCase());
      setCategoryInfo(found || null);
    }).catch(() => {});
    return () => { active = false; };
  }, [categoryName]);

  useEffect(() => { setSortKey("new"); setMinPrice(""); setMaxPrice(""); }, [attribute, decoded, decodedParent]);

  useEffect(() => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setLoadingMore(false);
    setLoadError("");
    setLoadMoreError("");
    setProducts([]);
    setPage(1);
    window.scrollTo(0, 0);
    api.get("/products", { params: { [attribute]: decoded, ...(parentAttribute && decodedParent ? { [parentAttribute]: decodedParent } : {}), limit: 40, page: 1, ...SORTS[sortKey].params, ...(minPrice ? { minPrice } : {}), ...(maxPrice ? { maxPrice } : {}) } })
      .then((res) => {
        if (generation !== requestGeneration.current) return;
        setProducts(res.data.products || []);
        setTotalPages(res.data.pages || 1);
        setTotal(res.data.total || 0);
      })
      .catch(() => {
        if (generation === requestGeneration.current) setLoadError("Products could not be loaded. Check your connection and try again.");
      })
      .finally(() => {
        if (generation === requestGeneration.current) setLoading(false);
      });
    return () => {
      if (requestGeneration.current === generation) requestGeneration.current += 1;
    };
  }, [attribute, parentAttribute, decoded, decodedParent, retry, sortKey, minPrice, maxPrice]);

  function loadMore() {
    setLoadingMore(true);
    setLoadMoreError("");
    const nextPage = page + 1;
    const generation = requestGeneration.current;
    api.get("/products", { params: { [attribute]: decoded, ...(parentAttribute && decodedParent ? { [parentAttribute]: decodedParent } : {}), limit: 40, page: nextPage, ...SORTS[sortKey].params, ...(minPrice ? { minPrice } : {}), ...(maxPrice ? { maxPrice } : {}) } })
      .then((res) => {
        if (generation !== requestGeneration.current) return;
        setProducts((prev) => [...prev, ...(res.data.products || [])]);
        setPage(nextPage);
      })
      .catch(() => {
        if (generation === requestGeneration.current) setLoadMoreError("More products could not be loaded. Please try again.");
      })
      .finally(() => {
        if (generation === requestGeneration.current) setLoadingMore(false);
      });
  }

  if (loading && products.length === 0 && !loadError && !priceActive) {
    return (
      <div className="min-h-screen bg-mall-900 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-mall-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">

        {/* Breadcrumbs */}
        <Breadcrumbs crumbs={[
          { label: "Mall", to: "/directory" },
          ...(parentAttribute && decodedParent ? [{ label: decodedParent, to: `/categories/${encodeURIComponent(decodedParent)}` }] : []),
          { label: decoded },
        ]} />

        {/* ── Header ─────────────────────────────────────────────────── */}
        <div className="mt-5 mb-6 flex items-center gap-4">
          {categoryInfo?.image && attribute === "category" ? (
            <img src={categoryInfo.image} alt="" className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-full object-cover ring-1 ring-cream/10" />
          ) : null}
          <div className="min-w-0">
            <p className="font-mono-tag text-[10px] uppercase text-mall-accent tracking-widest mb-1">{label}</p>
            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-cream leading-tight">{decoded}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-cream/50 text-sm">
              <Package size={13} className="text-mall-accent shrink-0" aria-hidden="true" />
              {total} product{total !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {/* Subcategories as circles */}
        {categoryInfo?.subcategories?.length > 0 ? (
          <nav aria-label="Subcategories" className="mb-7">
            <ul className="flex gap-4 overflow-x-auto md:flex-wrap md:overflow-visible md:gap-6 -mx-4 px-4 sm:-mx-6 sm:px-6 md:mx-0 md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categoryInfo.subcategories.map((sub) => {
                const current = parentAttribute === "category" && sub.name.toLowerCase() === decoded.toLowerCase();
                return (
                  <li key={sub._id || sub.name} className="shrink-0 w-[72px] md:w-24">
                    <Link to={`/categories/${encodeURIComponent(categoryInfo.name)}/subcategories/${encodeURIComponent(sub.name)}`} aria-current={current ? "page" : undefined} className="group flex flex-col items-center gap-2 text-center">
                      <span className={`flex h-16 w-16 md:h-20 md:w-20 items-center justify-center rounded-full bg-mall-800 font-display text-2xl md:text-3xl text-mall-accent ring-1 transition ${current ? "ring-2 ring-mall-accent" : "ring-cream/10 group-hover:ring-mall-accent"}`}>
                        {String(sub.name || "?").charAt(0).toUpperCase()}
                      </span>
                      <span className={`text-xs md:text-sm leading-tight line-clamp-2 ${current ? "text-mall-accent" : "text-cream/80"}`}>{sub.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}

        {/* Sort */}
        {products.length > 0 || priceActive ? (
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-cream/10 pb-3">
            <button type="button" onClick={() => setFiltersOpen(true)} className="flex items-center gap-2 rounded-full border border-cream/15 px-4 py-2 text-sm text-cream/80 hover:border-mall-accent">
              <SlidersHorizontal size={15} aria-hidden="true" />
              Price{priceActive ? <span className="rounded-full bg-mall-accent px-1.5 text-[11px] font-semibold text-mall-900">1</span> : null}
            </button>
            <p className="hidden sm:block text-sm text-cream/50">Showing {products.length} of {total}</p>
            <label className="flex items-center gap-2 text-xs text-cream/55">
              <ArrowUpDown size={13} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Sort</span>
              <select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className="rounded-full border border-cream/10 bg-mall-800 px-3 py-1.5 text-sm text-cream">
                {Object.entries(SORTS).map(([key, opt]) => <option key={key} value={key}>{opt.label}</option>)}
              </select>
            </label>
          </div>
        ) : null}

        <FilterSheet open={filtersOpen} title="Filter by price" onClose={() => setFiltersOpen(false)} onClear={priceActive ? () => { setMinPrice(""); setMaxPrice(""); } : null} resultLabel={total ? `Show ${total} products` : "Done"}>
          <PriceFilter min={minPrice} max={maxPrice} onChange={(lo, hi) => { setMinPrice(lo); setMaxPrice(hi); }} />
        </FilterSheet>

        {/* ── Products ───────────────────────────────────────────────── */}
        {loadError ? (
          <div className="py-20 text-center">
            <Package size={40} className="text-cream/20 mx-auto mb-3" />
            <p className="text-cream/60 font-display text-xl">We couldn’t load these products</p>
            <p className="text-cream/35 text-sm mt-1">{loadError}</p>
            <button onClick={() => setRetry((value) => value + 1)} className="inline-flex items-center gap-2 mt-4 text-mall-accent hover:underline text-sm">
              Try again
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="py-20 text-center">
            <Tag size={40} className="text-cream/20 mx-auto mb-3" />
            <p className="text-cream/40 font-display text-xl">No products found</p>
            <p className="text-cream/30 text-sm mt-1">
              {priceActive ? "Nothing in this price range." : `Nothing matches this ${label.toLowerCase()} right now.`}
            </p>
            {priceActive ? <button type="button" onClick={() => { setMinPrice(""); setMaxPrice(""); }} className="mt-3 text-sm text-mall-accent hover:underline">Clear the price filter</button> : null}
            <Link to="/directory" className="inline-block mt-4 text-mall-accent hover:underline text-sm">
              Browse the mall →
            </Link>
          </div>
        ) : (
          <>
            <div className={`grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4 ${loading ? "opacity-60 transition" : ""}`}>
              {products.map((p) => <StripProductCard key={p._id} product={p} fluid />)}
            </div>
            {page < totalPages && (
              <div className="flex flex-col items-center mt-8 gap-2">
                {loadMoreError && <p role="status" className="text-sm text-red-300">{loadMoreError}</p>}
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="px-6 py-2.5 rounded-full border border-cream/15 text-cream/70 text-sm font-medium hover:border-mall-accent hover:text-cream transition disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : loadMoreError ? "Retry loading more" : `Load more (${products.length} of ${total})`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
