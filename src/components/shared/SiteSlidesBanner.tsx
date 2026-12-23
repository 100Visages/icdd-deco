import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { NavTab, SiteSlide, SiteSlidePlacement } from '../../types';

interface SiteSlidesBannerProps {
  slides: SiteSlide[];
  placement: SiteSlidePlacement;
  includeAllPages?: boolean;
  onNavigate?: (tab: NavTab) => void;
  className?: string;
}

export const SiteSlidesBanner: React.FC<SiteSlidesBannerProps> = ({
  slides,
  placement,
  includeAllPages = true,
  onNavigate,
  className = '',
}) => {
  const items = useMemo(() => {
    return slides
      .filter(
        (s) =>
          s.published !== false &&
          s.image &&
          (s.placement === placement || (includeAllPages && s.placement === 'all_pages'))
      )
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [slides, placement, includeAllPages]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (index >= items.length) {
      setIndex(0);
    }
  }, [items.length, index]);

  useEffect(() => {
    if (paused || items.length <= 1) return;
    const id = setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, 4500);
    return () => clearInterval(id);
  }, [paused, items.length]);

  if (items.length === 0) return null;

  const active = items[index] || items[0];

  const handlePrev = () => setIndex((prev) => (prev - 1 + items.length) % items.length);
  const handleNext = () => setIndex((prev) => (prev + 1) % items.length);

  return (
    <section
      aria-label={`Slides ${placement}`}
      className={`relative w-full overflow-hidden rounded-[24px] sm:rounded-[30px] border border-white/15 bg-slate-950/90 shadow-2xl select-none ${className}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
        setPaused(true);
      }}
      onTouchEnd={(e) => {
        const endX = e.changedTouches[0]?.clientX ?? null;
        if (touchStartX.current !== null && endX !== null) {
          const delta = touchStartX.current - endX;
          if (Math.abs(delta) > 45) {
            if (delta > 0) handleNext();
            else handlePrev();
          }
        }
        touchStartX.current = null;
        setPaused(false);
      }}
    >
      <div className="relative h-[220px] sm:h-[290px] lg:h-[340px] w-full">
        {items.map((slide, idx) => {
          const isCurrent = idx === index;
          return (
            <img
              key={slide.id}
              src={slide.image}
              alt={slide.title}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
                isCurrent ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.03] pointer-events-none'
              }`}
            />
          );
        })}

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/20" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/35 to-transparent" />

        <div className="relative z-10 h-full flex flex-col justify-end p-5 sm:p-8 lg:p-10 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 mb-2.5">
            {active.category && (
              <span className="px-2.5 py-1 rounded-full bg-slate-950/70 backdrop-blur-md border border-sky-400/35 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#00D7FF]">
                {active.category}
              </span>
            )}
            {active.location && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/15 text-[10px] sm:text-[11px] text-slate-200">
                <MapPin className="w-3 h-3 text-[#00D7FF]" />
                {active.location}
              </span>
            )}
          </div>

          <h3 className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight leading-snug">
            {active.title}
          </h3>
          {active.subtitle && (
            <p className="mt-1.5 text-xs sm:text-sm text-slate-200/95 line-clamp-2 max-w-2xl">
              {active.subtitle}
            </p>
          )}

          {active.ctaLabel && active.ctaTarget && onNavigate && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onNavigate(active.ctaTarget as NavTab)}
                className="px-4 py-2 rounded-full bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/40 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg transition cursor-pointer"
              >
                <span>{active.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Slide précédent"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/55 hover:bg-slate-950/85 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Slide suivant"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-slate-950/55 hover:bg-slate-950/85 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="absolute bottom-4 right-5 z-20 flex items-center gap-1.5">
              {items.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`Aller au slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === index ? 'w-6 bg-[#00D7FF]' : 'w-2 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
