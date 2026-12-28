import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Briefcase,
  CheckCircle2,
  Crown,
  FileText,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  useContactMessages,
  useDirectOrders,
  useHomepageConfig,
  useQuotes,
  useRealisations,
  useServices,
  useShopProducts,
  useSiteSlides,
  useStaffMembers,
} from '../utils/useAppData';
import {
  useMusalaActivityLogs,
  useMusalaNotifications,
  useMusalaOrders,
  useMusalaProjects,
  useMusalaReports,
  useMusalaTasks,
  useMusalaWorkers,
} from '../utils/useMusala';
import {
  useMusalaMedia,
  useMusalaSettings,
  useSecondaryAdmins,
} from '../utils/useAdminGovernance';
import { NavTab } from '../types';
import icddOfficialLogo from '../assets/images/icdd.jpeg';
import { AdminModuleId, AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminOrdersTab } from './admin/AdminOrdersTab';
import { AdminQuotesTab } from './admin/AdminQuotesTab';
import { AdminMessagesTab } from './admin/AdminMessagesTab';
import { AdminProductsTab } from './admin/AdminProductsTab';
import { AdminServicesTab } from './admin/AdminServicesTab';
import { AdminRealisationsTab } from './admin/AdminRealisationsTab';
import { AdminStaffTab } from './admin/AdminStaffTab';
import { AdminDocumentsTab } from './admin/AdminDocumentsTab';
import { AdminHomepageTab } from './admin/AdminHomepageTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { SecondaryAdminsPanel } from './admin/SecondaryAdminsPanel';
import { AdminWorkspace } from './musala/AdminWorkspace';

