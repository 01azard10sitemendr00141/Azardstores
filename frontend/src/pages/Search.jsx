import { useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { X, ArrowUpDown, ShoppingBasket } from "lucide-react";
import api from "../api/client";
import StripProductCard from "../components/StripProductCard";
import Breadcrumbs from "../components/Breadcrumbs";
import { useBadges } from "../context/BadgesContext";

const PURPOSES = [
  { value: "work",    label: "Work" },
  { value: "gaming",  label: "Gaming" },
  { value: "travel",  label: "Travel" },
  { value: "home",    label: "Home" },
  { value: "fitness", label: "Fitness" },
];

const PRICE_RANGES = [
  { label: "Under 5,000", min: "", max: "5000" },
  { label: "5,000 – 20,000", min: "5000", max: "20000" },
  { label: "20,000 – 50,000", min: "20000", max: "50000" },
  { label: "Over 50,000", min: "50000", max: "" },
];

const SORT_OPTIONS = [
  { value: "",          label: "Relevance" },
  { value: "price-asc", label: "Price: Low → High" },
  { value: "price-desc",label: "Price: High → Low" },
  { value: "newest",    label: "Newest First" },
];

// ─── Filter pill ──────────────────────────────────────────────────────────────
function Pill({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 flex items-center gap-1.5 font-mono-tag text-[10px] uppercase px-3 py-1.5 rounded-full border transition ${
        active
          ? "bg-mall-accent text-mall-900 border-mall-accent font-semibold"
          : "bg-mall-800 text-cream/60 border-cream/10 hover:border-mall-accent hover:text-cream"
      }`}
    >
      {label}
      {active && <X size={10} />}
    </button>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function SearchPage() {
  const { badges } = useBadges();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [activeBadge, setActiveBadge] = useState(searchParams.get("badge") || "");
  const [activeFlashSale, setActiveFlashSale] = useState(searchParams.get("flashSale") === "true");
  const [activePurpose, setActivePurpose] = useState(searchParams.get("purpose") || "");
  const [sort, setSort] = useState(searchParams.get("sort") || "");
  const [activeFloor, setActiveFloor] = useState(searchParams.get("floor") || "");
  const [minPrice, setMinPrice] = useState(searchParams.get("min") || "");
  const [maxPrice, setMaxPrice] = useState(searchParams.get("max") || "");
  const [minDraft, setMinDraft] = useState(searchParams.get("min") || "");
  const [maxDraft, setMaxDraft] = useState(searchParams.get("max") || "");
  const [floors, setFloors] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loadMoreError, setLoadMoreError] = useState("");
  const timerRef = useRef(null);
  const requestSequence = useRef(0);

  // Keep the controls in sync with browser back/forward and shared search URLs.
  useEffect(() => {
    setQuery(searchParams.get("q") || "");
    setActiveBadge(searchParams.get("badge") || "");
    setActiveFlashSale(searchParams.get("flashSale") === "true");
    setActivePurpose(searchParams.get("purpose") || "");
    setSort(searchParams.get("sort") || "");
    setActiveFloor(searchParams.get("floor") || "");
    setMinPrice(searchParams.get("min") || "");
    setMaxPrice(searchParams.get("max") || "");
    setMinDraft(searchParams.get("min") || "");
    setMaxDraft(searchParams.get("max") || "");
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    api.get("/floors").then((res) => { if (active && Array.isArray(res.data)) setFloors(res.data); }).catch(() => {});
    return () => { active = false; };
  }, []);

  // Fetch products when filters change
  const fetchProducts = useCallback((q, badge, purpose, sortVal, flashSale, floor, price, pageNum = 1) => {
    const requestId = pageNum === 1 ? ++requestSequence.current : requestSequence.current;
    if (pageNum === 1) {
      setLoading(true);
      setLoadingMore(false);
      setLoadError("");
      setLoadMoreError("");
    } else {
      setLoadingMore(true);
      setLoadMoreError("");
    }

    const params = { limit: 60, page: pageNum };
    if (q) params.search = q;
    if (flashSale) params.flashSale = true;
    else if (badge) params.badge = badge;
    if (purpose) params.purpose = purpose;
    if (floor) params.floor = floor;
    if (price?.min) params.minPrice = price.min;
    if (price?.max) params.maxPrice = price.max;
    if (sortVal === "price-asc") { params.sort = "price"; params.order = "asc"; }
    if (sortVal === "price-desc") { params.sort = "price"; params.order = "desc"; }
    if (sortVal === "newest") { params.sort = "createdAt"; params.order = "desc"; }

    api.get("/products", { params })
      .then((res) => {
        if (requestId !== requestSequence.current) return;
        setProducts((prev) => (pageNum === 1 ? res.data.products || [] : [...prev, ...(res.data.products || [])]));
        setPage(res.data.page || pageNum);
        setTotalPages(res.data.pages || 1);
        setTotalResults(res.data.total || 0);
      })
      .catch((error) => {
        if (requestId !== requestSequence.current) return;
        const message = error.response?.data?.message || "Products could not be loaded. Check your connection and try again.";
        if (pageNum === 1) setLoadError(message);
        else setLoadMoreError(message);
      })
      .finally(() => {
        if (requestId !== requestSequence.current) return;
        if (pageNum === 1) setLoading(false);
        else setLoadingMore(false);
      });
  }, []);

  function loadMore() {
    if (loadingMore || page >= totalPages) return;
    fetchProducts(query, activeBadge, activePurpose, sort, activeFlashSale, activeFloor, { min: minPrice, max: maxPrice }, page + 1);
  }

  // Debounced search on query change
  useEffect(() => {
    clearTimeout(timerRef.current);
    requestSequence.current += 1;
    timerRef.current = setTimeout(() => {
      fetchProducts(query, activeBadge, activePurpose, sort, activeFlashSale, activeFloor, { min: minPrice, max: maxPrice });
      // Update URL
      const p = {};
      if (query) p.q = query;
      if (activeFlashSale) p.flashSale = "true";
      else if (activeBadge) p.badge = activeBadge;
      if (activePurpose) p.purpose = activePurpose;
      if (sort) p.sort = sort;
      if (activeFloor) p.floor = activeFloor;
      if (minPrice) p.min = minPrice;
      if (maxPrice) p.max = maxPrice;
      setSearchParams(p, { replace: true });
    }, 300);
    return () => clearTimeout(timerRef.current);
  }, [query, activeBadge, activePurpose, sort, activeFlashSale, activeFloor, minPrice, maxPrice, fetchProducts, setSearchParams]);

  function toggleBadge(val) {
    setActiveBadge((prev) => (prev === val ? "" : val));
    setActiveFlashSale(false);
  }

  function toggleFlashSale() {
    setActiveFlashSale((prev) => !prev);
    setActiveBadge("");
  }

  function togglePurpose(val) {
    setActivePurpose((prev) => (prev === val ? "" : val));
  }

  function applyPrice(nextMin = minDraft, nextMax = maxDraft) {
    const clean = (v) => String(v).replace(/[^\d]/g, "").slice(0, 9);
    let lo = clean(nextMin);
    let hi = clean(nextMax);
    if (lo && hi && Number(lo) > Number(hi)) [lo, hi] = [hi, lo];
    setMinPrice(lo); setMaxPrice(hi); setMinDraft(lo); setMaxDraft(hi);
  }

  function clearAll() {
    setMinPrice(""); setMaxPrice(""); setMinDraft(""); setMaxDraft("");
    setActiveFloor("");
    setQuery("");
    setActiveBadge("");
    setActiveFlashSale(false);
    setActivePurpose("");
    setSort("");
  }

  const hasFilters = query || activeBadge || activeFlashSale || activePurpose || sort || activeFloor || minPrice || maxPrice;
  const pageTitle = query
    ? `Results for "${query}"`
    : activeFlashSale
    ? "Flash Sale"
    : activeBadge
    ? badges.find((b) => b.slug === activeBadge)?.chipLabel || "Products"
    : activePurpose
    ? `Shop for ${PURPOSES.find((p) => p.value === activePurpose)?.label || ""}`
    : "All Products";

  return (
    <div className="min-h-screen bg-mall-900">

      <Breadcrumbs crumbs={[{ label: "Mall", to: "/directory" }, { label: query ? `Search: ${query}` : "Search" }]} />

      {/* ── Title and filters (the search bar itself lives in the header) ── */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        <p className="font-mono-tag text-[10px] uppercase text-mall-accent tracking-widest mb-1">Search</p>
        <h1 className="font-display text-2xl sm:text-4xl text-cream leading-tight">{pageTitle}</h1>
        {!loading && !loadError ? (
          <p className="mt-1 text-sm text-cream/50">{totalResults === 0 ? "No results" : `${totalResults} product${totalResults !== 1 ? "s" : ""} found`}</p>
        ) : null}

        <div className="mt-5 space-y-4">
          {floors.length > 0 ? (
            <div>
              <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest mb-2">Floor</p>
              <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {floors.map((f) => (
                  <Pill key={f._id} label={`Floor ${f.floorNumber}`} active={activeFloor === f.slug} onClick={() => setActiveFloor((prev) => (prev === f.slug ? "" : f.slug))} />
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest mb-2">Deals</p>
            <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <Pill label="Flash Sale" active={activeFlashSale} onClick={toggleFlashSale} />
              {badges.map((b) => (
                <Pill key={b._id} label={b.chipLabel} active={activeBadge === b.slug} onClick={() => toggleBadge(b.slug)} />
              ))}
            </div>
          </div>
          <div>
            <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest mb-2">Purpose</p>
            <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {PURPOSES.map((p) => (
                <Pill key={p.value} label={p.label} active={activePurpose === p.value} onClick={() => togglePurpose(p.value)} />
              ))}
            </div>
          </div>
          <div>
            <p className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest mb-2">Price (KSh)</p>
            <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {PRICE_RANGES.map((r) => (
                <Pill key={r.label} label={r.label} active={minPrice === r.min && maxPrice === r.max} onClick={() => (minPrice === r.min && maxPrice === r.max ? applyPrice("", "") : applyPrice(r.min, r.max))} />
              ))}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); applyPrice(); }} className="mt-2 flex items-center gap-2">
              <input aria-label="Lowest price" inputMode="numeric" value={minDraft} onChange={(e) => setMinDraft(e.target.value)} placeholder="Min" className="w-24 rounded-full border border-cream/10 bg-mall-800 px-3 py-1.5 text-sm text-cream placeholder-cream/30 outline-none focus:border-mall-accent" />
              <span aria-hidden="true" className="text-cream/30">to</span>
              <input aria-label="Highest price" inputMode="numeric" value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} placeholder="Max" className="w-24 rounded-full border border-cream/10 bg-mall-800 px-3 py-1.5 text-sm text-cream placeholder-cream/30 outline-none focus:border-mall-accent" />
              <button type="submit" className="rounded-full bg-mall-accent px-4 py-1.5 text-sm font-semibold text-mall-900">Apply</button>
            </form>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-cream/10 pb-3">
            <label className="flex items-center gap-2 text-xs text-cream/55">
              <ArrowUpDown size={13} aria-hidden="true" />
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-full border border-cream/10 bg-mall-800 px-3 py-1.5 text-sm text-cream">
                {SORT_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </label>
            {hasFilters ? (
              <button type="button" onClick={clearAll} className="flex items-center gap-1.5 text-xs text-cream/50 hover:text-mall-accent transition">
                <X size={11} aria-hidden="true" /> Clear all
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* ── Results ────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" />
          </div>
        )}

        {loadError && !loading && (
          <div role="alert" className="py-16 text-center">
            <p className="text-cream/70 text-sm mb-4">{loadError}</p>
            <button onClick={() => fetchProducts(query, activeBadge, activePurpose, sort, activeFlashSale, activeFloor, { min: minPrice, max: maxPrice })} className="rounded-full bg-mall-accent px-5 py-2.5 text-sm font-semibold text-mall-900">Retry search</button>
          </div>
        )}

        {/* Empty state */}
        {!loading && !loadError && products.length === 0 && (
          <div className="py-20 text-center">
            <ShoppingBasket size={48} className="text-cream/10 mx-auto mb-4" />
            <p className="font-display text-2xl text-cream/30 mb-2">Nothing found</p>
            <p className="text-cream/25 text-sm mb-6">
              Try a different search term or remove some filters.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              {hasFilters && (
                <button onClick={clearAll} className="text-mall-accent hover:underline text-sm">
                  Clear all filters
                </button>
              )}
              <Link to="/directory" className="text-cream/40 hover:text-mall-accent text-sm transition">
                Browse the directory →
              </Link>
            </div>
          </div>
        )}

        {/* Product grid */}
        {!loading && !loadError && products.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4">
              {products.map((p) => (
                <StripProductCard key={p._id} product={p} fluid />
              ))}
            </div>
            {page < totalPages && (
              <div className="flex justify-center mt-8">
                <div className="text-center">
                  {loadMoreError && <p role="alert" className="text-red-300 text-xs mb-3">{loadMoreError}</p>}
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="px-6 py-2.5 rounded-full border border-cream/15 text-cream/70 text-sm font-medium hover:border-mall-accent hover:text-cream transition disabled:opacity-50"
                  >
                    {loadingMore ? "Loading..." : loadMoreError ? "Retry loading more" : `Load more (${products.length} of ${totalResults})`}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
