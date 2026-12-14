import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { MapPin, Package, ChevronRight, Store, MessageCircle, Navigation } from "lucide-react";
import api from "../api/client";
import Breadcrumbs from "../components/Breadcrumbs";
import StripProductCard from "../components/StripProductCard";
import { updatePageMetadata } from "../utils/updatePageMetadata";
import { useBadges } from "../context/BadgesContext";
import { useSettings } from "../context/SettingsContext";

// ─── Horizontal product strip ─────────────────────────────────────────────────
function ProductStrip({ title, tag, products }) {
  if (!products?.length) return null;
  return (
    <div className="mb-10 sm:mb-12">
      <div className="flex items-baseline justify-between mb-4 border-b border-cream/10 pb-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-lg sm:text-xl text-cream">{title}</h2>
          {tag && (
            <span className="font-mono-tag text-[9px] uppercase bg-mall-orange/20 text-mall-orange px-2 py-0.5 rounded-full">
              {tag}
            </span>
          )}
        </div>
        <span className="font-mono-tag text-[9px] uppercase text-cream/30 tracking-widest">
          {products.length} {products.length === 1 ? "item" : "items"}
        </span>
      </div>
      <div
        className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none", WebkitOverflowScrolling: "touch" }}
      >
        {products.map((p) => <StripProductCard key={p._id} product={p} />)}
        <div className="shrink-0 w-2 sm:hidden" />
      </div>
    </div>
  );
}

