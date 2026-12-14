import StripProductCard from "./StripProductCard";

export default function ProductGrid({ products }) {
  if (!products.length) return null;
  return (
    // 3 across on phones, 4 on iPad, 5 on laptop, two full rows each (6, 8, 10 products).
    <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-4">
      {products.slice(0, 10).map((product, i) => (
        <div key={product._id} className={i >= 8 ? "hidden lg:block" : i >= 6 ? "hidden md:block" : ""}>
          <StripProductCard product={product} priority={i < 3} fluid />
        </div>
      ))}
    </div>
      ))}
    </div>
  );
}
