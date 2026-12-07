import React, { useState, useEffect } from 'react';
import { NavTab, Project, RealisationCategory } from './types';
import { ICDD_PROJECTS } from './data/projects';
import { useRealisations } from './utils/useAppData';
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
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { QuoteEstimatorModal } from './components/QuoteEstimatorModal';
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
  admin: icddDecoBg,
  musala: icddDecoBg,
  musala_client: icddDecoBg,
};

function getInitialTabFromUrl(): NavTab {
  if (typeof window === 'undefined') return 'accueil';
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/musala/client') return 'musala_client';
  if (path === '/musala') return 'musala';
  return 'accueil';
}

export default function App() {
  const [activeTab, setActiveTabState] = useState<NavTab>(getInitialTabFromUrl);

  const setActiveTab = (tab: NavTab) => {
    setActiveTabState(tab);
    try {
      const targetPath =
        tab === 'musala_client'
          ? '/musala/client'
          : tab === 'musala'
          ? '/musala'
          : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    } catch {
      // Ignore iframe history API restrictions
    }
  };

  useEffect(() => {
    const onPopState = () => setActiveTabState(getInitialTabFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [selectedRealisationCategory, setSelectedRealisationCategory] = useState<RealisationCategory>('Tous');

  // État de défilement vers le bas pour afficher la barre de navigation uniquement après défilement
  const [isScrolledDown, setIsScrolledDown] = useState(false);

  useEffect(() => {
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && typeof target.scrollTop === 'number') {
        setIsScrolledDown(target.scrollTop > 60);
      } else {
        const docScroll = document.documentElement.scrollTop || document.body.scrollTop || window.scrollY || 0;
        setIsScrolledDown(docScroll > 60);
      }
    };

    // Phase de capture pour capter le scroll de tous les conteneurs enfants (dont #accueil-view-container)
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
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

  const isDetailModalVisible = Boolean(selectedProject) || isRealisationModalOpen;

  const { realisations: liveProjects } = useRealisations();
  const displayProjects = liveProjects.length > 0 ? liveProjects : ICDD_PROJECTS;
  const featuredProject = displayProjects[0] || ICDD_PROJECTS[0];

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
    setActiveTab('realisations');
  };

  return (
    <div id="icdd-main-wrapper" className="h-[100dvh] w-full min-h-[100dvh] overflow-hidden bg-slate-950 text-slate-800 flex flex-col p-0 m-0 font-sans selection:bg-[#00D7FF] selection:text-[#005EA6]">
      
      {/* Full-bleed Application Container without borders or outer gaps */}
      <main 
        id="pill-shaped-container"
        className="relative w-full h-full min-h-0 overflow-hidden flex flex-col bg-slate-950 transition-all duration-500 p-0 m-0 border-0 rounded-none shadow-none"
      >
        
        {/* Main Background Image: Véritable photo de décoration d'intérieur réalisée par ICDD pour chaque page avec masque noirci élégant */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none bg-slate-950">
          <img
            key={activeTab}
            src={TAB_BACKGROUNDS[activeTab] || icddDecoBg}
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

        {/* Sidebar Navigation & Top Header Bar (masqués sur ProjectDetailModal) */}
        {!isDetailModalVisible && (
          <>
            <SidebarNav
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              isScrolledDown={isScrolledDown}
            />

            <TopBar
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              openQuoteModal={() => handleOpenQuoteModal()}
            />
          </>
        )}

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
            />
          )}

          {activeTab === 'realisations' && (
            <RealisationsView
              projects={displayProjects}
              selectedCategory={selectedRealisationCategory}
              onSelectCategory={setSelectedRealisationCategory}
              onOpenProject={handleOpenProject}
              openQuoteModal={() => handleOpenQuoteModal()}
              onModalOpenChange={setIsRealisationModalOpen}
            />
          )}

          {activeTab === 'services' && (
            <ServicesView
              openQuoteModal={() => handleOpenQuoteModal()}
              onSelectCategory={handleSelectCategoryFromHome}
              onExploreRealisations={() => setActiveTab('realisations')}
            />
          )}

          {activeTab === 'shop' && (
            <ShopView
              openQuoteModal={() => handleOpenQuoteModal()}
            />
          )}

          {activeTab === 'contact' && (
            <ContactView
              openQuoteModal={() => handleOpenQuoteModal()}
            />
          )}

          {activeTab === 'connexion' && (
            <LoginView
              onOpenQuoteModal={() => handleOpenQuoteModal()}
              onNavigate={(tab) => setActiveTab(tab)}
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
