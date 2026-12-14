import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import api from "../api/client";
import FloorIcon from "../components/FloorIcon";
import CategoryChips from "../components/CategoryChips";
import ProductGrid from "../components/ProductGrid";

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
    api.get("/products", { params: { sort: "createdAt", order: "desc", limit: 8 }, timeout: 10_000 }).then((res) => {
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
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-10 space-y-9 md:space-y-12">
        <header>
          <h1 className="font-display text-3xl md:text-4xl text-cream">The mall</h1>
          <p className="mt-1.5 text-cream/60 md:text-lg">Explore and find exactly what you need.</p>
        </header>

        {categories.length > 0 ? (
          <section aria-label="Categories">
            <SectionTitle>What are you looking for?</SectionTitle>
            <CategoryChips items={categories} />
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
            <ul className="md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-x-10">
              {floors.map((floor) => {
                const n = counts[floor._id] || 0;
                return (
                  <li key={floor._id} className="border-b border-cream/10">
                    <Link to={`/floor/${floor.slug}`} className="group flex items-center gap-4 py-4">
                      <span className="w-10 h-10 shrink-0 rounded-full bg-mall-800 text-mall-accent flex items-center justify-center">
                        <FloorIcon floorNumber={floor.floorNumber} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono-tag text-[10px] uppercase tracking-widest text-mall-accent">Floor {floor.floorNumber}</span>
                        <span className="block font-display text-lg text-cream group-hover:text-mall-accent transition truncate">{floor.name}</span>
                      </span>
                      <span className="text-xs text-cream/50 shrink-0">{n} {n === 1 ? "shop" : "shops"}</span>
                      <ChevronRight size={18} aria-hidden="true" className="text-cream/30 shrink-0 group-hover:text-mall-accent transition" />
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
