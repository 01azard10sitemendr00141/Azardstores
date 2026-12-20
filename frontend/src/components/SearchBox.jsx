import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Clock, Search, X } from "lucide-react";
import api from "../api/client";
import { getStartingPrice } from "../utils/productPricing";
import { productImageUrl } from "../utils/productImageUrl";
import correctPhrase from "../utils/correctPhrase";
import useSearchWords from "../utils/useSearchWords";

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
export default function SearchBox({ className = "", compact = false }) {
  const navigate = useNavigate();
  const { pathname, search: urlSearch } = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [recent, setRecent] = useState(readRecent);
  const [categories, setCategories] = useState([]);
  const [popular, setPopular] = useState([]);
  const inputRef = useRef(null);
  const sequence = useRef(0);

  const term = query.trim();
  const searchWordList = useSearchWords(open);
  const typing = term.length >= MIN_CHARS;
  const suggestion = typing ? correctPhrase(term, searchWordList) : "";

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setFailed(false);
  }, []);

  // Close whenever the page changes, and on Escape.
  useEffect(() => { close(); }, [pathname, urlSearch, close]);
  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) { if (event.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  // Popular categories load once, the first time search opens.
  useEffect(() => {
    if (!open || categories.length) return;
    api.get("/categories")
      .then((res) => setCategories(Array.isArray(res.data) ? res.data.slice(0, 8) : []))
      .catch(() => {});
  }, [open, categories.length]);

  // What other shoppers search for, loaded once.
  useEffect(() => {
    if (!open || popular.length) return;
    api.get("/products/popular-searches")
      .then((res) => setPopular(Array.isArray(res.data) ? res.data.slice(0, 8) : []))
      .catch(() => {});
  }, [open, popular.length]);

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
    close();
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  const barClass = "flex h-11 w-full rounded-full text-sm items-center gap-2.5 text-left";

  // compact: a round icon button inside a sticky header. Open, the bar covers
  // the header row and the suggestions hang under the header.
  const anchor = compact ? "" : "md:relative";

  if (!open && compact) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search the mall"
        className={`${className} shrink-0 w-10 h-10 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition`}
      >
        <Search size={19} aria-hidden="true" />
      </button>
    );
  }

  if (!open) {
    return (
      <div className={`${className} md:relative`}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search the mall"
          className={`${barClass} px-4 bg-mall-800/70 text-cream/60 hover:text-cream/80 transition`}
        >
          <Search size={18} aria-hidden="true" className="shrink-0" />
          <span className="truncate">Search the mall</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`${compact ? "" : className} ${anchor}`}>
      {/* Blurs the page behind; the header and this bar stay where they are. */}
      <div aria-hidden="true" onMouseDown={close} onTouchStart={close} className="fixed inset-0 -z-10 bg-mall-900/30 backdrop-blur-sm" />

      <form
        role="search"
        onSubmit={(e) => { e.preventDefault(); runSearch(query); }}
        className={`${barClass} px-4 bg-mall-800 ring-1 ring-mall-accent/60 ${compact ? "absolute left-3 right-3 top-2 z-20 w-auto md:left-auto md:right-6 md:w-[28rem]" : ""}`}
      >
        <Search size={18} aria-hidden="true" className="shrink-0 text-cream/60" />
        <input
          ref={inputRef}
          autoFocus
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the mall"
          aria-label="Search"
          style={{ outline: "none", boxShadow: "none" }}
          className="flex-1 min-w-0 bg-transparent text-[15px] text-cream placeholder:text-cream/50"
        />
        <button type="button" onClick={query ? () => { setQuery(""); inputRef.current?.focus(); } : close} aria-label={query ? "Clear search" : "Close search"} className="shrink-0 -mr-2 w-8 h-8 rounded-full bg-mall-700 text-cream flex items-center justify-center">
          <X size={16} aria-hidden="true" />
        </button>
      </form>

      <div className={`absolute left-3 right-3 top-full mt-2 ${compact ? "md:left-auto md:right-6 md:w-[28rem]" : "md:left-0 md:right-0"} z-20 max-h-[60vh] overflow-y-auto rounded-2xl border border-cream/10 bg-mall-800 p-3 shadow-xl`}>
        {!typing ? (
          <>
            {recent.length > 0 ? (
              <section aria-label="Recent searches" className="mb-4">
                <div className="flex items-center justify-between mb-1 px-1">
                  <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Recent</h2>
                  <button type="button" onClick={clearRecent} className="text-xs text-cream/60 hover:text-cream">Clear</button>
                </div>
                <ul>
                  {recent.map((item) => (
                    <li key={item}>
                      <button type="button" onClick={() => runSearch(item)} className="w-full flex items-center gap-3 px-1 py-2.5 text-left text-[15px]">
                        <Clock size={16} aria-hidden="true" className="text-cream/50 shrink-0" />
                        <span className="truncate">{item}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {popular.length > 0 ? (
              <section aria-label="Popular searches" className="mb-4">
                <h2 className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent mb-2 px-1">Popular searches</h2>
                <div className="flex flex-wrap gap-2">
                  {popular.map((term) => (
                    <Link key={term} to={`/search?q=${encodeURIComponent(term)}`} onClick={close} className="h-10 px-4 rounded-full bg-mall-700 text-sm flex items-center hover:bg-mall-accent hover:text-mall-900 transition">{term}</Link>
                  ))}
                </div>
              </section>
            ) : null}
            <PopularCategories categories={categories} />
            {!recent.length && !categories.length && !popular.length ? <p className="px-1 py-2 text-sm text-cream/60">Type to search products, shops and categories.</p> : null}
          </>
        ) : (
          <>
            {loading && results.length === 0 ? <p className="px-1 py-3 text-sm text-cream/60" role="status">Searching…</p> : null}
            {failed ? <p className="px-1 py-3 text-sm text-cream/70" role="alert">Search could not load. Check your connection.</p> : null}
            {results.length > 0 ? (
              <ul aria-label="Suggestions">
                {results.map((product) => {
                  const price = getStartingPrice(product);
                  return (
                    <li key={product._id || product.slug}>
                      <Link to={`/product/${product.slug}`} onClick={() => remember(term)} className="flex items-center gap-3 px-1 py-2">
                        <span className="shrink-0 w-11 h-11 rounded-lg bg-mall-700 overflow-hidden flex items-center justify-center">
                          {product.images?.[0] ? <img src={productImageUrl(product.images[0], { width: 88, quality: 70 })} alt="" width="44" height="44" loading="lazy" className="w-full h-full object-cover" /> : null}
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
                  <button type="button" onClick={() => runSearch(query)} className="w-full px-1 pt-3 pb-1 text-left text-sm text-mall-accent font-semibold truncate">
                    See all results for “{term}”
                  </button>
                </li>
              </ul>
            ) : null}
            {!loading && !failed && results.length === 0 ? (
              <div className="px-1">
                <p className="py-2 text-[15px]">No results for “{term}”</p>
                {suggestion ? (
                  <p className="pb-3 text-[15px] text-cream/70">Did you mean{" "}
                    <button type="button" onClick={() => runSearch(suggestion)} className="text-mall-accent font-semibold">{suggestion}</button>?
                  </p>
                ) : null}
                <Link to="/contact" className="inline-flex h-10 items-center rounded-full bg-mall-accent px-4 text-sm font-semibold text-mall-900">Request this item</Link>
              </div>
            ) : null}
          </>
        )}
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
