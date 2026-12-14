import { Link } from "react-router-dom";

// One scrolling row on phones, wraps on bigger screens. Flat chips, no boxes.
export default function CategoryChips({ items }) {
  if (!items.length) return null;
  return (
    <ul className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible -mx-4 px-4 md:mx-0 md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((item) => (
        <li key={item.name} className="shrink-0">
          <Link to={`/categories/${encodeURIComponent(item.name)}`} className="block rounded-full bg-mall-800 px-4 py-2 text-sm text-cream/80 hover:bg-mall-700 hover:text-cream transition whitespace-nowrap">
            {item.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
