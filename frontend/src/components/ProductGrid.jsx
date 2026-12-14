import StripProductCard from "./StripProductCard";

export default function ProductGrid({ products }) {
  if (!products.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {products.map((product, i) => <StripProductCard key={product._id} product={product} priority={i < 2} />)}
    </div>
  );
}
