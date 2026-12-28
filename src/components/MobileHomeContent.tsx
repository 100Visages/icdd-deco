import React, { useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  Armchair,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChefHat,
  ChevronDown,
  Compass,
  DoorClosed,
  Layers,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Paintbrush,
  Phone,
  PhoneCall,
  ShoppingBag,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { HomepageConfig, HomepageDomainKey, NavTab, Project, RealisationCategory, ServiceItem } from '../types';
import { ICDD_ASSETS, ICDD_PROJECTS } from '../data/projects';
import { mergeHomepageConfig, useServices, useShopProducts } from '../utils/useAppData';
import { useAuth } from '../context/AuthContext';
import { buildServiceWhatsAppMessage, openWhatsAppChat } from '../utils/whatsapp';
import { ScrollRevealCard } from './shared/ScrollRevealCard';
import { SiteSlidesBanner } from './shared/SiteSlidesBanner';
import icddOfficialLogo from '../assets/images/icdd.jpeg';
import { SiteSlide } from '../types';

interface MobileHomeContentProps {
  featuredProject: Project;
  projects: Project[];
  homeCategoryFilter: RealisationCategory;
  setHomeCategoryFilter: (cat: RealisationCategory) => void;
  onOpenProject: (project: Project) => void;
  openQuoteModal: () => void;
  setActiveTab: (tab: NavTab) => void;
  onExploreCategory: (cat: RealisationCategory) => void;
  homepageConfig?: HomepageConfig | null;
  siteSlides?: SiteSlide[];
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

const SERVICE_ICONS: Record<string, React.ElementType> = {
  Compass,
  Sparkles,
  Layers,
  Paintbrush,
  LayoutGrid,
  UserCheck,
};

interface SafeImageProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  titleForFallback?: string;
}

const SafeMediaImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc = '/realisations/icdd_realisation_19.jpg',
  alt,
  className = '',
  titleForFallback,
}) => {
  const [failedStage, setFailedStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFailedStage(0);
  }, [src, fallbackSrc]);

  if (failedStage === 2) {
    return (
      <div
        className="w-full h-full bg-gradient-to-br from-slate-900 via-[#00315a] to-slate-950 flex flex-col items-center justify-center p-4 text-center"
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-6 h-6 text-[#00D7FF] mb-2" />
        <span className="text-xs font-medium text-white/85 line-clamp-2">
          {titleForFallback || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={failedStage === 1 ? fallbackSrc : src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailedStage((prev) => (prev === 0 ? 1 : 2))}
    />
  );
};

interface UniverseItem {
  id: RealisationCategory;
  indexLabel: string;
  kicker: string;
  title: string;
  shortDesc: string;
  craftDetails: string;
  startingLabel: string;
  image: string;
  fallbackSrc: string;
  icon: React.ElementType;
}

const HOME_UNIVERSES: UniverseItem[] = [
  {
    id: 'Décoration',
    indexLabel: '01',
    kicker: 'Salons & Réceptions',
    title: 'Salons Contemporains & Royaux',
    shortDesc: 'Stuc vénitien, marbre et gorges LED sur mesure pour vos espaces de vie.',
    craftDetails: 'Stuc vénitien · Gorges LED · Marbre',
    startingLabel: 'Dès 350 $',
    image: ICDD_ASSETS.r7,
    fallbackSrc: '/realisations/icdd_realisation_19.jpg',
    icon: Sparkles,
  },
  {
    id: 'Cuisines',
    indexLabel: '02',
    kicker: 'Art Culinaire',
    title: 'Cuisines Épurées sur Mesure',
    shortDesc: 'Plans en quartz, îlots rétroéclairés et caissons hydrofuges haute densité.',
    craftDetails: 'Plans Quartz · Îlot central · Soft-close',
    startingLabel: 'Dès 500 $',
    image: ICDD_ASSETS.cuisine3,
    fallbackSrc: '/realisations/icdd_realisation_22.jpg',
    icon: ChefHat,
  },
  {
    id: 'Staff',
    indexLabel: '03',
    kicker: 'Art du Plâtre',
    title: 'Staff, Rosaces & Faux-Plafonds',
    shortDesc: 'Moulage manuel, corniches sculptées et gorges lumineuses invisibles.',
    craftDetails: 'Plâtre fibré · Corniches · LED doubles',
    startingLabel: 'Dès 250 $',
    image: ICDD_ASSETS.sp3,
    fallbackSrc: '/projects/real_project_1.jpg',
    icon: Layers,
  },
  {
    id: 'Portes',
    indexLabel: '04',
    kicker: 'Menuiserie Noble',
    title: 'Blocs-Portes Isophoniques',
    shortDesc: 'Vantaux pleins acoustiques, charnières 3D invisibles et serrures magnétiques.',
    craftDetails: 'Âme acoustique · Rainurages · Pose précise',
    startingLabel: 'Dès 290 $',
    image: ICDD_ASSETS.porte2,
    fallbackSrc: '/realisations/icdd_realisation_3.jpg',
    icon: DoorClosed,
  },
  {
    id: 'Chambres',
    indexLabel: '05',
    kicker: 'Espace Nuit',
    title: 'Suites & Têtes de Lit Déco',
    shortDesc: 'Panneaux velours, tasseaux bois et dressings rétroéclairés du sol au plafond.',
    craftDetails: 'Têtes de lit · Tasseaux chêne · Dressing LED',
    startingLabel: 'Dès 350 $',
    image: ICDD_ASSETS.chambre5,
    fallbackSrc: '/projects/chambre_deco_1.jpg',
    icon: Compass,
  },
  {
    id: 'Bureaux',
    indexLabel: '06',
    kicker: 'Espaces Pro',
    title: 'Cabinets & Bureaux Dirigeants',
    shortDesc: 'Claustras bois, habillage acoustique feutré et agencement corporate.',
    craftDetails: 'Claustras bois · Acoustique · Lumière',
    startingLabel: 'Dès 350 $',
    image: ICDD_ASSETS.bureau2,
    fallbackSrc: '/projects/bureau_deco_1.jpg',
    icon: LayoutGrid,
  },
  {
    id: 'Meubles',
    indexLabel: '07',
    kicker: 'Mobilier sur Mesure',
    title: 'Meubles TV, Dressings & Buffets',
    shortDesc: 'Meubles suspendus, dressings vitrés et buffets cannelés fabriqués sur mesure.',
    craftDetails: 'Meuble TV · Dressing · Buffet',
    startingLabel: 'Dès 450 $',
    image: ICDD_ASSETS.r17,
    fallbackSrc: '/realisations/icdd_realisation_17.jpg',
    icon: Armchair,
  },
];

const FILTER_OPTIONS: { label: string; cat: RealisationCategory }[] = [
  { label: 'Tout voir', cat: 'Tous' },
  { label: 'Salons', cat: 'Décoration' },
  { label: 'Cuisines', cat: 'Cuisines' },
  { label: 'Staff', cat: 'Staff' },
  { label: 'Portes', cat: 'Portes' },
  { label: 'Chambres', cat: 'Chambres' },
  { label: 'Bureaux', cat: 'Bureaux' },
  { label: 'Meubles', cat: 'Meubles' },
];

export const MobileHomeContent: React.FC<MobileHomeContentProps> = ({
  featuredProject,
  projects,
  homeCategoryFilter,
  setHomeCategoryFilter,
  onOpenProject,
  openQuoteModal,
  setActiveTab,
  onExploreCategory,
  homepageConfig,
  siteSlides = [],
  scrollContainerRef,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { user } = useAuth();
  const { services } = useServices();
  const { products } = useShopProducts();
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(
    services[0]?.id ?? 'architecture-interieure'
  );
  const profileTabTarget: NavTab = user ? 'profil' : 'connexion';

  const resolvedConfig = useMemo(() => mergeHomepageConfig(homepageConfig), [homepageConfig]);

  const homeUniverses = useMemo(() => {
    return HOME_UNIVERSES.map((u) => {
      const ov = resolvedConfig.universeOverrides?.[u.id as HomepageDomainKey];
      if (!ov) return u;
      return {
        ...u,
        title: ov.title || u.title,
        kicker: ov.kicker || u.kicker,
        shortDesc: ov.shortDesc || u.shortDesc,
        craftDetails: ov.craftDetails || u.craftDetails,
        startingLabel: ov.startingLabel || u.startingLabel,
        image: ov.image || u.image,
      };
    });
  }, [resolvedConfig]);

  const liveVisibleProjects = useMemo(() => {
    const source = projects.length > 0 ? projects : ICDD_PROJECTS;
    return source.filter((p) => p.published !== false && !p.archived);
  }, [projects]);

  const activeFeatured = featuredProject || liveVisibleProjects[0] || ICDD_PROJECTS[0];

  const filteredProjects = useMemo(() => {
    if (homeCategoryFilter === 'Tous') {
      return liveVisibleProjects.slice(0, 8);
    }
    if (homeCategoryFilter === 'Meubles') {
      const explicitMeubles = liveVisibleProjects.filter((p) => p.mainCategory === 'Meubles');
      if (explicitMeubles.length > 0) return explicitMeubles;
      return liveVisibleProjects.filter((p) =>
        /meuble|dressing|buffet|mobilier/i.test(`${p.title} ${(p.services || []).join(' ')}`)
      );
    }
    return liveVisibleProjects.filter((p) => {
      if (p.mainCategory === homeCategoryFilter) return true;
      if (homeCategoryFilter === 'Décoration') {
        return p.mainCategory === 'Appartements' || p.mainCategory === 'Décoration';
      }
      return false;
    });
  }, [liveVisibleProjects, homeCategoryFilter]);

  const selectedUniverse = useMemo(
    () => homeUniverses.find((u) => u.id === homeCategoryFilter) || null,
    [homeCategoryFilter, homeUniverses]
  );

  const curatedShopHighlights = useMemo(() => {
    const preferredCategories = ['Peintures', 'Portes', 'Cuisines', 'Staff'] as const;
    const picked = preferredCategories
      .map((cat) => products.find((item) => item.category === cat))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (picked.length >= 3) return picked;
    const seen = new Set(picked.map((p) => p.id));
    for (const item of products) {
      if (!seen.has(item.id)) {
        picked.push(item);
        seen.add(item.id);
      }
      if (picked.length >= 3) break;
    }
    return picked;
  }, [products]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  const handleServiceAction = (service: ServiceItem) => {
    if (service.id === 'amenagement-sur-mesure') onExploreCategory('Cuisines');
    else if (service.id === 'architecture-interieure') onExploreCategory('Appartements');
    else if (service.id === 'staff-plafonds') onExploreCategory('Staff');
    else onExploreCategory('Décoration');
  };

  return (
    <div className="md:hidden w-full overflow-x-hidden space-y-10 pt-3 pb-4">
      <SiteSlidesBanner
        slides={siteSlides}
        placement="accueil_middle"
        onNavigate={setActiveTab}
      />

      {/* ===================================================================== */}
      {/* CHAPITRE 01 : OUVERTURE ARCHITECTURALE & PROJET PHARE                 */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        {/* Note d'atelier éditoriale (remplace la grosse boîte blanche statique) */}
        <ScrollRevealCard direction="left" distance={44} rootRef={scrollContainerRef}>
          <div className="relative overflow-hidden rounded-[26px] bg-slate-950/80 backdrop-blur-2xl border border-white/15 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-sky-200/90 mb-2.5">
              <span className="font-mono tabular-nums tracking-wide text-[#00D7FF]">01 · Atelier Kinshasa</span>
              <span className="text-slate-300/90">Conception & Pose</span>
            </div>

            <h2 className="font-display text-[23px] leading-[1.18] font-extrabold text-white tracking-tight">
              Des intérieurs pensés dans le détail, du plan 3D à la pose finale.
            </h2>

            <p className="mt-2.5 text-[13px] text-slate-200/90 leading-relaxed font-normal">
              Salons de réception, faux-plafonds en staff, cuisines modernes et menuiserie acoustique exécutés par nos propres équipes à Kinshasa.
            </p>

            <div className="mt-4 pt-3.5 border-t border-white/10 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-300 truncate">
                Plans 3D · Staff d’art · Menuiserie
              </span>
              <button
                type="button"
                onClick={() => scrollToSection('mobile-universes-section')}
                className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 active:scale-[0.98] border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 flex-shrink-0 transition-all cursor-pointer"
              >
                <span>Explorer</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#00D7FF]" />
              </button>
            </div>
          </div>
        </ScrollRevealCard>

        {/* Bloc Panoramique : Chantier à la Une (cliquable vers ProjectDetailModal) */}
        {activeFeatured && (
          <ScrollRevealCard direction="right" distance={44} delay={0.08} rootRef={scrollContainerRef}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onOpenProject(activeFeatured)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenProject(activeFeatured);
                }
              }}
              className="group relative w-full h-[275px] rounded-[26px] overflow-hidden border border-white/20 shadow-[0_20px_48px_rgba(0,0,0,0.5)] bg-slate-950 cursor-pointer active:scale-[0.99] transition-transform"
            >
              <SafeMediaImage
                src={activeFeatured.coverImage}
                alt={activeFeatured.title}
                titleForFallback={activeFeatured.title}
                className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-black/25" />

              <div className="relative z-10 h-full flex flex-col justify-between p-5 text-white">
                <div className="flex items-center justify-between gap-2 text-[11px] text-white/90">
                  <span className="font-semibold tracking-wide text-sky-200">
                    Projet à la une
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-200 font-normal">
                    <MapPin className="w-3 h-3 text-[#00D7FF]" />
                    <span className="truncate max-w-[140px]">{activeFeatured.location}</span>
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                    {activeFeatured.mainCategory} · {activeFeatured.specs?.wallSurface || `${activeFeatured.area} m²`}
                  </div>
                  <h3 className="font-display text-xl leading-snug font-bold text-white line-clamp-2">
                    {activeFeatured.title}
                  </h3>
                  <div className="pt-1 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-200/90 line-clamp-1 flex-1 min-w-0">
                      {activeFeatured.subtitle}
                    </p>
                    <span className="min-h-[40px] px-4 rounded-full bg-white text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 flex-shrink-0 shadow-md">
                      <span>Ouvrir</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#005EA6]" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </ScrollRevealCard>
        )}
      </section>

      {/* ===================================================================== */}
      {/* CHAPITRE 02 : UNIVERS & RÉALISATIONS (COMPOSITION ASYMÉTRIQUE)        */}
      {/* ===================================================================== */}
      <section id="mobile-universes-section" className="space-y-4">
        <ScrollRevealCard direction="left" distance={36} rootRef={scrollContainerRef}>
          <div className="flex items-end justify-between gap-3 px-1">
            <div className="min-w-0">
              <span className="font-mono text-[11px] tracking-wide text-[#00D7FF] block">
                02 · Réalisations
              </span>
              <h2 className="font-display text-2xl font-extrabold text-white tracking-tight mt-0.5">
                Nos domaines sur site
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('realisations')}
              className="min-h-[44px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 flex-shrink-0 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>Portfolio</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#00D7FF]" />
            </button>
          </div>
        </ScrollRevealCard>

        {/* Sélecteur interactif de catégories (boutons tactiles 44px) */}
        <ScrollRevealCard direction="right" distance={36} delay={0.05} rootRef={scrollContainerRef}>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
            {FILTER_OPTIONS.map((f) => {
              const isActive = homeCategoryFilter === f.cat;
              return (
                <button
                  key={f.cat}
                  type="button"
                  onClick={() => setHomeCategoryFilter(f.cat)}
                  className={`min-h-[44px] px-4 rounded-full text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-all cursor-pointer active:scale-[0.97] ${
                    isActive
                      ? 'bg-[#005EA6] text-white shadow-[0_8px_22px_rgba(0,94,166,0.45)] border border-sky-400/50'
                      : 'bg-slate-900/80 text-slate-200 border border-white/15 hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </ScrollRevealCard>

        {homeCategoryFilter === 'Tous' ? (
          /* Composition asymétrique multi-formats (zéro répétition de cartes identiques) */
          <div className="space-y-3">
            {/* BLOC A : Grande pièce maîtresse pleine largeur (Salons) */}
            <ScrollRevealCard direction="left" distance={48} rootRef={scrollContainerRef}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onExploreCategory(homeUniverses[0].id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onExploreCategory(homeUniverses[0].id);
                  }
                }}
                className="group relative h-[250px] rounded-[24px] overflow-hidden border border-white/20 shadow-xl bg-slate-950 cursor-pointer active:scale-[0.99] transition-transform"
              >
                <SafeMediaImage
                  src={homeUniverses[0].image}
                  fallbackSrc={homeUniverses[0].fallbackSrc}
                  alt={homeUniverses[0].title}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-black/20" />
                <div className="relative z-10 h-full p-5 flex flex-col justify-between text-white">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums text-[#00D7FF] font-semibold">
                      {homeUniverses[0].indexLabel} · {homeUniverses[0].kicker}
                    </span>
                    <span className="font-mono tabular-nums text-white/90 font-semibold">
                      {homeUniverses[0].startingLabel}
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-xl font-bold text-white leading-tight">
                        {homeUniverses[0].title}
                      </h3>
                      <p className="text-xs text-slate-200/90 mt-1 line-clamp-1">
                        {homeUniverses[0].craftDetails}
                      </p>
                    </div>
                    <div className="w-11 h-11 rounded-full bg-[#005EA6] border border-sky-300/40 flex items-center justify-center flex-shrink-0 shadow-lg">
                      <ArrowRight className="w-4 h-4 text-white" />
                    </div>
                  </div>
                </div>
              </div>
            </ScrollRevealCard>

            {/* BLOC B : Dyptique asymétrique 2 colonnes (Cuisines + Staff) */}
            <div className="grid grid-cols-2 gap-3">
              {[homeUniverses[1], homeUniverses[2]].map((item, idx) => (
                <ScrollRevealCard
                  key={item.id}
                  direction={idx === 0 ? 'left' : 'right'}
                  distance={38}
                  delay={idx * 0.08}
                  rootRef={scrollContainerRef}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onExploreCategory(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onExploreCategory(item.id);
                      }
                    }}
                    className="group relative h-[225px] rounded-[22px] overflow-hidden border border-white/15 shadow-lg bg-slate-950 cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <SafeMediaImage
                      src={item.image}
                      fallbackSrc={item.fallbackSrc}
                      alt={item.title}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-black/20" />
                    <div className="relative z-10 h-full p-3.5 flex flex-col justify-between text-white">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-mono tabular-nums text-[#00D7FF] font-semibold">
                          {item.indexLabel}
                        </span>
                        <span className="font-mono tabular-nums text-white/85">
                          {item.startingLabel}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-sky-200 block mb-0.5">{item.kicker}</span>
                        <h3 className="font-display text-[15px] font-bold text-white leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                      </div>
                    </div>
                  </div>
                </ScrollRevealCard>
              ))}
            </div>

            {/* BLOC C : Bandeau éditorial horizontal Split Photo / Texte (Portes) */}
            <ScrollRevealCard direction="right" distance={48} rootRef={scrollContainerRef}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onExploreCategory(homeUniverses[3].id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onExploreCategory(homeUniverses[3].id);
                  }
                }}
                className="group flex items-stretch min-h-[144px] rounded-[24px] overflow-hidden bg-slate-900/90 backdrop-blur-xl border border-white/15 shadow-xl cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="w-[40%] relative overflow-hidden bg-slate-950 flex-shrink-0">
                  <SafeMediaImage
                    src={homeUniverses[3].image}
                    fallbackSrc={homeUniverses[3].fallbackSrc}
                    alt={homeUniverses[3].title}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent to-slate-900/35" />
                </div>
                <div className="flex-1 p-4 flex flex-col justify-between min-w-0 text-white">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono tabular-nums text-[#00D7FF] font-semibold">
                      {homeUniverses[3].indexLabel} · {homeUniverses[3].kicker}
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {homeUniverses[3].startingLabel}
                    </span>
                  </div>
                  <div className="my-1">
                    <h3 className="font-display text-base font-bold text-white leading-snug">
                      {homeUniverses[3].title}
                    </h3>
                    <p className="text-[11px] text-slate-300 line-clamp-2 mt-1 leading-relaxed">
                      {homeUniverses[3].shortDesc}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-200">
                    <span>Voir la menuiserie</span>
                    <ArrowRight className="w-3 h-3 text-[#00D7FF]" />
                  </span>
                </div>
              </div>
            </ScrollRevealCard>

            {/* BLOC D : Duo décalé 7/5 (Suites Parentales + Bureaux Exécutifs) */}
            <div className="grid grid-cols-12 gap-3">
              <ScrollRevealCard direction="left" distance={38} rootRef={scrollContainerRef} className="col-span-7">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onExploreCategory(homeUniverses[4].id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onExploreCategory(homeUniverses[4].id);
                    }
                  }}
                  className="group relative h-[185px] rounded-[22px] overflow-hidden border border-white/15 shadow-lg bg-slate-950 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <SafeMediaImage
                    src={homeUniverses[4].image}
                    fallbackSrc={homeUniverses[4].fallbackSrc}
                    alt={homeUniverses[4].title}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-black/20" />
                  <div className="relative z-10 h-full p-3.5 flex flex-col justify-between text-white">
                    <span className="font-mono text-[10px] text-[#00D7FF] font-semibold">
                      {homeUniverses[4].indexLabel} · {homeUniverses[4].kicker}
                    </span>
                    <div>
                      <h3 className="font-display text-[15px] font-bold leading-snug">
                        {homeUniverses[4].title}
                      </h3>
                      <span className="text-[11px] text-slate-300 mt-0.5 block">
                        {homeUniverses[4].startingLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </ScrollRevealCard>

              <ScrollRevealCard direction="right" distance={38} delay={0.08} rootRef={scrollContainerRef} className="col-span-5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onExploreCategory(homeUniverses[5].id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onExploreCategory(homeUniverses[5].id);
                    }
                  }}
                  className="group relative h-[185px] rounded-[22px] overflow-hidden border border-white/15 shadow-lg bg-slate-950 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <SafeMediaImage
                    src={homeUniverses[5].image}
                    fallbackSrc={homeUniverses[5].fallbackSrc}
                    alt={homeUniverses[5].title}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-black/25" />
                  <div className="relative z-10 h-full p-3.5 flex flex-col justify-between text-white">
                    <span className="font-mono text-[10px] text-[#00D7FF] font-semibold">
                      {homeUniverses[5].indexLabel}
                    </span>
                    <div>
                      <span className="text-[10px] text-sky-200 block">{homeUniverses[5].kicker}</span>
                      <h3 className="font-display text-sm font-bold leading-snug">
                        Bureaux Pro
                      </h3>
                    </div>
                  </div>
                </div>
              </ScrollRevealCard>
            </div>

            {/* BLOC E : Bandeau éditorial horizontal Split Photo / Texte (Meubles) */}
            {homeUniverses[6] && (
              <ScrollRevealCard direction="left" distance={48} rootRef={scrollContainerRef}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onExploreCategory(homeUniverses[6].id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onExploreCategory(homeUniverses[6].id);
                    }
                  }}
                  className="group flex items-stretch min-h-[144px] rounded-[24px] overflow-hidden bg-slate-900/90 backdrop-blur-xl border border-white/15 shadow-xl cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="w-[40%] relative overflow-hidden bg-slate-950 flex-shrink-0">
                    <SafeMediaImage
                      src={homeUniverses[6].image}
                      fallbackSrc={homeUniverses[6].fallbackSrc}
                      alt={homeUniverses[6].title}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent to-slate-900/35" />
                  </div>
                  <div className="flex-1 p-4 flex flex-col justify-between min-w-0 text-white">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-mono tabular-nums text-[#00D7FF] font-semibold">
                        {homeUniverses[6].indexLabel} · {homeUniverses[6].kicker}
                      </span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {homeUniverses[6].startingLabel}
                      </span>
                    </div>
                    <div className="my-1">
                      <h3 className="font-display text-base font-bold text-white leading-snug">
                        {homeUniverses[6].title}
                      </h3>
                      <p className="text-[11px] text-slate-300 line-clamp-2 mt-1 leading-relaxed">
                        {homeUniverses[6].shortDesc}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-200">
                      <span>Voir les meubles</span>
                      <ArrowRight className="w-3 h-3 text-[#00D7FF]" />
                    </span>
                  </div>
                </div>
              </ScrollRevealCard>
            )}
          </div>
        ) : (
          /* Vue filtrée sur une catégorie : carte focus + projets réels associés */
          <div className="space-y-3">
            {selectedUniverse && (
              <ScrollRevealCard direction="left" distance={46} rootRef={scrollContainerRef}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onExploreCategory(selectedUniverse.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onExploreCategory(selectedUniverse.id);
                    }
                  }}
                  className="relative h-[220px] rounded-[24px] overflow-hidden border border-white/20 shadow-xl bg-slate-950 cursor-pointer"
                >
                  <SafeMediaImage
                    src={selectedUniverse.image}
                    fallbackSrc={selectedUniverse.fallbackSrc}
                    alt={selectedUniverse.title}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-black/25" />
                  <div className="relative z-10 h-full p-5 flex flex-col justify-between text-white">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#00D7FF] font-semibold">
                        {selectedUniverse.indexLabel} · {selectedUniverse.kicker}
                      </span>
                      <span className="font-mono font-semibold">{selectedUniverse.startingLabel}</span>
                    </div>
                    <div>
                      <h3 className="font-display text-xl font-bold">{selectedUniverse.title}</h3>
                      <p className="text-xs text-slate-200 mt-1 line-clamp-2">{selectedUniverse.shortDesc}</p>
                    </div>
                  </div>
                </div>
              </ScrollRevealCard>
            )}

            {filteredProjects.length > 0 && (
              <ScrollRevealCard direction="right" distance={42} delay={0.06} rootRef={scrollContainerRef}>
                <div className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none">
                  {filteredProjects.map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="w-[230px] flex-shrink-0 snap-start rounded-[20px] overflow-hidden bg-slate-900/90 border border-white/15 text-left shadow-lg cursor-pointer active:scale-[0.98] transition-transform"
                    >
                      <div className="h-[130px] w-full relative overflow-hidden bg-slate-950">
                        <SafeMediaImage
                          src={proj.coverImage}
                          alt={proj.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-3.5 space-y-1 text-white">
                        <span className="text-[10px] text-sky-300 font-medium block truncate">
                          {proj.location}
                        </span>
                        <h4 className="font-display text-sm font-bold leading-snug line-clamp-1">
                          {proj.title}
                        </h4>
                        <span className="text-[11px] text-slate-300 block font-mono tabular-nums">
                          {proj.specs?.duration || `${proj.area} m²`}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </ScrollRevealCard>
            )}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* CHAPITRE 03 : SAVOIR-FAIRE & SERVICES (INDEX INTERACTIF + CHANTIERS)  */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <ScrollRevealCard direction="left" distance={36} rootRef={scrollContainerRef}>
          <div className="flex items-end justify-between gap-3 px-1">
            <div className="min-w-0">
              <span className="font-mono text-[11px] tracking-wide text-[#00D7FF] block">
                03 · Savoir-faire & Métiers
              </span>
              <h2 className="font-display text-2xl font-extrabold text-white tracking-tight mt-0.5">
                Nos expertises ICDD
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('services')}
              className="min-h-[44px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 flex-shrink-0 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>Tous</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#00D7FF]" />
            </button>
          </div>
        </ScrollRevealCard>

        {/* Liste accordéon architecturale sur mesure (les 6 vrais services ICDD) */}
        <ScrollRevealCard direction="right" distance={46} amount={0.08} rootRef={scrollContainerRef}>
        <div className="rounded-[26px] bg-slate-950/80 backdrop-blur-2xl border border-white/15 shadow-2xl divide-y divide-white/10 overflow-hidden">
          {services.map((service, idx) => {
            const IconComp = SERVICE_ICONS[service.iconName] || Sparkles;
            const isOpen = expandedServiceId === service.id;
            const numLabel = String(idx + 1).padStart(2, '0');

            return (
              <ScrollRevealCard
                key={service.id}
                direction={idx % 2 === 0 ? 'left' : 'right'}
                distance={28}
                delay={idx * 0.05}
                amount="some"
                rootRef={scrollContainerRef}
              >
              <div className="transition-colors">
                <button
                  type="button"
                  onClick={() => setExpandedServiceId(isOpen ? null : service.id)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[64px] px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer active:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border transition-colors ${
                        isOpen
                          ? 'bg-[#005EA6] border-sky-400/60 text-white shadow-md'
                          : 'bg-white/5 border-white/15 text-[#00D7FF]'
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-mono text-sky-300/90">
                        <span>{numLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{service.tag}</span>
                      </div>
                      <h3 className="font-display text-[15px] font-bold text-white truncate">
                        {service.title}
                      </h3>
                    </div>
                  </div>

                  <ChevronDown
                    className={`w-4 h-4 text-slate-300 flex-shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#00D7FF]' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-1 space-y-3 bg-slate-900/50">
                    <div className="flex gap-3 items-start">
                      <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-950 border border-white/15 flex-shrink-0">
                        <SafeMediaImage
                          src={service.image}
                          alt={service.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed flex-1 min-w-0">
                        {service.shortDesc}
                      </p>
                    </div>

                    {service.points && service.points.length > 0 && (
                      <ul className="space-y-1.5 pt-1">
                        {service.points.slice(0, 3).map((pt, ptIdx) => (
                          <li key={ptIdx} className="flex items-start gap-2 text-[11px] text-slate-300">
                            <Check className="w-3.5 h-3.5 text-[#00D7FF] flex-shrink-0 mt-0.5" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleServiceAction(service)}
                        className="flex-1 min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#005EA6] to-[#0077c8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 border border-sky-400/40 shadow-md active:scale-[0.98] transition-transform cursor-pointer"
                      >
                        <span>Voir des chantiers</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openWhatsAppChat(buildServiceWhatsAppMessage(service))}
                        className="min-h-[44px] px-4 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 border border-emerald-400/40 active:scale-[0.98] transition-transform cursor-pointer"
                        aria-label={`Contacter sur WhatsApp pour ${service.title}`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              </ScrollRevealCard>
            );
          })}
        </div>
        </ScrollRevealCard>

        {/* Galerie horizontale tactile : Derniers chantiers réels cliquables */}
        {liveVisibleProjects.length > 0 && (
          <ScrollRevealCard direction="left" distance={44} rootRef={scrollContainerRef}>
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-200">
                  Chantiers photographiés in situ
                </span>
                <span className="text-[11px] font-mono text-sky-300">
                  Glisser →
                </span>
              </div>

              <div className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none">
                {liveVisibleProjects.slice(0, 6).map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onOpenProject(proj)}
                    className="w-[245px] flex-shrink-0 snap-start rounded-[22px] overflow-hidden bg-slate-900/90 border border-white/15 shadow-lg text-left active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    <div className="h-[145px] w-full relative overflow-hidden bg-slate-950">
                      <SafeMediaImage
                        src={proj.coverImage}
                        alt={proj.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent" />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[10px] text-white/90">
                        <span className="font-mono text-[#00D7FF] font-semibold">
                          {proj.mainCategory}
                        </span>
                        <span className="truncate max-w-[110px] text-slate-200">
                          {proj.location}
                        </span>
                      </div>
                    </div>
                    <div className="p-3.5 text-white space-y-1">
                      <h4 className="font-display text-sm font-bold leading-snug line-clamp-1">
                        {proj.title}
                      </h4>
                      <p className="text-[11px] text-slate-300 line-clamp-1">
                        {proj.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </ScrollRevealCard>
        )}
      </section>

      {/* ===================================================================== */}
      {/* CHAPITRE 04 : LE SHOP ICDD (RESPIRATION CLAIRE & MOSAÏQUE BENTO)      */}
      {/* ===================================================================== */}
      <ScrollRevealCard direction="right" distance={46} amount={0.08} rootRef={scrollContainerRef}>
      <section
        className="rounded-[28px] bg-white/95 backdrop-blur-2xl p-5 border border-white/80 shadow-[0_24px_60px_rgba(0,0,0,0.45)] text-slate-900 space-y-4"
      >
        <ScrollRevealCard direction="left" distance={32} rootRef={scrollContainerRef}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="font-mono text-[11px] font-semibold tracking-wide text-[#005EA6] block">
                04 · Matériaux & Menuiserie
              </span>
              <h2 className="font-display text-2xl font-extrabold text-slate-950 tracking-tight mt-0.5">
                Le Shop ICDD
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Peintures velours, blocs-portes acoustiques, cuisines sur mesure et staff décoratif.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('shop')}
              className="min-h-[44px] w-11 rounded-full bg-slate-950 hover:bg-[#005EA6] text-white flex items-center justify-center flex-shrink-0 shadow-md active:scale-95 transition-all cursor-pointer"
              aria-label="Ouvrir le Shop ICDD"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
          </div>
        </ScrollRevealCard>

        {/* Mosaïque 1 grand horizontal + 2 carrés + 1 bandeau */}
        {curatedShopHighlights.length > 0 && (
          <div className="space-y-2.5">
            {/* Produit vedette horizontal */}
            {curatedShopHighlights[0] && (
              <ScrollRevealCard direction="left" distance={38} rootRef={scrollContainerRef}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveTab('shop')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveTab('shop');
                    }
                  }}
                  className="flex items-stretch rounded-[20px] overflow-hidden border border-slate-200 bg-slate-50 shadow-xs min-h-[126px] cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="w-[38%] relative overflow-hidden bg-slate-200 flex-shrink-0">
                    <SafeMediaImage
                      src={curatedShopHighlights[0].image}
                      alt={curatedShopHighlights[0].name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 p-3.5 flex flex-col justify-between min-w-0">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-semibold text-[#005EA6] uppercase tracking-wider">
                        {curatedShopHighlights[0].category}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {curatedShopHighlights[0].priceValue
                          ? `${curatedShopHighlights[0].priceValue} $`
                          : 'Sur devis'}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-950 leading-snug line-clamp-2">
                      {curatedShopHighlights[0].name}
                    </h3>
                    <span className="text-[11px] text-slate-600 line-clamp-1">
                      {curatedShopHighlights[0].availability}
                    </span>
                  </div>
                </div>
              </ScrollRevealCard>
            )}

            {/* Paire 2 colonnes pour Portes & Cuisines */}
            <div className="grid grid-cols-2 gap-2.5">
              {curatedShopHighlights.slice(1, 3).map((prod, idx) => (
                <ScrollRevealCard
                  key={prod.id}
                  direction={idx % 2 === 0 ? 'left' : 'right'}
                  distance={34}
                  delay={idx * 0.08}
                  rootRef={scrollContainerRef}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveTab('shop')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTab('shop');
                      }
                    }}
                    className="relative h-[168px] rounded-[20px] overflow-hidden border border-slate-200 bg-slate-900 cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <SafeMediaImage
                      src={prod.image}
                      alt={prod.name}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                    <div className="relative z-10 h-full p-3 flex flex-col justify-between text-white">
                      <span className="font-mono tabular-nums text-[10px] font-semibold text-sky-200">
                        {prod.priceValue ? `Dès ${prod.priceValue} $` : 'Sur mesure'}
                      </span>
                      <div>
                        <span className="text-[10px] text-slate-300 block">{prod.category}</span>
                        <h4 className="font-display text-xs font-bold leading-snug line-clamp-2">
                          {prod.name}
                        </h4>
                      </div>
                    </div>
                  </div>
                </ScrollRevealCard>
              ))}
            </div>
          </div>
        )}

        <ScrollRevealCard direction="up" delay={0.08} rootRef={scrollContainerRef}>
          <button
            type="button"
            onClick={() => setActiveTab('shop')}
            className="w-full min-h-[46px] px-5 rounded-full bg-slate-950 hover:bg-[#005EA6] text-white text-xs font-bold flex items-center justify-between transition-colors shadow-md cursor-pointer active:scale-[0.99]"
          >
            <span>Explorer tout le catalogue Shop ({products.length} articles)</span>
            <ArrowRight className="w-4 h-4 text-[#00D7FF]" />
          </button>
        </ScrollRevealCard>
      </section>
      </ScrollRevealCard>

      {/* ===================================================================== */}
      {/* CHAPITRE 05 : CONVERSION PROJET & PIED DE PAGE MOBILE                 */}
      {/* ===================================================================== */}
      <section className="space-y-6">
        {/* Bloc Devis & Contact Direct */}
        <ScrollRevealCard direction="left" distance={48} rootRef={scrollContainerRef}>
          <div className="rounded-[28px] bg-gradient-to-br from-slate-950 via-slate-900 to-[#003865] backdrop-blur-2xl p-5 border border-white/20 shadow-2xl text-white space-y-4">
            <div>
              <span className="font-mono text-[11px] tracking-wide text-[#00D7FF] block">
                05 · Démarrer votre projet
              </span>
              <h2 className="font-display text-2xl font-extrabold text-white tracking-tight mt-1">
                Parlons de votre espace
              </h2>
              <p className="text-xs text-slate-200/90 leading-relaxed mt-1.5">
                Visite technique sur site à Kinshasa, métré précis et estimation personnalisée avec nos maîtres artisans.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={openQuoteModal}
                className="w-full min-h-[48px] px-5 rounded-full bg-gradient-to-r from-[#005EA6] to-[#0077c8] text-white text-xs font-extrabold shadow-lg border border-sky-400/40 flex items-center justify-between active:scale-[0.98] transition-transform cursor-pointer"
              >
                <span>Demander un devis gratuit</span>
                <span className="w-8 h-8 rounded-full bg-white text-[#005EA6] flex items-center justify-center shadow-sm">
                  <PhoneCall className="w-4 h-4" />
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href="https://wa.me/243897504570?text=Bonjour%20ICDD,%20je%20souhaite%20un%20devis%20pour%20mon%20projet%20d%27am%C3%A9nagement."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-emerald-400/30 shadow-md active:scale-[0.98] transition-transform"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>

                <a
                  href="tel:+243897504570"
                  className="min-h-[44px] px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-white/20 active:scale-[0.98] transition-transform"
                >
                  <Phone className="w-3.5 h-3.5 text-[#00D7FF]" />
                  <span>Appeler</span>
                </a>
              </div>
            </div>
          </div>
        </ScrollRevealCard>

        {/* Footer Mobile Intégré & Sobre */}
        <ScrollRevealCard direction="right" distance={48} delay={0.06} rootRef={scrollContainerRef}>
          <footer className="rounded-[24px] bg-slate-950/90 backdrop-blur-xl border border-white/10 px-5 py-6 text-slate-300 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full overflow-hidden bg-white border border-sky-400/60 flex-shrink-0">
                <SafeMediaImage
                  src={icddOfficialLogo}
                  fallbackSrc="/icdd.jpeg"
                  alt="Logo ICDD"
                  className="w-full h-full object-cover scale-[1.25]"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold tracking-widest uppercase text-white">
                  ICDD
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  Interior & Construction / Design · Kinshasa, RDC
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {[
                { label: 'Réalisations', tab: 'realisations' as NavTab },
                { label: 'Services', tab: 'services' as NavTab },
                { label: 'Shop Matériaux', tab: 'shop' as NavTab },
                { label: 'Contact & Devis', tab: 'contact' as NavTab },
                { label: 'Suivi Client Musala', tab: 'musala_client' as NavTab },
                { label: user ? 'Mon Profil' : 'Connexion', tab: profileTabTarget },
              ].map((link) => (
                <button
                  key={link.tab}
                  type="button"
                  onClick={() => setActiveTab(link.tab)}
                  className="min-h-[40px] text-left text-slate-300 hover:text-[#00D7FF] transition-colors flex items-center justify-between py-1 cursor-pointer"
                >
                  <span className="truncate">{link.label}</span>
                  <ArrowUpRight className="w-3 h-3 text-slate-500 flex-shrink-0" />
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 flex flex-col gap-1 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-[#00D7FF] flex-shrink-0" />
                <span>Gombe & Macampagne, Kinshasa · +243 897 504 570</span>
              </div>
              <span>© {new Date().getFullYear()} ICDD Architecture d’Intérieur. Tous droits réservés.</span>
            </div>
          </footer>
        </ScrollRevealCard>
        <SiteSlidesBanner
          slides={siteSlides}
          placement="accueil_bottom"
          includeAllPages={false}
          onNavigate={setActiveTab}
        />
      </section>
    </div>
  );
};
