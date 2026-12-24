import React, { useState, useEffect } from 'react';
import { NavTab, Project, RealisationCategory } from './types';
import { ICDD_PROJECTS } from './data/projects';
import { useHomepageConfig, useRealisations, useSiteSlides } from './utils/useAppData';
import { SidebarNav } from './components/SidebarNav';
import { TopBar } from './components/TopBar';
import { HeroOverlay } from './components/HeroOverlay';
import { RealisationsView } from './components/RealisationsView';
import { ServicesView } from './components/ServicesView';
import { ShopView } from './components/ShopView';
import { ContactView } from './components/ContactView';
import { LoginView } from './components/LoginView';
import { AdminView } from './components/AdminView';
import { MusalaDashboard } from './components/MusalaDashboard';
import { ClientPortalView } from './components/musala/ClientPortalView';
import { UniversalProfileView } from './components/profile/UniversalProfileView';
import {
  buildRoutePath,
  MusalaInternalSpace,
  parseAppRoute,
} from './utils/profileAccess';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { QuoteEstimatorModal } from './components/QuoteEstimatorModal';
import { useKeyboardViewport } from './utils/useKeyboardViewport';
import icddDecoBg from './assets/realisations/icdd_realisation_19.jpg';
import icddDecoRealisations from './assets/realisations/icdd_realisation_11.jpg';
import icddDecoServices from './assets/realisations/icdd_realisation_6.jpg';
import icddDecoShop from './assets/realisations/icdd_realisation_8.jpg';
import icddDecoContact from './assets/realisations/icdd_realisation_1.jpg';

const TAB_BACKGROUNDS: Record<NavTab, string> = {
  accueil: icddDecoBg,
  realisations: icddDecoRealisations,
  services: icddDecoServices,
  shop: icddDecoShop,
  contact: icddDecoContact,
  connexion: icddDecoBg,
  profil: icddDecoBg,
  admin: icddDecoBg,
  musala: icddDecoBg,
  musala_client: icddDecoBg,
};

function getInitialRoute() {
  if (typeof window === 'undefined') {
    return { tab: 'accueil' as NavTab, requestedSpace: null as MusalaInternalSpace | null };
  }
  return parseAppRoute(window.location.pathname);
}

