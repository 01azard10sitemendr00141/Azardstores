import { Link } from "react-router-dom";
import { X } from "lucide-react";

const BENEFITS = [
  ["Track every order", "From stock check to collection, in one place."],
  ["Pay with Store Balance", "Deposits and returns wait for your next order."],
  ["Save items you like", "Come back to them any time."],
  ["Get updates in your bell", "Quotes, payments and pickup reminders."],
];

// Shared shell for Log in, Sign up and the password pages: a full-screen
// wallpaper, the wordmark on top of the form, and on laptop the quote and
// the reasons to have an account on the left.
export default function AuthLayout({ children, quote, subquote, image }) {
  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-14 text-cream bg-mall-900">
      {image ? <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover" /> : null}
      <div className="absolute inset-0 bg-mall-900/80 lg:bg-transparent" />
      <div className="absolute inset-0 hidden lg:block bg-gradient-to-r from-mall-900/50 via-mall-900/40 to-mall-900/90" />
      <div className="absolute inset-0 bg-gradient-to-t from-mall-900/60 to-transparent" />

      <Link to="/" aria-label="Continue browsing" className="absolute right-4 top-4 z-20 w-11 h-11 rounded-full bg-mall-900/70 backdrop-blur-md text-cream flex items-center justify-center hover:bg-mall-800 transition">
        <X size={20} aria-hidden="true" />
      </Link>

      <div className="relative z-10 w-full max-w-5xl mx-auto lg:grid lg:grid-cols-2 lg:gap-16 lg:items-center">
        <div className="hidden lg:block">
          {quote ? <p className="font-display text-4xl xl:text-5xl leading-tight mb-4">{quote}</p> : null}
          {subquote ? <p className="text-cream/60 mb-8">{subquote}</p> : null}
          <ul className="space-y-4">
            {BENEFITS.map(([title, text]) => (
              <li key={title} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 w-2 h-2 rounded-full bg-mall-accent shrink-0" />
                <span><span className="block font-semibold">{title}</span><span className="block text-sm text-cream/60">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <div className="w-full max-w-sm mx-auto lg:mx-0">
          <div className="rounded-2xl border border-cream/10 bg-mall-900/70 backdrop-blur-md p-6 sm:p-8">
            <Link to="/" aria-label="Azard Stores home" className="block mb-5">
              <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" fetchPriority="high" className="mx-auto h-24 w-auto object-contain" />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
