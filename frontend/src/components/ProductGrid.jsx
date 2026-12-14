import StripProductCard from "./StripProductCard";

export default function ProductGrid({ products }) {
  if (!products.length) return null;
  return (
    // 4 products on phones (2 x 2), 5 on iPad, 6 on laptop - always full rows.
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-3 lg:grid-cols-6 lg:gap-4">
      {products.slice(0, 6).map((product, i) => (
        <div key={product._id} className={i === 4 ? "hidden md:block" : i === 5 ? "hidden lg:block" : ""}>
          <StripProductCard product={product} priority={i < 2} />
        </div>
      ))}
    </div>
  );
}
