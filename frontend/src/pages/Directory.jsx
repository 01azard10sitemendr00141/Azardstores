import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import FloorIcon from "../components/FloorIcon";
import ProductGrid from "../components/ProductGrid";
import MallBanner from "../components/MallBanner";

function SectionTitle({ children }) {
  return <h2 className="font-display text-xl md:text-2xl text-cream mb-3">{children}</h2>;
}

// The Mall: find a category, pick a floor, or see what is selling. Shops live on the floor pages.
export default function Directory() {
  const [floors, setFloors] = useState([]);
  const [counts, setCounts] = useState({});
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    document.title = "The Mall | Azard Stores";
    setLoading(true);
    setLoadError(false);
    // Categories and products are extras: the page still works without them.
    api.get("/categories", { timeout: 10_000 }).then((res) => {
      if (active) setCategories(Array.isArray(res.data) ? res.data.slice(0, 14) : []);
    }).catch(() => {});
    api.get("/products", { params: { sort: "createdAt", order: "desc", limit: 10 }, timeout: 10_000 }).then((res) => {
      const list = Array.isArray(res.data) ? res.data : res.data?.products || [];
      if (active) setProducts(list);
    }).catch(() => {});
    Promise.all([api.get("/floors"), api.get("/shops")]).then(([floorsRes, shopsRes]) => {
      if (!active) return;
      const grouped = {};
      shopsRes.data.forEach((shop) => {
        const id = shop.floor?._id;
        grouped[id] = (grouped[id] || 0) + 1;
      });
      setFloors(floorsRes.data);
      setCounts(grouped);
      setLoading(false);
    }).catch(() => {
      if (active) { setLoadError(true); setLoading(false); }
    });
    return () => { active = false; };
  }, [attempt]);

  return (
    <div className="bg-mall-900">
      <h1 className="sr-only">The mall</h1>
      <div className="max-w-6xl mx-auto md:px-6 md:pt-6"><MallBanner /></div>
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-7 md:py-10 space-y-9 md:space-y-12">
        {categories.length > 0 ? (
          <section aria-label="Categories">
            <SectionTitle>What are you looking for?</SectionTitle>
            <ul className="flex gap-4 overflow-x-auto md:flex-wrap md:overflow-visible md:gap-6 -mx-4 px-4 md:mx-0 md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((c) => (
                <li key={c._id || c.name} className="shrink-0 w-[72px] md:w-24">
                  <Link to={`/categories/${encodeURIComponent(c.name)}`} className="group flex flex-col items-center gap-2 text-center">
                    <span className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-mall-800 ring-1 ring-cream/10 group-hover:ring-mall-accent transition flex items-center justify-center font-display text-2xl md:text-3xl text-mall-accent overflow-hidden">
                      {c.image ? <img src={c.image} alt="" loading="lazy" className="w-full h-full object-cover" /> : String(c.name || "?").charAt(0).toUpperCase()}
                    </span>
                    <span className="text-xs md:text-sm text-cream/80 leading-tight line-clamp-2">{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="Floors">
          <SectionTitle>Explore the floors</SectionTitle>
          {loading ? (
            <div className="py-10 flex justify-center"><div className="w-6 h-6 border-2 border-mall-accent/30 border-t-mall-accent rounded-full animate-spin" /></div>
          ) : loadError ? (
            <div className="py-6 text-cream/60 text-sm">
              The floors couldn’t be loaded.{" "}
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-mall-accent hover:underline">Try again</button>
            </div>
          ) : (
            <ul className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4">
              {floors.map((floor) => {
                const n = counts[floor._id] || 0;
                return (
                  <li key={floor._id}>
                    <Link to={`/floor/${floor.slug}`} className="group relative block aspect-[3/4] overflow-hidden rounded-xl md:rounded-2xl bg-mall-800">
                      {floor.image ? (
                        <img src={floor.image} alt="" loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center text-mall-accent/40"><FloorIcon floorNumber={floor.floorNumber} size={40} /></span>
                      )}
                      <span className="absolute inset-0 bg-gradient-to-t from-mall-900/90 via-mall-900/20 to-transparent" />
                      <span className="absolute left-2 right-2 bottom-2 md:left-3 md:right-3 md:bottom-3">
                        <span className="block font-mono-tag text-[9px] md:text-[10px] uppercase tracking-widest text-mall-accent">Floor {floor.floorNumber}</span>
                        <span className="block font-display text-sm md:text-base lg:text-lg leading-tight text-cream line-clamp-2">{floor.name}</span>
                      </span>
                      <span className="absolute top-1.5 right-1.5 md:top-2.5 md:right-2.5 rounded-full bg-mall-900/70 px-2 py-0.5 text-[10px] md:text-[11px] text-cream backdrop-blur-sm">{n}<span className="hidden md:inline"> {n === 1 ? "shop" : "shops"}</span></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {products.length > 0 ? (
          <section aria-label="Items for sale">
            <SectionTitle>Our top items for sale</SectionTitle>
            <ProductGrid products={products} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
