import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, Search, X } from "lucide-react";
import api from "../api/client";
import { getStartingPrice } from "../utils/productPricing";
import { productImageUrl } from "../utils/productImageUrl";

const RECENT_KEY = "azardstores_recent_searches";
const MAX_RECENT = 6;
const MIN_CHARS = 2;

function readRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage may be blocked */ }
}

// The search bar in the top bar. Tapping it does not open a new page: the bar
// turns into a typing box right here, and recent searches, popular categories
// and product suggestions flow underneath as you type.
export default function SearchBox({ className = "" }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [recent, setRecent] = useState(readRecent);
  const [categories, setCategories] = useState([]);
  const inputRef = useRef(null);
  const sequence = useRef(0);

  const term = query.trim();
  const typing = term.length >= MIN_CHARS;

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setFailed(false);
  }, []);

  // Close whenever the page changes, and on Escape.
  useEffect(() => { close(); }, [pathname, close]);
  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) { if (event.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, close]);

  // Popular categories load once, the first time search opens.
  useEffect(() => {
    if (!open || categories.length) return;
    api.get("/categories")
      .then((res) => setCategories(Array.isArray(res.data) ? res.data.slice(0, 8) : []))
      .catch(() => {});
  }, [open, categories.length]);

  // Live suggestions, debounced.
  useEffect(() => {
    if (!open || !typing) { setResults([]); setLoading(false); setFailed(false); return undefined; }
    const id = ++sequence.current;
    setLoading(true);
    const timer = setTimeout(() => {
      api.get("/products", { params: { search: term, limit: 6 } })
        .then((res) => {
          if (id !== sequence.current) return;
          setResults(res.data?.products || []);
          setFailed(false);
        })
        .catch(() => { if (id === sequence.current) { setResults([]); setFailed(true); } })
        .finally(() => { if (id === sequence.current) setLoading(false); });
    }, 250);
    return () => clearTimeout(timer);
  }, [open, typing, term]);

  function remember(value) {
    const clean = value.trim();
    if (!clean) return;
    const next = [clean, ...recent.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT);
    setRecent(next);
    writeRecent(next);
  }

  function runSearch(value) {
    const clean = value.trim();
    if (!clean) return;
    remember(clean);
    navigate(`/search?q=${encodeURIComponent(clean)}`);
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search the mall"
        className={`h-11 px-4 rounded-full bg-mall-800/70 text-cream/60 text-sm items-center gap-2.5 hover:text-cream/80 transition text-left ${className}`}
      >
        <Search size={18} aria-hidden="true" className="shrink-0" />
        <span className="truncate">Search the mall</span>
      </button>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-[60] bg-mall-900 md:bg-black/50 overflow-y-auto" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="mx-auto w-full max-w-xl md:mt-6 md:rounded-2xl md:border md:border-cream/10 bg-mall-900 md:overflow-hidden">
        <form
          onSubmit={(e) => { e.preventDefault(); runSearch(query); }}
          className="flex items-center gap-2 px-3 py-2.5 border-b border-cream/10"
        >
          <button type="button" onClick={close} aria-label="Close search" className="shrink-0 w-11 h-11 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div className="flex-1 min-w-0 h-11 rounded-full bg-mall-800 flex items-center gap-2.5 pl-4 pr-1.5 ring-1 ring-mall-accent/60">
            <Search size={18} aria-hidden="true" className="shrink-0 text-cream/60" />
            <input
              ref={inputRef}
              autoFocus
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, shops, categories"
              aria-label="Search"
              className="flex-1 min-w-0 bg-transparent text-[15px] text-cream placeholder:text-cream/50 outline-none focus-visible:outline-none"
            />
            {query ? (
              <button type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} aria-label="Clear search" className="shrink-0 w-8 h-8 rounded-full bg-mall-700 text-cream flex items-center justify-center">
                <X size={16} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </form>

        <div className="px-3 py-3 md:max-h-[70vh] md:overflow-y-auto">
          {!typing ? (
            <>
              {recent.length > 0 ? (
                <section aria-label="Recent searches" className="mb-5">
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Recent searches</h2>
                    <button type="button" onClick={clearRecent} className="text-xs text-cream/60 hover:text-cream">Clear</button>
                  </div>
                  <ul>
                    {recent.map((item) => (
                      <li key={item}>
                        <button type="button" onClick={() => runSearch(item)} className="w-full flex items-center gap-3 px-1 py-3 text-left text-[15px] border-b border-cream/10 last:border-0">
                          <Clock size={16} aria-hidden="true" className="text-cream/50 shrink-0" />
                          <span className="truncate">{item}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <PopularCategories categories={categories} />
            </>
          ) : (
            <>
              {loading && results.length === 0 ? <p className="px-1 py-6 text-sm text-cream/60" role="status">Searching…</p> : null}
              {failed ? <p className="px-1 py-6 text-sm text-cream/70" role="alert">Search could not load. Check your connection and try again.</p> : null}
              {results.length > 0 ? (
                <ul aria-label="Suggestions">
                  {results.map((product) => {
                    const price = getStartingPrice(product);
                    return (
                      <li key={product._id || product.slug}>
                        <Link to={`/product/${product.slug}`} onClick={() => remember(term)} className="flex items-center gap-3 px-1 py-2.5 border-b border-cream/10">
                          <span className="shrink-0 w-12 h-12 rounded-lg bg-mall-800 overflow-hidden flex items-center justify-center">
                            {product.images?.[0] ? <img src={productImageUrl(product.images[0], { width: 96, quality: 70 })} alt="" width="48" height="48" loading="lazy" className="w-full h-full object-cover" /> : null}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-[15px] truncate">{product.name}</span>
                            {price ? <span className="block text-sm text-mall-accent">KSh {price.toLocaleString()}</span> : null}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                  <li>
                    <button type="button" onClick={() => runSearch(query)} className="w-full flex items-center gap-3 px-1 py-3.5 text-left text-[15px] text-mall-accent font-semibold">
                      <Search size={16} aria-hidden="true" className="shrink-0" />
                      <span className="truncate">See all results for “{term}”</span>
                    </button>
                  </li>
                </ul>
              ) : null}
              {!loading && !failed && results.length === 0 ? (
                <div className="px-1">
                  <p className="pt-3 pb-1 font-display text-lg">No results for “{term}”</p>
                  <p className="text-sm text-cream/60 mb-5">Check the spelling, try a shorter word, or ask us to find it for you.</p>
                  <Link to="/contact" className="inline-flex h-11 items-center rounded-full bg-mall-accent px-5 text-sm font-semibold text-mall-900 mb-6">Request this item</Link>
                  <PopularCategories categories={categories} />
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PopularCategories({ categories }) {
  if (!categories.length) return null;
  return (
    <section aria-label="Popular categories">
      <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent mb-2 px-1">Popular categories</h2>
      <div className="flex flex-wrap gap-2">
        {categories.map((category) => (
          <Link key={category._id || category.name} to={`/categories/${encodeURIComponent(category.name)}`} className="h-10 px-4 rounded-full border border-cream/15 text-sm flex items-center hover:border-mall-accent transition">
            {category.name}
          </Link>
        ))}
      </div>
    </section>
  );
}