// ─── Other shops on the floor ─────────────────────────────────────────────────
function OtherShops({ currentShopId, floorId, floorSlug, floorNumber }) {
  const [shops, setShops] = useState([]);

  useEffect(() => {
    let active = true;
    setShops([]);
    if (!floorId) return () => { active = false; };
    api.get("/shops", { params: { floor: floorId } }).then((res) => {
      if (active) setShops(res.data.filter((s) => s._id !== currentShopId));
    }).catch(() => {
      if (active) setShops([]);
    });
    return () => { active = false; };
  }, [floorId, currentShopId]);

  if (!shops.length) return null;

  return (
    <div className="mt-12 sm:mt-16 border-t border-cream/10 pt-8">
      <div className="flex items-baseline justify-between mb-5">
        <div>
          <p className="font-mono-tag text-[10px] uppercase text-mall-orange tracking-widest mb-0.5">
            Floor {floorNumber}
          </p>
          <h2 className="font-display text-lg sm:text-xl text-cream">More shops on this floor</h2>
        </div>
        <Link
          to={`/floor/${floorSlug}`}
          className="flex items-center gap-1 text-xs text-cream/40 hover:text-mall-accent transition"
        >
          See floor <ChevronRight size={12} />
        </Link>
      </div>
      <div
        className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none", WebkitOverflowScrolling: "touch" }}
      >
        {shops.map((shop) => (
          <Link
            key={shop._id}
            to={`/shop/${shop.slug}`}
            className="group shrink-0 w-44 sm:w-52 rounded-xl overflow-hidden bg-mall-800 hover:ring-2 hover:ring-mall-accent transition"
          >
            <div className="aspect-[4/3] overflow-hidden bg-mall-700 relative">
              {shop.banner ? (
                <img src={shop.banner} alt={shop.name} onError={(e) => e.currentTarget.remove()} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Store size={28} className="text-cream/20" />
                </div>
              )}
              <span className="absolute top-2 left-2 font-mono-tag text-[9px] uppercase bg-mall-900/80 text-mall-orange px-2 py-0.5 rounded-full">
                #{shop.shopNumber}
              </span>
              {shop.status !== "open" && (
                <span className="absolute top-2 right-2 font-mono-tag text-[9px] uppercase bg-mall-accent text-mall-900 px-2 py-0.5 rounded-full font-semibold">
                  {shop.status === "new" ? "New" : shop.status === "closing-down-sale" ? "Sale" : shop.status}
                </span>
              )}
            </div>
            <div className="p-3">
              <p className="text-cream text-sm font-medium line-clamp-1">{shop.name}</p>
              <p className="text-cream/40 text-[10px] mt-0.5 line-clamp-1">{shop.description}</p>
            </div>
          </Link>
        ))}
        <div className="shrink-0 w-2 sm:hidden" />
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
const SORTS = {
  new: { label: "Newest", params: { sort: "createdAt", order: "desc" } },
  low: { label: "Price: low to high", params: { sort: "price", order: "asc" } },
  high: { label: "Price: high to low", params: { sort: "price", order: "desc" } },
};
const PAGE_SIZE = 50;

export default function Shop() {
  const { badges } = useBadges();
  const { settings } = useSettings();
  const { slug } = useParams();
  const [shop, setShop] = useState(null);
  const [shopCats, setShopCats] = useState([]);
  const [category, setCategory] = useState("");
  const [sortKey, setSortKey] = useState("new");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [productsLoadError, setProductsLoadError] = useState(false);
  const [shopLoadError, setShopLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [aboutOpen, setAboutOpen] = useState(false);
  const requestGeneration = useRef(0);

  useEffect(() => {
    if (!shop) return;
    const title = `${shop.name} | Azard Stores`;
    const description = String(shop.description || `Browse products from ${shop.name}, Shop #${shop.shopNumber}, at Azard Stores.`)
      .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    const url = `${window.location.origin}/shop/${encodeURIComponent(shop.slug || slug)}`;
    let image = "";
    if (shop.banner || shop.logo) try { image = new URL(shop.banner || shop.logo, window.location.origin).href; } catch { image = ""; }
    updatePageMetadata({ title, description, url, image });
  }, [shop, slug]);

  // Load the shop itself, and which categories it has (with their pictures).
  useEffect(() => {
    let active = true;
    setLoading(true);
    setShop(null);
    setShopCats([]);
    setCategory("");
    setSortKey("new");
    setAboutOpen(false);
    setShopLoadError(false);
    window.scrollTo(0, 0);
    api.get(`/shops/${slug}`).then((res) => {
      if (!active) return;
      setShop(res.data);
      Promise.all([
        api.get(`/shops/${slug}/categories`).catch(() => ({ data: [] })),
        api.get("/categories").catch(() => ({ data: [] })),
      ]).then(([mine, all]) => {
        if (!active) return;
        const images = new Map((Array.isArray(all.data) ? all.data : []).map((c) => [c.name, c.image]));
        setShopCats((Array.isArray(mine.data) ? mine.data : []).map((c) => ({ ...c, image: images.get(c.name) || "" })));
      });
    }).catch((err) => {
      if (active && err.response?.status !== 404) setShopLoadError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, retry]);

  // Load the first page of products whenever the shop, the category or the sort changes.
  const shopId = shop?._id;
  useEffect(() => {
    if (!shopId) return undefined;
    const generation = ++requestGeneration.current;
    setProductsLoading(true);
    setProductsLoadError(false);
    setLoadMoreError(false);
    setPage(1);
    const params = { shop: shopId, limit: PAGE_SIZE, page: 1, ...SORTS[sortKey].params };
    if (category) params.category = category;
    api.get("/products", { params }).then((res) => {
      if (generation !== requestGeneration.current) return;
      setProducts(res.data.products || []);
      setTotalPages(res.data.pages || 1);
      setTotalProducts(res.data.total || 0);
    }).catch(() => {
      if (generation === requestGeneration.current) setProductsLoadError(true);
    }).finally(() => {
      if (generation === requestGeneration.current) setProductsLoading(false);
    });
    return () => { requestGeneration.current += 1; };
  }, [shopId, category, sortKey, retry]);

  function loadMoreProducts() {
    setLoadingMore(true);
    setLoadMoreError(false);
    const nextPage = page + 1;
    const generation = requestGeneration.current;
    const params = { shop: shop._id, limit: PAGE_SIZE, page: nextPage, ...SORTS[sortKey].params };
    if (category) params.category = category;
    api.get("/products", { params }).then((res) => {
      if (generation !== requestGeneration.current) return;
      setProducts((prev) => [...prev, ...(res.data.products || [])]);
      setPage(nextPage);
    }).catch(() => {
      if (generation === requestGeneration.current) setLoadMoreError(true);
    }).finally(() => {
      if (generation === requestGeneration.current) setLoadingMore(false);
    });
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-mall-900 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="min-h-screen bg-mall-900 flex flex-col items-center justify-center gap-3 px-4">
        <Store size={40} className="text-cream/20" />
        <p className="font-display text-xl text-cream/40">{shopLoadError ? "This shop couldn’t be loaded" : "Shop not found"}</p>
        {shopLoadError && <button onClick={() => setRetry((value) => value + 1)} className="text-mall-accent hover:underline text-sm">Try again</button>}
        <Link to="/directory" className="text-mall-accent hover:underline text-sm">Back to directory</Link>
      </div>
    );
  }

  const STRIP_THRESHOLD = 8; // below this many products, strips aren't worth it
  const filtering = Boolean(category) || sortKey !== "new";
  const flashSale = products.filter((p) => p.isFlashSale);
  const badgeGroups = badges
    .map((b) => ({ badge: b, products: products.filter((p) => p.badge === b.slug && !p.isFlashSale) }))
    .filter((g) => g.products.length > 0);
  const featuredIds = new Set([...flashSale, ...badgeGroups.flatMap((g) => g.products)].map((p) => p._id));
  const showStrips = !filtering && featuredIds.size > 0 && products.length >= STRIP_THRESHOLD;
  const remaining = showStrips ? products.filter((p) => !featuredIds.has(p._id)) : products;

  const open = shop.status === "open" || shop.status === "new";
  const statusText = open ? "Open now" : String(shop.status || "").replace(/-/g, " ");
  const whatsappNumber = String(settings.whatsappNumber || "").replace(/\D/g, "");
  const floorText = shop.floor ? `Floor ${shop.floor.floorNumber}` : "";
  const whatsappHref = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hi Azard Stores, I'm looking at ${shop.name}${floorText ? ` (${floorText})` : ""} and have a question.`)}`
    : "";
  const mapsHref = "https://www.google.com/maps/search/?api=1&query=Dominion+Expo+Centre+Tom+Mboya+Street+Nairobi";
  const longAbout = String(shop.description || "").length > 140;
  const actionClass = "inline-flex items-center gap-2 rounded-full bg-mall-800 px-4 py-2.5 text-sm text-cream hover:bg-mall-700 transition";

  return (
    <div className="min-h-screen bg-mall-900">
      <Breadcrumbs crumbs={[
        { label: "Mall", to: "/directory" },
        ...(shop.floor ? [{ label: `Floor ${shop.floor.floorNumber}`, to: `/floor/${shop.floor.slug}` }] : []),
        { label: shop.name },
      ]} />

      {/* ── Banner ───────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto md:px-6 md:pt-6">
        <header className="relative overflow-hidden bg-mall-800 aspect-[16/9] sm:aspect-[21/9] lg:aspect-[3/1] md:rounded-3xl flex items-end">
          {shop.banner ? (
            <img src={shop.banner} alt="" decoding="async" onError={(e) => e.currentTarget.remove()} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-mall-accent/30"><Store size={80} aria-hidden="true" /></span>
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-mall-900 via-mall-900/40 to-transparent" />
          <div className="relative flex w-full items-end gap-3 p-4 md:gap-5 md:p-8">
            {shop.logo ? (
              <img src={shop.logo} alt="" className="h-14 w-14 md:h-20 md:w-20 shrink-0 rounded-full border-2 border-cream/20 bg-mall-800 object-cover" onError={(e) => e.currentTarget.remove()} />
            ) : null}
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl md:text-5xl text-cream leading-tight">{shop.name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs md:text-sm text-cream/75">
                {shop.floor ? <span>Floor {shop.floor.floorNumber} · Shop #{shop.shopNumber}</span> : <span>Shop #{shop.shopNumber}</span>}
                <span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${open ? "bg-emerald-400" : "bg-cream/40"}`} />{statusText}</span>
              </p>
            </div>
          </div>
        </header>
      </div>

      <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
        {/* ── Actions + about ─────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2.5">
          {whatsappHref ? (
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={actionClass}>
              <MessageCircle size={17} aria-hidden="true" className="text-[#25D366]" />Message us
            </a>
          ) : null}
          <a href={mapsHref} target="_blank" rel="noopener noreferrer" className={actionClass}>
            <Navigation size={17} aria-hidden="true" className="text-mall-accent" />Directions
          </a>
          {shop.floor ? (
            <Link to={`/floor/${shop.floor.slug}`} className={actionClass}>
              <MapPin size={17} aria-hidden="true" className="text-mall-accent" />Floor {shop.floor.floorNumber}
            </Link>
          ) : null}
        </div>

        {shop.description ? (
          <div className="mt-5 max-w-2xl">
            <p className={`text-sm md:text-base leading-relaxed text-cream/65 ${longAbout && !aboutOpen ? "line-clamp-2" : ""}`}>{shop.description}</p>
            {longAbout ? <button type="button" onClick={() => setAboutOpen((v) => !v)} className="mt-1 text-sm text-mall-accent hover:underline">{aboutOpen ? "Less" : "More"}</button> : null}
          </div>
        ) : null}

        {/* ── Categories in this shop ─────────────────────────────── */}
        {shopCats.length > 0 ? (
          <section aria-label="Categories in this shop" className="mt-7">
            <ul className="flex gap-4 overflow-x-auto md:flex-wrap md:overflow-visible md:gap-6 -mx-4 px-4 md:mx-0 md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <li className="shrink-0 w-[72px] md:w-24">
                <button type="button" onClick={() => setCategory("")} aria-pressed={!category} className="group flex w-full flex-col items-center gap-2 text-center">
                  <span className={`flex h-16 w-16 md:h-20 md:w-20 items-center justify-center rounded-full bg-mall-800 font-display text-sm text-mall-accent ring-1 transition ${!category ? "ring-2 ring-mall-accent" : "ring-cream/10 group-hover:ring-mall-accent"}`}>All</span>
                  <span className="text-xs md:text-sm text-cream/80 leading-tight">All items</span>
                </button>
              </li>
              {shopCats.map((c) => {
                const active = category === c.name;
                return (
                  <li key={c.name} className="shrink-0 w-[72px] md:w-24">
                    <button type="button" onClick={() => setCategory(active ? "" : c.name)} aria-pressed={active} className="group flex w-full flex-col items-center gap-2 text-center">
                      <span className={`flex h-16 w-16 md:h-20 md:w-20 items-center justify-center overflow-hidden rounded-full bg-mall-800 font-display text-2xl md:text-3xl text-mall-accent ring-1 transition ${active ? "ring-2 ring-mall-accent" : "ring-cream/10 group-hover:ring-mall-accent"}`}>
                        {c.image ? <img src={c.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : String(c.name || "?").charAt(0).toUpperCase()}
                      </span>
                      <span className={`text-xs md:text-sm leading-tight line-clamp-2 ${active ? "text-mall-accent" : "text-cream/80"}`}>{c.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* ── Products ───────────────────────────────────────────── */}
        <div className="mt-8 md:mt-10">
          {productsLoadError ? (
            <div role="alert" className="py-16 text-center">
              <Package size={40} className="text-cream/20 mx-auto mb-3" />
              <p className="text-cream/50 font-display text-xl">Products couldn’t be loaded</p>
              <p className="text-cream/30 text-sm mt-1">Please try again in a moment.</p>
              <button onClick={() => setRetry((value) => value + 1)} className="text-mall-accent hover:underline text-sm mt-4">Try again</button>
            </div>
          ) : productsLoading && products.length === 0 ? (
            <div className="py-16 flex justify-center"><div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" /></div>
          ) : products.length === 0 ? (
            <div className="py-16 text-center">
              <Package size={40} className="text-cream/20 mx-auto mb-3" />
              <p className="text-cream/40 font-display text-xl">{category ? `No ${category} here yet` : "No products yet"}</p>
              <p className="text-cream/30 text-sm mt-1">{category ? "Try another category." : "Check back soon — this shop is stocking up."}</p>
              {category ? <button type="button" onClick={() => setCategory("")} className="mt-3 text-sm text-mall-accent hover:underline">Show all items</button> : null}
            </div>
          ) : (
            <>
              {showStrips ? (
                <>
                  <ProductStrip title="Flash Sale" tag="Limited time" products={flashSale} />
                  {badgeGroups.map((g) => (
                    <ProductStrip key={g.badge._id} title={g.badge.sectionHeading} tag={g.badge.sectionTag} products={g.products} />
                  ))}
                </>
              ) : null}
              {remaining.length > 0 ? (
                <section aria-label="Products" className={productsLoading ? "opacity-60 transition" : "transition"}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-cream/10 pb-3">
                    <h2 className="font-display text-lg sm:text-xl text-cream">
                      {category || (showStrips ? "More from this shop" : "All products")}
                      <span className="ml-2 font-mono-tag text-[10px] uppercase tracking-widest text-cream/35">{totalProducts} {totalProducts === 1 ? "item" : "items"}</span>
                    </h2>
                    <label className="flex items-center gap-2 text-xs text-cream/55">
                      Sort
                      <select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className="rounded-full border border-cream/10 bg-mall-800 px-3 py-1.5 text-sm text-cream">
                        {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4">
                    {remaining.map((p) => <StripProductCard key={p._id} product={p} fluid />)}
                  </div>
                </section>
              ) : null}
            </>
          )}

          {page < totalPages && (
            <div className="flex justify-center mt-8">
              <div className="text-center">
                {loadMoreError && <p role="alert" className="mb-2 text-xs text-red-300">Couldn’t load more products. Please try again.</p>}
                <button
                  onClick={loadMoreProducts}
                  disabled={loadingMore}
                  className="px-6 py-2.5 rounded-full border border-cream/15 text-cream/70 text-sm font-medium hover:border-mall-accent hover:text-cream transition disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : loadMoreError ? "Retry loading products" : `Load more (${products.length} of ${totalProducts})`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── More shops on this floor ───────────────────────────── */}
        <OtherShops
          currentShopId={shop._id}
          floorId={shop.floor?._id}
          floorSlug={shop.floor?.slug}
          floorNumber={shop.floor?.floorNumber}
        />
      </div>
    </div>
  );
}
