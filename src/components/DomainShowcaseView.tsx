import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  FileText,
  Heart,
  LayoutGrid,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { Project, RealisationCategory } from '../types';
import { RealisationPhotoItem } from '../data/projects';
import { useLikes } from '../utils/useLikes';

interface DomainShowcaseViewProps {
  selectedCategory: RealisationCategory;
  photos: RealisationPhotoItem[];
  onSelectCategory: (cat: RealisationCategory) => void;
  onOpenPhoto: (index: number) => void;
  onSwitchToGrid: () => void;
  onBackHome?: () => void;
  openQuoteModal: (project?: Project) => void;
}

export const DOMAIN_SHOWCASE_META: {
  id: RealisationCategory;
  shortLabel: string;
  title: string;
}[] = [
  { id: 'Décoration', shortLabel: 'Salons', title: 'Décoration Salons' },
  { id: 'Bureaux', shortLabel: 'Bureaux', title: 'Décoration Bureau' },
  { id: 'Cuisines', shortLabel: 'Cuisines', title: 'Cuisines sur Mesure' },
  { id: 'Staff', shortLabel: 'Staff', title: 'Staff & Faux-Plafonds' },
  { id: 'Portes', shortLabel: 'Portes', title: 'Portes & Menuiserie' },
  { id: 'Chambres', shortLabel: 'Chambres', title: 'Chambres & Suites' },
  { id: 'Meubles', shortLabel: 'Meubles', title: 'Meubles sur Mesure' },
  { id: 'Appartements', shortLabel: 'Appartements', title: 'Appartements & Villas' },
];

export function formatDomainPriceEstimate(photo: RealisationPhotoItem): string {
  if (photo.priceEstimateLabel && photo.priceEstimateLabel.trim()) {
    return photo.priceEstimateLabel.trim();
  }
  if (typeof photo.startingPrice === 'number' && photo.startingPrice > 0) {
    return `Estimation devis : Dès ${photo.startingPrice} $`;
  }
  if (photo.budgetRange) {
    return `Estimation devis : ${photo.budgetRange}`;
  }
  return 'Estimation sur devis';
}

export function chunkPhotosIntoPairs<T>(items: T[]): T[][] {
  const pairs: T[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    pairs.push(items.slice(i, i + 2));
  }
  return pairs;
}