export default function App() {
  useKeyboardViewport();
  const initialRoute = getInitialRoute();
  const [activeTab, setActiveTabState] = useState<NavTab>(initialRoute.tab);
  const [requestedMusalaSpace, setRequestedMusalaSpace] = useState<MusalaInternalSpace | null>(
    initialRoute.requestedSpace
  );

  const syncHistory = (tab: NavTab, space?: MusalaInternalSpace | null, replace = false) => {
    try {
      const targetPath = buildRoutePath(tab, space);
      if (window.location.pathname !== targetPath) {
        if (replace) window.history.replaceState(null, '', targetPath);
        else window.history.pushState(null, '', targetPath);
      }
    } catch {
      // Ignore iframe history API restrictions
    }
  };

  const setActiveTab = (tab: NavTab) => {
    if (tab === 'realisations' && activeTab !== 'realisations') {
      setSelectedRealisationCategory('Décoration');
      setRealisationsViewMode('domain_split');
    }
    setActiveTabState(tab);
    if (tab !== 'musala') {
      setRequestedMusalaSpace(null);
      syncHistory(tab, null);
    } else {
      syncHistory(tab, requestedMusalaSpace);
    }
  };

  const handleOpenMusalaSpace = (space: MusalaInternalSpace) => {
    setRequestedMusalaSpace(space);
    setActiveTabState('musala');
    syncHistory('musala', space);
  };

  const handleMusalaSpaceResolved = (space: MusalaInternalSpace, replace = false) => {
    syncHistory('musala', space, replace);
  };

  useEffect(() => {
    const onPopState = () => {
      const next = getInitialRoute();
      setActiveTabState(next.tab);
      setRequestedMusalaSpace(next.requestedSpace);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [selectedRealisationCategory, setSelectedRealisationCategory] = useState<RealisationCategory>('Décoration');
  const [realisationsViewMode, setRealisationsViewMode] = useState<'grid' | 'domain_split'>('domain_split');

  // État de défilement vers le bas et défilement actif
  const [isScrolledDown, setIsScrolledDown] = useState(false);
  const [isActivelyScrolling, setIsActivelyScrolling] = useState(false);

  useEffect(() => {
    let scrollTimeout: NodeJS.Timeout;
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement;
      // Ignore les scrolls de la racine provoqués par l'ouverture du clavier virtuel
      if (
        !target ||
        target === (document as unknown as HTMLElement) ||
        target === document.documentElement ||
        target === document.body
      ) {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
        return;
      }

      const scrollTop = typeof target.scrollTop === 'number' ? target.scrollTop : 0;

      setIsScrolledDown(scrollTop > 60);
      setIsActivelyScrolling(true);

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        setIsActivelyScrolling(false);
      }, 250); // Reappear immediately 250ms after scroll stops
    };

    const resetRootViewportScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
      if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('focusout', resetRootViewportScroll);
    window.visualViewport?.addEventListener('resize', resetRootViewportScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('focusout', resetRootViewportScroll);
      window.visualViewport?.removeEventListener('resize', resetRootViewportScroll);
      clearTimeout(scrollTimeout);
    };
  }, []);

  // Réinitialisation / mise à jour lors d'un changement d'onglet
  useEffect(() => {
    const container = document.getElementById(`${activeTab}-view-container`);
    if (container) {
      setIsScrolledDown(container.scrollTop > 60);
    } else {
      setIsScrolledDown(false);
    }
  }, [activeTab]);

  // Featured project (e.g. Villa Riviera by default)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [isRealisationModalOpen, setIsRealisationModalOpen] = useState(false);
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);
  const [preselectedProjectForQuote, setPreselectedProjectForQuote] = useState<Project | null>(null);

  const isHomeTab = activeTab === 'accueil';
  const isDetailModalVisible = Boolean(selectedProject) || isRealisationModalOpen;
  const isAnyModalOrFormOpen = isDetailModalVisible || isQuoteModalOpen;
  const isTopBarAndNavHidden = isAnyModalOrFormOpen || (!isHomeTab && isActivelyScrolling);

  const { realisations: liveProjects, isUsingStaticFallback: realisationsFallback } = useRealisations();
  const { config: homepageConfig } = useHomepageConfig();
  const { slides: siteSlides } = useSiteSlides();
  const displayProjects = realisationsFallback && liveProjects.length === 0 ? ICDD_PROJECTS : liveProjects;
  const featuredProject =
    (homepageConfig.featuredProjectId
      ? displayProjects.find((p) => p.id === homepageConfig.featuredProjectId)
      : undefined) ||
    displayProjects[0] ||
    ICDD_PROJECTS[0];

  const handleOpenProject = (project: Project) => {
    setSelectedProject(project);
  };

  const handleCloseProjectModal = () => {
    setSelectedProject(null);
  };

  const handleOpenQuoteModal = (project?: Project) => {
    if (project) {
      setPreselectedProjectForQuote(project);
    } else {
      setPreselectedProjectForQuote(null);
    }
    setIsQuoteModalOpen(true);
  };

  const handleCloseQuoteModal = () => {
    setIsQuoteModalOpen(false);
  };

  const handleSelectCategoryFromHome = (cat: RealisationCategory) => {
    setSelectedRealisationCategory(cat);
    setRealisationsViewMode(cat === 'Tous' ? 'grid' : 'domain_split');
    setActiveTabState('realisations');
    setRequestedMusalaSpace(null);
    syncHistory('realisations', null);
  };

  return (
    <div id="icdd-main-wrapper" className="fixed inset-0 w-full h-full overflow-hidden bg-slate-950 text-slate-800 flex flex-col p-0 m-0 font-sans selection:bg-[#00D7FF] selection:text-[#005EA6]">
      
      {/* Full-bleed Application Container without borders or outer gaps */}
      <main 
        id="pill-shaped-container"
        className="relative w-full h-full min-h-0 overflow-hidden flex flex-col bg-slate-950 transition-all duration-500 p-0 m-0 border-0 rounded-none shadow-none"
      >
        
        {/* Main Background Image: Véritable photo de décoration d'intérieur réalisée par ICDD pour chaque page avec masque noirci élégant */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none bg-slate-950">
          <img
            key={activeTab}
            src={
              activeTab === 'accueil'
                ? homepageConfig.accueilBackgroundImage || icddDecoBg
                : TAB_BACKGROUNDS[activeTab] || icddDecoBg
            }
            alt="ICDD - Décoration et Aménagement d'Intérieur"
            className="w-full h-full object-cover object-center brightness-[0.75] contrast-[1.10] scale-100 opacity-75 transition-all duration-700 animate-in fade-in"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
            }}
          />
          {/* Masque architectural noirci : élimination de l'excès blanc pour une ambiance feutrée et contrastée */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-slate-950/70" />
          <div className="absolute inset-0 bg-black/35" />
        </div>

        {/* Sidebar Navigation & Top Header Bar */}
        <SidebarNav
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isActivelyScrolling={isHomeTab ? false : isActivelyScrolling}
          isHidden={isTopBarAndNavHidden}
        />

        <TopBar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          openQuoteModal={() => handleOpenQuoteModal()}
          isActivelyScrolling={isHomeTab ? false : isActivelyScrolling}
          isHidden={isTopBarAndNavHidden}
        />

        {/* Main Dynamic View Content */}
        <div className="relative z-20 flex-1 min-h-0 w-full overflow-hidden flex flex-col">
          
          {activeTab === 'accueil' && (
            <HeroOverlay
              featuredProject={featuredProject}
              projects={displayProjects}
              onOpenProject={handleOpenProject}
              openQuoteModal={() => handleOpenQuoteModal()}
              setActiveTab={setActiveTab}
              onSelectCategory={handleSelectCategoryFromHome}
              homepageConfig={homepageConfig}
              siteSlides={siteSlides}
            />
          )}

          {activeTab === 'realisations' && (
            <RealisationsView
              projects={displayProjects}
              selectedCategory={selectedRealisationCategory}
              onSelectCategory={setSelectedRealisationCategory}
              viewMode={realisationsViewMode}
              onViewModeChange={setRealisationsViewMode}
              onBackHome={() => setActiveTab('accueil')}
              onOpenProject={handleOpenProject}
              openQuoteModal={(p) => handleOpenQuoteModal(p)}
              onModalOpenChange={setIsRealisationModalOpen}
              siteSlides={siteSlides}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'services' && (
            <ServicesView
              openQuoteModal={() => handleOpenQuoteModal()}
              onSelectCategory={handleSelectCategoryFromHome}
              onExploreRealisations={() => setActiveTab('realisations')}
              siteSlides={siteSlides}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'shop' && (
            <ShopView
              openQuoteModal={() => handleOpenQuoteModal()}
              siteSlides={siteSlides}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'contact' && (
            <ContactView
              openQuoteModal={() => handleOpenQuoteModal()}
              siteSlides={siteSlides}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'connexion' && (
            <LoginView
              onOpenQuoteModal={() => handleOpenQuoteModal()}
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenMusalaSpace={handleOpenMusalaSpace}
              onSelectProject={handleOpenProject}
            />
          )}

          {activeTab === 'profil' && (
            <UniversalProfileView
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenMusalaSpace={handleOpenMusalaSpace}
              onOpenQuoteModal={() => handleOpenQuoteModal()}
              onSelectProject={handleOpenProject}
            />
          )}

          {activeTab === 'admin' && (
            <AdminView
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'musala' && (
            <MusalaDashboard
              onNavigate={(tab) => setActiveTab(tab)}
              requestedSpace={requestedMusalaSpace}
              onSpaceChange={handleMusalaSpaceResolved}
            />
          )}

          {activeTab === 'musala_client' && (
            <ClientPortalView
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

        </div>

      </main>

      {/* Project Detail View Modal */}
      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          onClose={handleCloseProjectModal}
          onRequestSimilar={(p) => handleOpenQuoteModal(p)}
        />
      )}

      {/* Interactive Quote Estimator Modal */}
      {isQuoteModalOpen && (
        <QuoteEstimatorModal
          isOpen={isQuoteModalOpen}
          onClose={handleCloseQuoteModal}
          preselectedProject={preselectedProjectForQuote}
        />
      )}

    </div>
  );
}
