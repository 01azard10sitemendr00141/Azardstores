import { Link } from "react-router-dom";
import { X } from "lucide-react";

const BENEFITS = [
  ["Track every order", "From stock check to collection, in one place."],
  ["Pay with Store Balance", "Deposits and returns wait for your next order."],
  ["Save items you like", "Come back to them any time."],
  ["Get updates in your bell", "Quotes, payments and pickup reminders."],
];

// Shared shell for Log in, Sign up and the password pages.
// Phone: a clean full-screen form. iPad: the same form centred.
// Laptop: the form on the right, why-an-account on the left.
// (image / quote / subquote are accepted for older callers and ignored.)
export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen bg-mall-900 text-cream lg:grid lg:grid-cols-2">
      <aside className="hidden lg:flex flex-col justify-between border-r border-cream/10 bg-mall-800 px-14 py-12">
        <Link to="/" aria-label="Azard Stores home">
          <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" className="h-16 w-auto object-contain object-left" />
        </Link>
        <div>
          <h2 className="font-display text-4xl leading-tight mb-8">Everything you need.<br />One address.</h2>
          <ul className="space-y-5">
            {BENEFITS.map(([title, text]) => (
              <li key={title} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 w-2 h-2 rounded-full bg-mall-accent shrink-0" />
                <span><span className="block font-semibold">{title}</span><span className="block text-sm text-cream/60">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-cream/50">Azard Stores · Nairobi</p>
      </aside>

      <div className="relative flex min-h-screen items-start justify-center px-5 pb-10 pt-20 md:items-center md:pt-10">
        <Link to="/" aria-label="Continue browsing" className="absolute right-4 top-4 w-11 h-11 rounded-full bg-mall-800 text-cream flex items-center justify-center hover:bg-mall-700 transition">
          <X size={20} aria-hidden="true" />
        </Link>
        <div className="w-full max-w-sm">
          <Link to="/" aria-label="Azard Stores home" className="lg:hidden inline-block mb-6">
            <img src="/pics/azard-stores-logo.webp" alt="Azard Stores" width="256" height="171" className="h-14 w-auto object-contain" />
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