export const DomainShowcaseView: React.FC<DomainShowcaseViewProps> = ({
  selectedCategory,
  photos,
  onSelectCategory,
  onOpenPhoto,
  onSwitchToGrid,
  onBackHome,
  openQuoteModal,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [isBarsVisible, setIsBarsVisible] = useState(true);
  const scrollStopTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reappearTimerRef = useRef<NodeJS.Timeout | null>(null);
  const { isLiked, getLikesCount, toggleLike } = useLikes();

  const pairs = useMemo(() => chunkPhotosIntoPairs(photos), [photos]);
  const activeDomainMeta =
    DOMAIN_SHOWCASE_META.find((d) => d.id === selectedCategory) || DOMAIN_SHOWCASE_META[0];

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el || el.clientHeight <= 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeScreenIdx) {
      setActiveScreenIdx(idx);
    }

    // Hide bars immediately on scroll
    setIsBarsVisible(false);

    // Clear existing timers
    if (scrollStopTimerRef.current) clearTimeout(scrollStopTimerRef.current);
    if (reappearTimerRef.current) clearTimeout(reappearTimerRef.current);

    // When scrolling stops, wait 2 seconds then show bars back smoothly
    scrollStopTimerRef.current = setTimeout(() => {
      reappearTimerRef.current = setTimeout(() => {
        setIsBarsVisible(true);
      }, 2000); // 2 seconds delay after scroll stops
    }, 200);
  };

  const scrollToNextScreen = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const nextTop = (activeScreenIdx + 1) * el.clientHeight;
    el.scrollTo({ top: nextTop, behavior: 'smooth' });
  };

  return (
    <div className="relative w-full h-full min-h-0 bg-slate-950 overflow-hidden select-none">
      {/* Floating Domain Chrome Bar positioned safely below TopBar with light glassmorphism & auto-hide/2s timeout */}
      <div
        className={`fixed top-[62px] sm:top-[76px] inset-x-0 z-20 px-2.5 sm:px-5 pointer-events-none transition-all duration-500 transform ${
          isBarsVisible ? 'translate-y-0 opacity-100' : '-translate-y-12 opacity-0 pointer-events-none'
        }`}
      >
        <div className="max-w-[1720px] mx-auto flex flex-col gap-2 pointer-events-auto">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-950/35 backdrop-blur-xl border border-white/12 shadow-xl">
            <div className="flex items-center gap-2 min-w-0">
              {onBackHome && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#00D7FF]" />
                  <span className="hidden sm:inline">Accueil</span>
                </button>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#00D7FF] shrink-0" />
                  <h1 className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {activeDomainMeta.title}
                  </h1>
                  <span className="text-[10px] font-mono text-sky-200/90 bg-white/10 px-1.5 py-0.5 rounded-md shrink-0">
                    {photos.length}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {pairs.length > 1 && (
                <span className="hidden sm:inline-flex px-2.5 py-1 rounded-xl bg-white/10 border border-white/10 text-[10px] font-mono text-slate-200">
                  Écran {Math.min(activeScreenIdx + 1, pairs.length)} / {pairs.length}
                </span>
              )}
              <button
                type="button"
                onClick={onSwitchToGrid}
                className="h-8 px-2.5 sm:px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                title="Basculer en vue grille"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
                <span className="hidden sm:inline">Grille</span>
              </button>
              <button
                type="button"
                onClick={() => openQuoteModal(photos[activeScreenIdx * 2]?.project)}
                className="h-8 px-3 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/40 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md transition"
              >
                <FileText className="w-3.5 h-3.5 text-sky-200" />
                <span>Devis</span>
              </button>
            </div>
          </div>

          {/* Domain Switcher Strip with light glassmorphism */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {DOMAIN_SHOWCASE_META.map((dom) => {
              const isActive = selectedCategory === dom.id;
              return (
                <button
                  key={dom.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(dom.id);
                    setActiveScreenIdx(0);
                    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition cursor-pointer shrink-0 border ${
                    isActive
                      ? 'bg-[#005EA6]/90 backdrop-blur-md text-white border-sky-400/60 shadow-md'
                      : 'bg-slate-950/35 backdrop-blur-xl text-slate-200 border-white/12 hover:bg-slate-900/50'
                  }`}
                >
                  {dom.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty state if domain currently has 0 published photos */}
      {pairs.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white">
          <Sparkles className="w-8 h-8 text-[#00D7FF] mb-3" />
          <h2 className="text-lg font-bold">Aucune réalisation dans « {activeDomainMeta.title} »</h2>
          <p className="text-xs text-slate-300 mt-1 max-w-sm">
            Ajoutez des photos depuis Administration &gt; Page d’accueil &gt; Images Domaines, ou explorez un autre domaine.
          </p>
          <button
            type="button"
            onClick={onSwitchToGrid}
            className="mt-4 px-5 py-2.5 rounded-full bg-[#005EA6] text-white text-xs font-bold border border-sky-400/40 cursor-pointer"
          >
            Voir tout le portfolio
          </button>
        </div>
      ) : (
        /* Full-Screen 2-Blocks-Per-Screen Snap Container */
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="w-full h-full overflow-y-auto snap-y snap-mandatory scrollbar-none"
        >
          {pairs.map((pair, screenIdx) => {
            const isSingle = pair.length === 1;
            return (
              <section
                key={`${selectedCategory}-screen-${screenIdx}`}
                aria-label={`${activeDomainMeta.title} - Écran ${screenIdx + 1}`}
                className={`relative w-full h-[100dvh] min-h-[100dvh] snap-start snap-always grid overflow-hidden bg-slate-950 ${
                  isSingle
                    ? 'grid-cols-1 grid-rows-1'
                    : 'grid-cols-1 grid-rows-2 md:grid-cols-2 md:grid-rows-1'
                }`}
              >
                {pair.map((photo, slotIdx) => {
                  const globalIdx = screenIdx * 2 + slotIdx;
                  const liked = isLiked(photo.id);
                  const likesCount = getLikesCount(photo.id);
                  const priceText = formatDomainPriceEstimate(photo);
                  const needsBottomDockClearance = isSingle || slotIdx === 1;

                  return (
                    <article
                      key={photo.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenPhoto(globalIdx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenPhoto(globalIdx);
                        }
                      }}
                      className={`group relative w-full h-full overflow-hidden cursor-pointer bg-slate-950 focus:outline-none ${
                        !isSingle && slotIdx === 0
                          ? 'border-b md:border-b-0 md:border-r border-white/20'
                          : ''
                      }`}
                    >
                      {/* Full-bleed image taking 100% of its split block with smooth zoom/movement effect */}
                      <img
                        src={photo.image}
                        alt={`${photo.title} — ${photo.location}`}
                        loading={screenIdx === 0 ? 'eager' : 'lazy'}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-1000 ease-out group-hover:scale-110 group-active:scale-105 scale-100"
                      />

                      {/* Measured gradient scrim for guaranteed legibility */}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/25 to-slate-950/45 pointer-events-none" />

                      {/* Overlay info: Title, Address & Devis Price Estimate */}
                      <div
                        className={`relative z-10 w-full h-full flex flex-col justify-end p-4 sm:p-7 ${
                          needsBottomDockClearance ? 'pb-24 md:pb-8' : 'pb-4 sm:pb-8'
                        }`}
                      >
                        <div className="flex items-end justify-between gap-3">
                          <div className="space-y-1.5 min-w-0 flex-1">
                            {/* Devis Price Estimate Pill */}
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#005EA6]/90 backdrop-blur-md border border-sky-300/45 text-[11px] sm:text-xs font-extrabold text-white shadow-lg">
                              <span>{priceText}</span>
                            </div>

                            {/* Title */}
                            <h2 className="font-display text-lg sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] line-clamp-2 group-hover:text-sky-200 transition-colors">
                              {photo.title}
                            </h2>

                            {/* Address (e.g. Gombe, Kinshasa) */}
                            <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-200 font-medium drop-shadow">
                              <MapPin className="w-3.5 h-3.5 text-[#00D7FF] shrink-0" />
                              <span className="truncate">{photo.location || 'Gombe, Kinshasa'}</span>
                            </div>
                          </div>

                          {/* Like & Open actions */}
                          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLike(photo.id);
                              }}
                              aria-label={liked ? "Retirer le J'aime" : "J'aime cette réalisation"}
                              className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition cursor-pointer ${
                                liked
                                  ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                  : 'bg-slate-950/65 hover:bg-slate-900 border-white/20 text-white'
                              }`}
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${liked ? 'fill-rose-400 text-rose-400' : 'text-rose-400'}`}
                              />
                              <span className="font-mono text-[11px]">{likesCount}</span>
                            </button>

                            <span className="h-9 px-3.5 rounded-full bg-white text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 shadow-lg group-hover:bg-sky-200 transition">
                              <span>Voir</span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#005EA6]" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}

                {/* Next screen hint when more pairs exist below */}
                {screenIdx < pairs.length - 1 && (
                  <button
                    type="button"
                    onClick={scrollToNextScreen}
                    aria-label="Écran suivant"
                    className="hidden md:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-white/90 text-[10px] font-bold items-center gap-1 backdrop-blur-md cursor-pointer"
                  >
                    <span>Suite ({screenIdx + 2}/{pairs.length})</span>
                    <ChevronDown className="w-3.5 h-3.5 text-[#00D7FF] animate-bounce" />
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
