import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Store, Package, ChevronRight } from "lucide-react";
import api from "../api/client";
import Breadcrumbs from "../components/Breadcrumbs";
import FloorIcon from "../components/FloorIcon";
import CategoryChips from "../components/CategoryChips";
import ProductGrid from "../components/ProductGrid";
import { updatePageMetadata } from "../utils/updatePageMetadata";


// A shop as a plain row: logo, name, one line, arrow.
function ShopRow({ shop }) {
  const closed = shop.status === "closed";
  return (
    <li className="border-b border-cream/10">
      <Link to={`/shop/${shop.slug}`} className="group flex items-center gap-4 py-3.5">
        <span className="w-12 h-12 shrink-0 rounded-full bg-mall-800 overflow-hidden flex items-center justify-center text-mall-accent">
          {shop.logo || shop.banner ? (
            <img src={shop.logo || shop.banner} alt="" loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} className="w-full h-full object-cover" />
          ) : <Store size={20} aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg text-cream group-hover:text-mall-accent transition truncate">{shop.name}</span>
          {shop.description ? <span className="block text-sm text-cream/50 truncate">{shop.description}</span> : null}
        </span>
        {closed ? <span className="font-mono-tag text-[10px] uppercase text-cream/50 shrink-0">Closed</span> : null}
        <ChevronRight size={18} aria-hidden="true" className="text-cream/30 shrink-0 group-hover:text-mall-accent transition" />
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
      api.get("/products", { params: { floor: slug, limit: 8 } }).then((r) => {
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
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-10 space-y-9 md:space-y-12">
        <header className="flex items-center gap-4">
          <span className="w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-full bg-mall-800 text-mall-accent flex items-center justify-center">
            <FloorIcon floorNumber={floor.floorNumber} size={26} />
          </span>
          <div className="min-w-0">
            <p className="font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Floor {floor.floorNumber}</p>
            <h1 className="font-display text-3xl md:text-4xl text-cream leading-tight">{floor.name}</h1>
            <p className="text-sm text-cream/50 mt-0.5">
              {shops.length} {shops.length === 1 ? "shop" : "shops"}{openShops.length > 0 ? ` · ${openShops.length} open now` : ""}
            </p>
          </div>
        </header>

        {categories.length > 0 ? (
          <section aria-label="Categories on this floor">
            <h2 className="font-display text-xl md:text-2xl text-cream mb-3">On this floor</h2>
            <CategoryChips items={categories} />
          </section>
        ) : null}

        <section aria-label="Shops">
          <h2 className="font-display text-xl md:text-2xl text-cream mb-1">Shops</h2>
          {floor.isActive === false ? (
            <p className="py-6 text-cream/50 text-sm">This floor is closed for now.</p>
          ) : shopsLoadError ? (
            <p className="py-6 text-cream/50 text-sm">The shops couldn’t be loaded. <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-mall-accent hover:underline">Try again</button></p>
          ) : orderedShops.length === 0 ? (
            <p className="py-6 text-cream/50 text-sm">No shops on this floor yet.</p>
          ) : (
            <ul className="md:grid md:grid-cols-2 md:gap-x-10">
              {orderedShops.map((shop) => <ShopRow key={shop._id} shop={shop} />)}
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
