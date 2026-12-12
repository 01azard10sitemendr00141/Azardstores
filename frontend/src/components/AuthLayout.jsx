import { Link } from "react-router-dom";
import { X } from "lucide-react";

const BENEFITS = [
  ["Track every order", "From stock check to collection, in one place."],
  ["Pay with Store Balance", "Deposits and returns wait for your next order."],
  ["Save items you like", "Come back to them any time."],
  ["Get updates in your bell", "Quotes, payments and pickup reminders."],
];

// Shared shell for Log in, Sign up and the password pages.
// Phone: the wallpaper is clear at the top with the wordmark on it, then fades
// into navy and the form sits on the fade (no panel, no border).
// iPad and laptop: the wallpaper stays sharp on the left and the form sits on
// a frosted full-height strip on the right with one thin line on its left edge.
export default function AuthLayout({ children, quote, subquote, image }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-mall-900 text-cream md:flex-row">
      {image ? <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
      <div aria-hidden="true" className="absolute inset-0 bg-mall-900/20" />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-mall-900/60 to-transparent md:hidden" />
      <div aria-hidden="true" className="absolute inset-0 hidden bg-gradient-to-t from-mall-900/70 via-transparent to-transparent md:block" />

      <Link to="/" aria-label="Continue browsing" className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-mall-900/50 text-cream backdrop-blur-md transition hover:bg-mall-900/70">
        <X size={20} aria-hidden="true" />
      </Link>

      {/* Phone: the wordmark over the clear photo */}
      <div className="relative z-10 flex h-[30vh] min-h-[190px] items-center justify-center pt-6 md:hidden">
        <Link to="/" aria-label="Azard Stores home">
          <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" fetchPriority="high" className="h-28 w-auto object-contain" />
        </Link>
      </div>

      {/* Laptop: quote and reasons to join, over the sharp photo */}
      <div className="relative z-10 hidden flex-1 flex-col justify-end px-12 pb-16 lg:flex xl:px-16">
        {quote ? <p className="mb-3 max-w-xl font-display text-4xl leading-tight xl:text-5xl">{quote}</p> : null}
        {subquote ? <p className="mb-8 max-w-md text-cream/75">{subquote}</p> : null}
        <ul className="max-w-md space-y-4">
          {BENEFITS.map(([title, text]) => (
            <li key={title} className="flex gap-3">
              <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-mall-accent" />
              <span><span className="block font-semibold">{title}</span><span className="block text-sm text-cream/70">{text}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="hidden flex-1 md:block lg:hidden" aria-hidden="true" />

      <section className="relative z-10 -mt-10 w-full flex-1 bg-gradient-to-b from-transparent via-mall-900/90 to-mall-900 px-6 pb-12 pt-20 sm:px-10 md:mt-0 md:flex md:min-h-screen md:w-[440px] md:flex-none md:flex-col md:justify-center md:border-l md:border-cream/25 md:bg-none md:bg-mall-900/45 md:px-10 md:py-16 md:backdrop-blur-xl lg:w-[500px]">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" aria-label="Azard Stores home" className="mb-6 hidden md:block">
            <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" className="mx-auto h-24 w-auto object-contain" />
          </Link>
          {children}
        </div>
      </section>
    </div>
  );
}