interface AdminViewProps {
  onNavigate: (tab: NavTab) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onNavigate }) => {
  const {
    user,
    userProfile,
    isAdmin,
    isPrimaryOwner,
    ownerAdminDocExists,
    sessionStatus,
    loading: authLoading,
    adminCheckLoading,
    signOut,
  } = useAuth();

  // Primary owner UID stays immune to accidental lockout; secondary admins MUST have an active profile
  const isAdminUnlocked = Boolean(
    user && isAdmin && (isPrimaryOwner || sessionStatus === 'active')
  );

  const [activeModule, setActiveModule] = useState<AdminModuleId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  // Lazy-enable Firestore listeners strictly for the active admin module
  const needProducts = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'products');
  const needStaff = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'staff');
  const needServices = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'services');
  const needRealisations =
    isAdminUnlocked &&
    (activeModule === 'overview' || activeModule === 'realisations' || activeModule === 'homepage');
  const needHomepage = isAdminUnlocked && activeModule === 'homepage';
  const needSlides = isAdminUnlocked && activeModule === 'homepage';
  const needQuotes = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'quotes');
  const needMessages = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'messages');
  const needOrders = isAdminUnlocked && (activeModule === 'overview' || activeModule === 'orders');
  const needMusalaOverview = isAdminUnlocked && activeModule === 'overview';
  const needMusalaProjects =
    isAdminUnlocked && (activeModule === 'overview' || activeModule === 'documents');
  const needMusalaWorkers =
    isAdminUnlocked && (activeModule === 'overview' || activeModule === 'staff');
  const needSecondaryAdmins = isAdminUnlocked && isPrimaryOwner && activeModule === 'users';
  const needSettings = isAdminUnlocked && activeModule === 'settings';
  const needMedia = isAdminUnlocked && activeModule === 'documents';

  // Commercial & Public Data
  const {
    allProducts,
    isUsingStaticFallback: productsStatic,
    loading: productsLoading,
    saveProduct,
    deleteProduct,
    seedInitialProducts,
  } = useShopProducts({ includeUnpublished: true, enabled: needProducts });

  const {
    allStaff,
    isUsingStaticFallback: staffStatic,
    loading: staffLoading,
    saveStaffMember,
    deleteStaffMember,
    seedInitialStaff,
  } = useStaffMembers({ includeUnpublished: true, enabled: needStaff });

  const {
    allServices,
    isUsingStaticFallback: servicesStatic,
    rulesError: servicesRulesError,
    loading: servicesLoading,
    saveService,
    deleteService,
    seedInitialServices,
  } = useServices({ includeUnpublished: true, enabled: needServices });

  const {
    allRealisations,
    isUsingStaticFallback: realisationsStatic,
    rulesError: realisationsRulesError,
    loading: realisationsLoading,
    saveRealisation,
    deleteRealisation,
    seedInitialRealisations,
  } = useRealisations({ includeUnpublished: true, enabled: needRealisations });

  const {
    config: homepageConfig,
    loading: homepageLoading,
    rulesError: homepageRulesError,
    isUsingDefault: homepageUsingDefault,
    saveHomepageConfig,
    resetHomepageConfig,
  } = useHomepageConfig(needHomepage);

  const {
    allSlides: siteSlides,
    loading: siteSlidesLoading,
    rulesError: siteSlidesError,
    saveSlide: saveSiteSlide,
    deleteSlide: deleteSiteSlide,
  } = useSiteSlides({ includeUnpublished: true, enabled: needSlides });

  const {
    quotes,
    loading: quotesLoading,
    createAdminQuote,
    updateQuoteFull,
    updateQuoteStatus,
    duplicateQuote,
    deleteQuote,
    transferQuoteToMusala,
  } = useQuotes(needQuotes);

  const {
    messages,
    loading: messagesLoading,
    updateMessageStatus,
    deleteMessage,
  } = useContactMessages(needMessages);

  const {
    orders,
    loading: ordersLoading,
    createAdminDirectOrder,
    updateDirectOrderFull,
    updateOrderStatus,
    deleteOrder,
    transferOrderToMusala,
  } = useDirectOrders(needOrders);

  // Musala Overview Data (AdminWorkspace owns its own listeners when activeModule === 'musala')
  const { orders: musalaOrders } = useMusalaOrders(needMusalaOverview);
  const { projects: musalaProjects } = useMusalaProjects(needMusalaProjects);
  const { workers: musalaWorkers } = useMusalaWorkers(needMusalaWorkers);
  const { tasks: musalaTasks } = useMusalaTasks(needMusalaOverview);
  const { reports: musalaReports } = useMusalaReports(needMusalaOverview);
  const { notifications } = useMusalaNotifications(needMusalaOverview);
  const { logs: activityLogs } = useMusalaActivityLogs(needMusalaOverview);

  // Governance Data
  const {
    admins: secondaryAdmins,
    loading: adminsLoading,
    error: adminsError,
    upsertSecondaryAdmin,
  } = useSecondaryAdmins(needSecondaryAdmins);

  const {
    settings,
    loading: settingsLoading,
    rulesError: settingsRulesError,
    saveSettings,
  } = useMusalaSettings(needSettings);

  const {
    media,
    loading: mediaLoading,
    addMediaRecord,
    deleteMediaRecord,
  } = useMusalaMedia(needMedia);

  const unreadMessagesCount = messages.filter((m) => m.status === 'unread').length;
  const pendingOrdersCount = orders.filter((o) => !o.archived && (o.status === 'pending' || o.status === 'in_review')).length;
  const pendingQuotesCount = quotes.filter((q) => !q.archived && (q.status === 'pending' || q.status === 'in_review')).length;
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;

  // Loading / Auth Gate
  if (authLoading || adminCheckLoading || (user && sessionStatus === 'loading')) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-950/90 text-slate-200 p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-sky-400" />
          <p className="text-sm font-medium">Vérification des droits d’administration...</p>
        </div>
      </div>
    );
  }

  if (!isAdminUnlocked) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 overflow-y-auto">
        <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-7 sm:p-8 shadow-2xl text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-extrabold text-white">Accès Administrateur Restreint</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {sessionStatus === 'suspended' || sessionStatus === 'inactive'
                ? `Votre compte est actuellement ${sessionStatus === 'suspended' ? 'suspendu' : 'désactivé'}. L’accès à l’administration est bloqué côté serveur.`
                : user
                ? "Votre compte n’est pas autorisé à accéder à l’administration ICDD.company. L’accès est vérifié côté serveur via votre UID Firebase."
                : "Veuillez vous connecter avec un compte administrateur autorisé."}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
            {!user ? (
              <button
                type="button"
                onClick={() => onNavigate('connexion')}
                className="px-5 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold transition cursor-pointer"
              >
                Se connecter
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('profil')}
                className="px-5 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold transition cursor-pointer"
              >
                Mon profil
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Retour au site
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: {
    id: AdminModuleId;
    label: string;
    icon: React.ElementType;
    badge?: number;
    group: string;
  }[] = [
    { id: 'overview', label: 'Vue générale', icon: LayoutDashboard, group: 'Pilotage' },
    { id: 'orders', label: 'Commandes', icon: ShoppingBag, badge: pendingOrdersCount, group: 'Commercial' },
    { id: 'quotes', label: 'Devis', icon: FileText, badge: pendingQuotesCount, group: 'Commercial' },
    { id: 'messages', label: 'Messages', icon: Mail, badge: unreadMessagesCount, group: 'Commercial' },
    { id: 'homepage', label: "Page d'accueil", icon: Home, group: 'Contenu public' },
    { id: 'products', label: 'Produits', icon: Layers, group: 'Contenu public' },
    { id: 'services', label: 'Services', icon: Wrench, group: 'Contenu public' },
    { id: 'realisations', label: 'Réalisations', icon: ImageIcon, group: 'Contenu public' },
    { id: 'staff', label: 'Équipe publique', icon: Users, group: 'Contenu public' },
    { id: 'musala', label: 'Musala Opérations', icon: Briefcase, group: 'Opérations & Sécurité' },
    { id: 'users', label: 'Utilisateurs & Admins', icon: ShieldCheck, group: 'Opérations & Sécurité' },
    { id: 'documents', label: 'Documents & Médias', icon: FolderOpen, group: 'Opérations & Sécurité' },
    { id: 'settings', label: 'Paramètres', icon: Settings, group: 'Opérations & Sécurité' },
  ];

  const currentNav = navItems.find((n) => n.id === activeModule) || navItems[0];
  const groups = ['Pilotage', 'Commercial', 'Contenu public', 'Opérations & Sécurité'];

  const selectModule = (id: AdminModuleId) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
  };

  return (
    <div
      id="admin-view-container"
      className="flex-1 min-h-0 flex flex-col bg-slate-950/95 text-slate-100 pt-16 sm:pt-20 overflow-hidden"
    >
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[130] max-w-sm rounded-2xl px-4 py-3 shadow-2xl border text-xs font-semibold flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-2 ${
            toast.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
              : 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
          }`}
        >
          {toast.type === 'error' ? (
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Rich Admin Header */}
      <header className="shrink-0 px-4 sm:px-6 py-3 bg-slate-900/95 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-xl bg-white/5 border border-white/10 text-slate-200"
            aria-label="Menu administration"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <img
            src={icddOfficialLogo}
            alt="ICDD"
            className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
                Administration ICDD.company
              </h1>
              {isPrimaryOwner ? (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[10px] font-bold">
                  <Crown className="w-3 h-3" /> Propriétaire
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/35 text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" /> Admin
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {userProfile?.displayName || user.displayName || user.email} · Module :{' '}
              <span className="text-sky-300 font-semibold">{currentNav.label}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('musala')}
            className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            title="Ouvrir l’espace Musala complet"
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Musala</span>
          </button>
          <button
            type="button"
            onClick={() => selectModule('messages')}
            className="relative p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200"
            title="Notifications & messages"
          >
            <Bell className="w-4 h-4" />
            {unreadMessagesCount + unreadNotifsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadMessagesCount + unreadNotifsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => selectModule('settings')}
            className="hidden sm:inline-flex p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200"
            title="Paramètres"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('accueil')}
            className="hidden md:inline-flex px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Site
          </button>
          <button
            type="button"
            onClick={() => signOut().then(() => onNavigate('accueil'))}
            className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
            title="Déconnexion"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Layout: Sidebar + Content */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-slate-900/70 border-r border-white/10 overflow-y-auto p-3 space-y-4">
          {groups.map((grp) => (
            <div key={grp} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">{grp}</p>
              {navItems
                .filter((item) => item.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectModule(item.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                        active
                          ? 'bg-[#005EA6] text-white shadow-lg shadow-sky-950/40'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                            active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-[105] bg-slate-950/80 backdrop-blur-sm flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="w-72 max-w-[85vw] bg-slate-900 border-r border-white/10 h-full overflow-y-auto p-4 space-y-4 pt-20"
              onClick={(e) => e.stopPropagation()}
            >
              {groups.map((grp) => (
                <div key={grp} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">{grp}</p>
                  {navItems
                    .filter((item) => item.group === grp)
                    .map((item) => {
                      const Icon = item.icon;
                      const active = activeModule === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectModule(item.id)}
                          className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
                            active ? 'bg-[#005EA6] text-white' : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4" />
                            {item.label}
                          </span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              ))}
            </aside>
          </div>
        )}

        {/* Active Module Workspace */}
        <section className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-6 pb-16">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <currentNav.icon className="w-5 h-5 text-sky-400" />
                <h2 className="text-lg sm:text-xl font-extrabold text-white">{currentNav.label}</h2>
              </div>
              <span className="text-[11px] text-slate-500 hidden sm:inline">{currentNav.group}</span>
            </div>

            {activeModule === 'overview' && (
              <AdminOverviewTab
                onSelectModule={selectModule}
                onOpenMusala={() => onNavigate('musala')}
                isPrimaryOwner={isPrimaryOwner}
                ownerAdminDocExists={ownerAdminDocExists}
                orders={orders}
                quotes={quotes}
                messages={messages}
                products={allProducts}
                services={allServices}
                realisations={allRealisations}
                staff={allStaff}
                musalaOrders={musalaOrders}
                musalaProjects={musalaProjects}
                musalaWorkers={musalaWorkers}
                musalaTasks={musalaTasks}
                musalaReports={musalaReports}
                activityLogs={activityLogs}
              />
            )}

            {activeModule === 'orders' && (
              <AdminOrdersTab
                orders={orders}
                loading={ordersLoading}
                onCreateOrder={createAdminDirectOrder}
                onUpdateOrder={updateDirectOrderFull}
                onUpdateStatus={updateOrderStatus}
                onDeleteOrder={deleteOrder}
                onTransferToMusala={transferOrderToMusala}
                onNotify={notify}
              />
            )}

            {activeModule === 'quotes' && (
              <AdminQuotesTab
                quotes={quotes}
                loading={quotesLoading}
                onCreateQuote={createAdminQuote}
                onUpdateQuote={updateQuoteFull}
                onUpdateStatus={updateQuoteStatus}
                onDuplicateQuote={duplicateQuote}
                onDeleteQuote={deleteQuote}
                onTransferToMusala={transferQuoteToMusala}
                onNotify={notify}
              />
            )}

            {activeModule === 'messages' && (
              <AdminMessagesTab
                messages={messages}
                loading={messagesLoading}
                onUpdateStatus={updateMessageStatus}
                onDeleteMessage={deleteMessage}
                onNotify={notify}
              />
            )}

            {activeModule === 'products' && (
              <AdminProductsTab
                products={allProducts}
                isUsingStaticFallback={productsStatic}
                loading={productsLoading}
                onSaveProduct={saveProduct}
                onDeleteProduct={deleteProduct}
                onSeedInitial={seedInitialProducts}
                onNotify={notify}
              />
            )}

            {activeModule === 'services' && (
              <AdminServicesTab
                services={allServices}
                isUsingStaticFallback={servicesStatic}
                rulesError={servicesRulesError}
                loading={servicesLoading}
                onSaveService={saveService}
                onDeleteService={deleteService}
                onSeedInitial={seedInitialServices}
                onNotify={notify}
              />
            )}

            {activeModule === 'homepage' && (
              <AdminHomepageTab
                config={homepageConfig}
                loading={homepageLoading}
                rulesError={homepageRulesError}
                isUsingDefault={homepageUsingDefault}
                realisations={allRealisations}
                realisationsStatic={realisationsStatic}
                onSaveConfig={saveHomepageConfig}
                onResetConfig={resetHomepageConfig}
                onSaveRealisation={saveRealisation}
                onDeleteRealisation={deleteRealisation}
                onSeedRealisations={seedInitialRealisations}
                siteSlides={siteSlides}
                siteSlidesLoading={siteSlidesLoading}
                siteSlidesError={siteSlidesError}
                onSaveSiteSlide={saveSiteSlide}
                onDeleteSiteSlide={deleteSiteSlide}
                onOpenModule={selectModule}
                onNotify={notify}
              />
            )}

            {activeModule === 'realisations' && (
              <AdminRealisationsTab
                realisations={allRealisations}
                isUsingStaticFallback={realisationsStatic}
                rulesError={realisationsRulesError}
                loading={realisationsLoading}
                onSave={saveRealisation}
                onDelete={deleteRealisation}
                onSeedInitial={seedInitialRealisations}
                onNotify={notify}
              />
            )}

            {activeModule === 'staff' && (
              <AdminStaffTab
                staff={allStaff}
                musalaWorkers={musalaWorkers}
                isUsingStaticFallback={staffStatic}
                loading={staffLoading}
                onSaveMember={saveStaffMember}
                onDeleteMember={deleteStaffMember}
                onSeedInitial={seedInitialStaff}
                onNotify={notify}
              />
            )}

            {activeModule === 'musala' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-sky-100">
                    <p className="font-bold text-white">Accès complet aux 6 espaces Musala</p>
                    <p className="text-sky-200/80 mt-0.5">
                      Basculer vers le tableau de bord Musala complet pour piloter les commandes, constats Mardi/Jeudi/Samedi, projets, équipes, missions, tâches, rapports et le portail client.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('musala')}
                    className="px-4 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold shrink-0"
                  >
                    Ouvrir Musala plein écran
                  </button>
                </div>
                <AdminWorkspace onNotify={(m) => notify(m, 'success')} />
              </div>
            )}

            {activeModule === 'users' && (
              <div className="space-y-6">
                <SecondaryAdminsPanel
                  isPrimaryOwner={isPrimaryOwner}
                  ownerAdminDocExists={ownerAdminDocExists}
                  admins={secondaryAdmins}
                  loading={adminsLoading}
                  error={adminsError}
                  onUpsertAdmin={upsertSecondaryAdmin}
                  onNotify={notify}
                />
                <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Utilisateurs, rôles métier, matrice des permissions &amp; logs d’audit
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      La gestion complète des comptes travailleurs, métiers, équipes et journaux d’audit est centralisée dans la console Musala.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveModule('musala')}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-semibold cursor-pointer"
                    >
                      Ouvrir la console Musala
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('musala')}
                      className="px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold cursor-pointer"
                    >
                      Musala plein écran
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeModule === 'documents' && (
              <AdminDocumentsTab
                media={media}
                projects={musalaProjects}
                loading={mediaLoading}
                onAddMedia={addMediaRecord}
                onDeleteMedia={deleteMediaRecord}
                onNotify={notify}
              />
            )}

            {activeModule === 'settings' && (
              <AdminSettingsTab
                settings={settings}
                loading={settingsLoading}
                rulesError={settingsRulesError}
                isPrimaryOwner={isPrimaryOwner}
                onSave={saveSettings}
                onNotify={notify}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
