import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, Clock, Mail, MapPin, Phone, RotateCcw, ShieldCheck } from "lucide-react";
import { useSettings } from "../context/SettingsContext";
import { formatPhoneDisplay } from "../utils/formatPhone";

const FALLBACK_EMAIL = "hello@azardstores.com";
const MAPS_URL = "https://www.google.com/maps/search/?api=1&query=Dominion+Expo+Centre+Tom+Mboya+Street+Nairobi";

const TRUST = [
  { icon: MapPin, title: "Pickup zone, free", text: "Collect in Nairobi CBD" },
  { icon: ShieldCheck, title: "Pay securely", text: "M-Pesa or card" },
  { icon: RotateCcw, title: "Returns in 5 days", text: "Easy, with Store Balance" },
  { icon: CheckCircle, title: "Stock checked first", text: "Before you pay" },
];

const SHOP_LINKS = [
  { label: "Mall directory", to: "/directory" },
  { label: "Flash sales", to: "/search?flashSale=true" },
  { label: "Track your order", to: "/track-order" },
  { label: "Saved items", to: "/wishlist" },
  { label: "Request an item", to: "/contact" },
];

const HELP_LINKS = [
  { label: "How it works", to: "/how-it-works" },
  { label: "Delivery", to: "/delivery" },
  { label: "Returns and exchanges", to: "/returns" },
  { label: "FAQs", to: "/faq" },
  { label: "Contact us", to: "/contact" },
];

const HOURS = [
  ["Mon to Fri", "9am to 7pm"],
  ["Saturday", "10am to 7pm"],
  ["Sunday", "Closed"],
];

const SOCIALS = [
  {
    label: "Instagram",
    href: "https://www.instagram.com/azardstores",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
        <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/azardstores",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
  {
    label: "TikTok",
    href: "https://www.tiktok.com/@azardstores",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
        <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
      </svg>
    ),
  },
];

const WHATSAPP_PATHS = [
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z",
  "M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.127 1.532 5.86L.057 23.857l6.174-1.448A11.934 11.934 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.001-1.366l-.36-.214-3.664.86.876-3.565-.233-.375A9.818 9.818 0 1112 21.818z",
];

// The real logo files live in public/pics/payments (mpesa.svg, visa.svg,
// mastercard.svg). Until a file is there, a plain text tag shows instead.
function PaymentMark({ file, label }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <span className="flex h-8 items-center rounded-md border border-cream/15 px-2.5 text-xs text-cream/70">{label}</span>;
  return (
    <span className="flex h-8 items-center rounded-md bg-white px-2">
      <img src={`/pics/payments/${file}`} alt={label} height="20" loading="lazy" decoding="async" onError={() => setMissing(true)} className="h-5 w-auto object-contain" />
    </span>
  );
}

const PAYMENTS = [
  { file: "mpesa.svg", label: "M-Pesa" },
  { file: "visa.svg", label: "Visa" },
  { file: "mastercard.svg", label: "Mastercard" },
];

const ICON_BUTTON = "flex h-10 w-10 items-center justify-center rounded-full bg-mall-800 text-cream transition hover:bg-mall-accent hover:text-mall-900";

function FooterLinks({ title, links }) {
  return (
    <div>
      <h3 className="mb-4 font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">{title}</h3>
      <ul className="space-y-2.5">
        {links.map((link) => (
          <li key={link.label}>
            <Link to={link.to} className="text-sm text-cream/70 transition hover:text-cream">{link.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Footer() {
  const { settings } = useSettings();
  const year = new Date().getFullYear();
  const email = settings.contactEmail || FALLBACK_EMAIL;

  return (
    <footer className="border-t border-cream/10 bg-mall-900 text-cream">
      {/* Trust strip */}
      <div className="border-b border-cream/10">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-5 px-4 py-6 sm:px-6 lg:grid-cols-4">
          {TRUST.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mall-800 text-mall-accent"><Icon size={18} aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold leading-tight">{title}</span><span className="block text-xs text-cream/60">{text}</span></span>
            </li>
          ))}
        </ul>
      </div>

      {/* Main */}
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.3fr_1fr_1fr_1.4fr] lg:gap-8">
        <div>
          <Link to="/" aria-label="Azard Stores home" className="inline-block">
            <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" loading="lazy" decoding="async" className="h-20 w-auto object-contain object-left" />
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-cream/70">
            Electronics, lifestyle, home and more, from many shops in one place. We check stock before you pay.
          </p>
          <div className="mt-5">
            <p className="mb-2 text-xs text-cream/60">We accept</p>
            <div className="flex flex-wrap gap-2">
              {PAYMENTS.map((m) => <PaymentMark key={m.file} {...m} />)}
            </div>
          </div>
        </div>

        <FooterLinks title="Shop" links={SHOP_LINKS} />
        <FooterLinks title="Help" links={HELP_LINKS} />

        <div className="sm:col-span-2 lg:col-span-1">
          <h3 className="mb-4 font-mono-tag text-[11px] uppercase tracking-widest text-mall-accent">Visit us</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm text-cream/70 lg:grid-cols-1">
            <a href={MAPS_URL} target="_blank" rel="noopener noreferrer" className="flex items-start gap-2.5 transition hover:text-cream">
              <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-mall-accent" />
              <span>Dominion Expo Centre<br />Tom Mboya Street, Nairobi<br /><span className="text-mall-accent">Get directions</span></span>
            </a>
            <div className="flex items-start gap-2.5">
              <Clock size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-mall-accent" />
              <dl className="space-y-0.5">
                {HOURS.map(([day, time]) => (
                  <div key={day} className="leading-snug"><dt className="inline text-cream/60">{day}: </dt><dd className="inline">{time}</dd></div>
                ))}
              </dl>
            </div>
            <a href={`mailto:${email}`} className="flex items-start gap-2.5 break-all transition hover:text-cream"><Mail size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-mall-accent" />{email}</a>
            <a href={`tel:+${settings.whatsappNumber}`} className="flex items-start gap-2.5 transition hover:text-cream"><Phone size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-mall-accent" />{formatPhoneDisplay(settings.whatsappNumber)}</a>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {SOCIALS.map((social) => (
              <a key={social.label} href={social.href} target="_blank" rel="noopener noreferrer" aria-label={`Azard Stores on ${social.label}`} className={ICON_BUTTON}>
                {social.icon}
              </a>
            ))}
            <a href={`https://wa.me/${settings.whatsappNumber}`} target="_blank" rel="noopener noreferrer" aria-label="Chat with Azard Stores on WhatsApp" className={`${ICON_BUTTON} text-[#25D366] hover:bg-[#25D366] hover:text-mall-900`}>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">{WHATSAPP_PATHS.map((d) => <path key={d.slice(0, 12)} d={d} />)}</svg>
            </a>
            <span className="text-xs text-cream/50">@azardstores</span>
          </div>
        </div>
      </div>

      {/* Bottom band: one row */}
      <div className="border-t border-cream/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 text-xs text-cream/50 sm:px-6">
          <p>© {year} Azard Stores</p>
          <p className="flex items-center gap-4">
            <Link to="/privacy" className="transition hover:text-cream/80">Privacy</Link>
            <Link to="/terms" className="transition hover:text-cream/80">Terms</Link>
            <Link to="/cookies" className="transition hover:text-cream/80">Cookies</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
