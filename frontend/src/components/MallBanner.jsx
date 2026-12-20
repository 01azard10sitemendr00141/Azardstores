import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";

// Wide banner at the top of the Mall: adverts set in admin (Hero campaigns, "Mall page banner").
// Without any, it shows the plain title so the page never looks empty.
export default function MallBanner() {
  const [slides, setSlides] = useState([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let active = true;
    api.get("/hero-slides", { params: { placement: "mall" }, timeout: 10_000 })
      .then((res) => { if (active && Array.isArray(res.data)) setSlides(res.data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (slides.length < 2) return undefined;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % slides.length), 6000);
    return () => clearInterval(timer);
  }, [slides.length]);

  const slide = slides[index % Math.max(slides.length, 1)];
  const frame = "relative overflow-hidden bg-mall-800 aspect-[16/9] sm:aspect-[21/9] lg:aspect-[3/1] md:rounded-3xl";

  if (!slide) {
    return (
      <section className={`${frame} flex items-end`} aria-label="The mall">
        <img src="/pics/azard-stores-banner-mobile.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-t from-mall-900 via-mall-900/30 to-transparent" />
        <div className="relative p-5 md:p-8">
          <p className="font-display text-3xl md:text-5xl text-cream">The mall</p>
          <p className="mt-1 text-cream/80 md:text-lg">Explore and find exactly what you need.</p>
        </div>
      </section>
    );
  }

  return (
    <section className={frame} aria-roledescription="carousel" aria-label="Offers and announcements">
      {slide.mediaType === "video" && slide.mediaUrl ? (
        <video key={slide._id} src={slide.mediaUrl} poster={slide.posterUrl || undefined} muted loop autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <img key={slide._id} src={slide.mediaUrl} alt={slide.altText || ""} className="absolute inset-0 h-full w-full object-cover" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-mall-900/90 via-mall-900/30 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5 md:p-8 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-2xl md:text-4xl text-cream leading-tight">{slide.headline}</h2>
          {slide.supportingText ? <p className="mt-1 text-sm md:text-base text-cream/80 line-clamp-2">{slide.supportingText}</p> : null}
        </div>
        <Link to={slide.destination} className="shrink-0 rounded-full bg-mall-accent px-4 py-2 text-sm font-semibold text-mall-900 hover:bg-mall-accentDark transition">{slide.ctaLabel}</Link>
      </div>
      {slides.length > 1 ? (
        <div className="absolute top-3 right-4 flex gap-1.5">
          {slides.map((s, i) => (
            <button key={s._id} type="button" aria-label={`Show offer ${i + 1}`} onClick={() => setIndex(i)} className={`h-1.5 rounded-full transition-all ${i === index % slides.length ? "w-5 bg-mall-accent" : "w-1.5 bg-cream/50"}`} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
