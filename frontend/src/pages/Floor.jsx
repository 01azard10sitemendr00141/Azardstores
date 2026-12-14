import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Store, Package, ChevronRight } from "lucide-react";
import api from "../api/client";
import Breadcrumbs from "../components/Breadcrumbs";
import FloorIcon from "../components/FloorIcon";
import CategoryChips from "../components/CategoryChips";
import ProductGrid from "../components/ProductGrid";
import { updatePageMetadata } from "../utils/updatePageMetadata";


// A shop as a photo tile: banner or logo fills it, name over the bottom.
function ShopTile({ shop }) {
  const closed = shop.status === "closed";
  const picture = shop.banner || shop.logo;
  return (
    <li>
      <Link to={`/shop/${shop.slug}`} className="group relative block aspect-square overflow-hidden rounded-xl md:rounded-2xl bg-mall-800">
        {picture ? (
          <img src={picture} alt="" loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} className={`absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 ${closed ? "grayscale opacity-60" : ""}`} />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-mall-accent/40"><Store size={32} aria-hidden="true" /></span>
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-mall-900/90 via-mall-900/10 to-transparent" />
        <span className="absolute left-2 right-2 bottom-2 md:left-3 md:right-3 md:bottom-3">
          <span className="block font-display text-sm md:text-base lg:text-lg leading-tight text-cream line-clamp-2">{shop.name}</span>
          {shop.description ? <span className="hidden md:block text-xs text-cream/70 truncate">{shop.description}</span> : null}
        </span>
        {closed ? <span className="absolute top-1.5 right-1.5 md:top-2.5 md:right-2.5 rounded-full bg-mall-900/70 px-2 py-0.5 text-[10px] md:text-[11px] text-cream/80 backdrop-blur-sm">Closed</span> : null}
      </Link>
    </li>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function Floor() {
  const { slug } = useParams();
  const [floor, setFloor] = useState(null);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [shopsLoadError, setShopsLoadError] = useState(false);
  const [floorLoadError, setFloorLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  useEffect(() => {
    if (!floor) return;
    const title = `Floor ${floor.floorNumber}: ${floor.name} | Azard Stores`;
    const description = String(floor.description || `Explore shops and products on Floor ${floor.floorNumber}: ${floor.name} at Azard Stores.`)
      .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    const url = `${window.location.origin}/floor/${encodeURIComponent(floor.slug || slug)}`;
    let image = "";
    if (floor.image) try { image = new URL(floor.image, window.location.origin).href; } catch { image = ""; }
    updatePageMetadata({ title, description, url, image });
  }, [floor, slug]);

  useEffect(() => {
    let active = true;
    let floorLoaded = false;
    setLoading(true);
    setFloor(null);
    setShops([]);
    setCategories([]);
    setProducts([]);
    setShopsLoadError(false);
    setFloorLoadError(false);
    window.scrollTo(0, 0);
    api.get(`/floors/${slug}`).then((res) => {
      if (!active) return null;
      setFloor(res.data);
      floorLoaded = true;
      if (res.data.isActive === false) return null;
      // Extras: the page still works if these fail.
      api.get(`/floors/${slug}/categories`).then((r) => { if (active) setCategories(Array.isArray(r.data) ? r.data : []); }).catch(() => {});
      api.get("/products", { params: { floor: slug, limit: 10 } }).then((r) => {
        const list = Array.isArray(r.data) ? r.data : r.data?.products || [];
        if (active) setProducts(list);
      }).catch(() => {});
      return api.get("/shops", { params: { floor: res.data._id } });
    }).then((shopsRes) => {
      if (active && shopsRes) setShops(shopsRes.data);
    }).catch((err) => {
      if (!active) return;
      if (floorLoaded) setShopsLoadError(true);
      else if (err.response?.status !== 404) setFloorLoadError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, retry]);

  if (loading) {
    return (
      <div className="min-h-screen bg-mall-900 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" />
      </div>
    );
  }

  if (!floor) {
    return (
      <div className="min-h-screen bg-mall-900 flex flex-col items-center justify-center gap-3 px-4">
        <Package size={40} className="text-cream/20" />
        <p className="font-display text-xl text-cream/40">{floorLoadError ? "This floor couldn’t be loaded" : "Floor not found"}</p>
        {floorLoadError && <button onClick={() => setRetry((value) => value + 1)} className="text-mall-accent hover:underline text-sm">Try again</button>}
        <Link to="/directory" className="text-mall-accent hover:underline text-sm">Back to directory</Link>
      </div>
    );
  }

  const openShops = shops.filter((s) => s.status !== "closed");
  const closedShops = shops.filter((s) => s.status === "closed");
  const orderedShops = [...openShops, ...closedShops];

  return (
    <div className="min-h-screen bg-mall-900">
      <Breadcrumbs crumbs={[
        { label: "Mall", to: "/directory" },
        { label: `Floor ${floor.floorNumber}` },
      ]} />
      <div className="max-w-6xl mx-auto md:px-6 md:pt-6">
        <header className="relative overflow-hidden bg-mall-800 aspect-[16/9] sm:aspect-[21/9] lg:aspect-[3/1] md:rounded-3xl flex items-end">
          {floor.image ? (
            <img src={floor.image} alt="" decoding="async" onError={(e) => e.currentTarget.remove()} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-mall-accent/30"><FloorIcon floorNumber={floor.floorNumber} size={96} /></span>
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-mall-900 via-mall-900/40 to-transparent" />
          <div className="relative p-5 md:p-8">
            <p className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Floor {floor.floorNumber}</p>
            <h1 className="font-display text-3xl md:text-5xl text-cream leading-tight">{floor.name}</h1>
            <p className="text-sm md:text-base text-cream/70 mt-1">
              {shops.length} {shops.length === 1 ? "shop" : "shops"}{openShops.length > 0 ? ` · ${openShops.length} open now` : ""}
            </p>
          </div>
        </header>
      </div>
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-7 md:py-10 space-y-9 md:space-y-12">

        {categories.length > 0 ? (
          <section aria-label="Categories on this floor">
            <h2 className="font-display text-xl md:text-2xl text-cream mb-3">On this floor</h2>
            <CategoryChips items={categories} />
          </section>
        ) : null}

        <section aria-label="Shops">
          <h2 className="font-display text-xl md:text-2xl text-cream mb-3">Shops</h2>
          {floor.isActive === false ? (
            <p className="py-6 text-cream/50 text-sm">This floor is closed for now.</p>
          ) : shopsLoadError ? (
            <p className="py-6 text-cream/50 text-sm">The shops couldn’t be loaded. <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-mall-accent hover:underline">Try again</button></p>
          ) : orderedShops.length === 0 ? (
            <p className="py-6 text-cream/50 text-sm">No shops on this floor yet.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4">
              {orderedShops.map((shop) => <ShopTile key={shop._id} shop={shop} />)}
            </ul>
          )}
        </section>

        {products.length > 0 ? (
          <section aria-label="Featured products">
            <h2 className="font-display text-xl md:text-2xl text-cream mb-3">Featured on this floor</h2>
            <ProductGrid products={products} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
