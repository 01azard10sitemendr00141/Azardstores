import { Link } from "react-router-dom";
import { X } from "lucide-react";

const BENEFITS = [
  ["Track every order", "From stock check to collection, in one place."],
  ["Pay with Store Balance", "Deposits and returns wait for your next order."],
  ["Save items you like", "Come back to them any time."],
  ["Get updates in your bell", "Quotes, payments and pickup reminders."],
];

// Shared shell for Log in, Sign up and the password pages.
// The wallpaper stays full-screen and sharp. The form sits on a frosted strip
// (it blurs the photo behind it): a bordered panel around the form on a phone,
// the full-height right side on iPad and laptop with one thin line on its left.
export default function AuthLayout({ children, quote, subquote, image }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-mall-900 text-cream md:items-stretch md:justify-start">
      {image ? <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
      <div aria-hidden="true" className="absolute inset-0 bg-mall-900/25" />
      <div aria-hidden="true" className="absolute inset-0 hidden md:block bg-gradient-to-t from-mall-900/70 via-transparent to-transparent" />

      <Link to="/" aria-label="Continue browsing" className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-mall-900/50 text-cream backdrop-blur-md transition hover:bg-mall-900/70">
        <X size={20} aria-hidden="true" />
      </Link>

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

      <section className="relative z-10 mx-4 my-16 w-full max-w-md rounded-2xl border border-cream/25 bg-mall-900/40 px-6 py-8 backdrop-blur-xl sm:px-8 md:m-0 md:flex md:min-h-screen md:w-[440px] md:max-w-none md:shrink-0 md:flex-col md:justify-center md:rounded-none md:border-0 md:border-l md:bg-mall-900/45 md:px-10 md:py-16 lg:w-[500px]">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" aria-label="Azard Stores home" className="mb-6 block">
            <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" fetchPriority="high" className="mx-auto h-24 w-auto object-contain" />
          </Link>
          {children}
        </div>
      </section>
    </div>
  );
}
