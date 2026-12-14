import { Link } from "react-router-dom";
import { Mail, Phone } from "lucide-react";
import { useSettings } from "../context/SettingsContext";
import { formatPhoneDisplay } from "../utils/formatPhone";

const HELP_LINKS = [
  { label: "How it works", to: "/how-it-works" },
  { label: "Delivery", to: "/delivery" },
  { label: "Returns", to: "/returns" },
  { label: "FAQs", to: "/faq" },
  { label: "Contact", to: "/contact" },
];

// Slim footer: wordmark, one row of help links, one WhatsApp button with the
// phone and email, and the small legal line. Shopping links live on the Shop page.
export default function Footer() {
  const { settings } = useSettings();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-cream/10 bg-mall-900 text-cream">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-4">
          <Link to="/" aria-label="Azard Stores home" className="w-fit">
            <img src="/pics/azard-stores-wordmark.webp" alt="Azard Stores" width="640" height="320" loading="lazy" decoding="async" className="h-14 w-auto object-contain object-left" />
          </Link>
          <nav aria-label="Help" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-cream/70">
            {HELP_LINKS.map((link) => (
              <Link key={link.to} to={link.to} className="transition hover:text-cream">{link.label}</Link>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3 md:items-end">
          <a
            href={`https://wa.me/${settings.whatsappNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-semibold text-mall-900 transition hover:brightness-110"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4 shrink-0">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
              <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.127 1.532 5.86L.057 23.857l6.174-1.448A11.934 11.934 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.001-1.366l-.36-.214-3.664.86.876-3.565-.233-.375A9.818 9.818 0 1112 21.818z" />
            </svg>
            Chat on WhatsApp
          </a>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-cream/70 md:justify-end">
            <a href={`tel:+${settings.whatsappNumber}`} className="inline-flex items-center gap-2 transition hover:text-cream">
              <Phone size={14} aria-hidden="true" className="text-mall-accent" />{formatPhoneDisplay(settings.whatsappNumber)}
            </a>
            {settings.contactEmail ? (
              <a href={`mailto:${settings.contactEmail}`} className="inline-flex items-center gap-2 transition hover:text-cream">
                <Mail size={14} aria-hidden="true" className="text-mall-accent" />{settings.contactEmail}
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <div className="border-t border-cream/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-cream/50 sm:flex-row sm:px-6">
          <p>© {year} Azard Stores · Nairobi, Kenya</p>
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
