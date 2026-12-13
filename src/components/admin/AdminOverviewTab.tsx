import React from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  ClipboardCheck,
  DollarSign,
  FileText,
  FolderKanban,
  Home,
  Image as ImageIcon,
  Layers,
  Mail,
  ShoppingBag,
  Users,
  Wrench,
} from 'lucide-react';
import { ClientMessage, ClientQuote, DirectOrder, Project, ServiceItem, ShopProduct, StaffMember } from '../../types';
import {
  MusalaActivityLog,
  MusalaOrder,
  MusalaProgressReport,
  MusalaProject,
  MusalaTask,
  MusalaWorker,
} from '../../types/musala';
import { PRIMARY_OWNER_UID } from '../../context/AuthContext';
import { formatFirestoreDate } from '../../utils/csvExport';
import { AlertBanner, HorizontalBarRow, SectionCard, StatCard, StatusBadge } from '../shared/ui';

export type AdminModuleId =
  | 'overview'
  | 'orders'
  | 'quotes'
  | 'messages'
  | 'products'
  | 'services'
  | 'homepage'
  | 'realisations'
  | 'staff'
  | 'musala'
  | 'users'
  | 'documents'
  | 'settings';

interface AdminOverviewTabProps {
  onSelectModule: (mod: AdminModuleId) => void;
  onOpenMusala: () => void;
  isPrimaryOwner: boolean;
  ownerAdminDocExists: boolean | null;
  orders: DirectOrder[];
  quotes: ClientQuote[];
  messages: ClientMessage[];
  products: ShopProduct[];
  services: ServiceItem[];
  realisations: Project[];
  staff: StaffMember[];
  musalaOrders: MusalaOrder[];
  musalaProjects: MusalaProject[];
  musalaWorkers: MusalaWorker[];
  musalaTasks: MusalaTask[];
  musalaReports: MusalaProgressReport[];
  activityLogs?: MusalaActivityLog[];
}

const PROJECT_STATUS_TONE: Record<string, 'info' | 'warning' | 'success' | 'danger' | 'neutral' | 'accent'> = {
  planning: 'neutral',
  prep: 'info',
  in_progress: 'accent',
  inspection: 'warning',
  delayed: 'danger',
  completed: 'success',
  closed: 'success',
  archived: 'neutral',
};

const PROJECT_STATUS_LABEL: Record<string, string> = {
  planning: 'Planification',
  prep: 'Préparation',
  in_progress: 'En cours',
  inspection: 'Inspection',
  delayed: 'Retard',
  completed: 'Terminé',
  closed: 'Clôturé',
  archived: 'Archivé',
};

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  onSelectModule,
  onOpenMusala,
  isPrimaryOwner,
  ownerAdminDocExists,
  orders,
  quotes,
  messages,
  products,
  services,
  realisations,
  staff,
  musalaOrders,
  musalaProjects,
  musalaWorkers,
  musalaTasks,
  musalaReports,
  activityLogs = [],
}) => {
  const nonArchivedOrders = orders.filter((o) => !o.archived);
  const activeOrders = nonArchivedOrders.filter((o) => !o.cancelled);
  const pendingOrders = activeOrders.filter((o) => o.status === 'pending' || o.status === 'in_review').length;
  const inProgressOrders = activeOrders.filter((o) => o.status === 'confirmed' || o.status === 'in_progress').length;
  const completedOrders = activeOrders.filter((o) => o.status === 'completed').length;
  const cancelledOrders = nonArchivedOrders.filter((o) => o.cancelled || o.status === 'cancelled').length;
  const transferredOrders = orders.filter((o) => Boolean(o.musalaOrderId)).length;

  const acceptedRevenue = activeOrders.reduce(
    (sum, o) => sum + (Number(o.acceptedPrice ?? o.estimatedPrice) || 0),
    0
  );
  const receivedDeposits = activeOrders.reduce((sum, o) => sum + (Number(o.receivedDeposit) || 0), 0);
  const remainingBalance = Math.max(0, acceptedRevenue - receivedDeposits);
  const collectionPct = acceptedRevenue > 0 ? Math.min(100, Math.round((receivedDeposits / acceptedRevenue) * 100)) : 0;

  const pendingQuotes = quotes.filter(
    (q) => !q.archived && ['pending', 'in_review', 'draft', 'awaiting_client'].includes(q.status)
  ).length;
  const unreadMessages = messages.filter((m) => m.status === 'unread').length;

  const activeProjectsList = musalaProjects.filter((p) =>
    ['planning', 'prep', 'in_progress', 'inspection', 'delayed'].includes(p.status)
  );
  const delayedProjectsCount = musalaProjects.filter((p) => p.status === 'delayed').length;
  const activeWorkers = musalaWorkers.filter((w) => w.status === 'active').length;
  const pendingReports = musalaReports.filter((r) => r.status === 'pending' || r.status === 'verified').length;
  const openTasks = musalaTasks.filter((t) => !['approved', 'rejected'].includes(t.status)).length;

  const maxOrderBucket = Math.max(pendingOrders, inProgressOrders, completedOrders, cancelledOrders, 1);
  const recentLogs = activityLogs.slice(0, 6);

  const cards: {
    id: AdminModuleId;
    label: string;
    value: string | number;
    sub: string;
    icon: React.ElementType;
    accent: string;
  }[] = [
    {
      id: 'orders',
      label: 'Commandes commerciales',
      value: nonArchivedOrders.length,
      sub: `${pendingOrders} à traiter · ${transferredOrders} transférées Musala`,
      icon: ShoppingBag,
      accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
    },
    {
      id: 'quotes',
      label: 'Devis clients',
      value: quotes.filter((q) => !q.archived).length,
      sub: `${pendingQuotes} en cours / attente`,
      icon: FileText,
      accent: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
    },
    {
      id: 'messages',
      label: 'Messages contact',
      value: messages.length,
      sub: `${unreadMessages} non lu(s)`,
      icon: Mail,
      accent:
        unreadMessages > 0
          ? 'text-amber-400 bg-amber-500/15 border-amber-500/30'
          : 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    },
    {
      id: 'products',
      label: 'Catalogue produits',
      value: products.filter((p) => !p.archived).length,
      sub: `${products.filter((p) => p.published !== false && !p.archived).length} publié(s)`,
      icon: Layers,
      accent: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
    },
    {
      id: 'services',
      label: 'Services ICDD',
      value: services.filter((s) => !s.archived).length,
      sub: `${services.filter((s) => s.published !== false && !s.archived).length} publié(s)`,
      icon: Wrench,
      accent: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
    },
    {
      id: 'homepage',
      label: "Page d'accueil",
      value: 'Home & Domaines',
      sub: 'Hero, images univers & blocs 2/écran',
      icon: Home,
      accent: 'text-[#00D7FF] bg-[#005EA6]/25 border-sky-400/40',
    },
    {
      id: 'realisations',
      label: 'Réalisations',
      value: realisations.filter((r) => !r.archived).length,
      sub: `${realisations.filter((r) => r.published !== false && !r.archived).length} publiée(s)`,
      icon: ImageIcon,
      accent: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
    },
    {
      id: 'staff',
      label: 'Équipe publique',
      value: staff.filter((m) => !m.archived).length,
      sub: `${staff.filter((m) => m.published !== false && !m.archived).length} affiché(s) sur le site`,
      icon: Users,
      accent: 'text-teal-400 bg-teal-500/15 border-teal-500/30',
    },
    {
      id: 'musala',
      label: 'Projets Musala actifs',
      value: activeProjectsList.length,
      sub: `${musalaOrders.length} commande(s) · ${activeWorkers} travailleur(s)`,
      icon: FolderKanban,
      accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    },
  ];

  return (
    <div className="space-y-6">
      {isPrimaryOwner && ownerAdminDocExists === false && (
        <AlertBanner
          tone="warning"
          title={`Document propriétaire /admins/${PRIMARY_OWNER_UID} non détecté dans Firestore`}
        >
          Votre accès propriétaire reste protégé côté serveur par les règles Firestore (UID vérifié). Par sécurité, l’application n’effectue plus d’auto-promotion automatique côté client. Créez ce document une fois depuis la Console Firebase ou Admin SDK avec{' '}
          <code>&#123; uid: &quot;{PRIMARY_OWNER_UID}&quot;, email: &quot;charlysalamau@gmail.com&quot;, role: &quot;owner&quot;, active: true &#125;</code>.
        </AlertBanner>
      )}

      {(delayedProjectsCount > 0 || pendingReports > 0 || unreadMessages > 0) && (
        <AlertBanner
          tone={delayedProjectsCount > 0 ? 'danger' : 'info'}
          title="Actions prioritaires détectées"
          action={
            <button
              type="button"
              onClick={delayedProjectsCount > 0 || pendingReports > 0 ? onOpenMusala : () => onSelectModule('messages')}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition cursor-pointer"
            >
              Traiter maintenant
            </button>
          }
        >
          {[
            delayedProjectsCount > 0 ? `${delayedProjectsCount} projet(s) en retard` : null,
            pendingReports > 0 ? `${pendingReports} rapport(s) terrain en attente de validation` : null,
            unreadMessages > 0 ? `${unreadMessages} message(s) client non lu(s)` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AlertBanner>
      )}

      {/* Executive KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Volume commandes actives"
          value={`${acceptedRevenue.toLocaleString('fr-FR')} $`}
          sub={`${activeOrders.length} commande(s) hors annulées/archivées`}
          icon={<DollarSign className="w-4 h-4 text-sky-400" />}
          onClick={() => onSelectModule('orders')}
        />
        <StatCard
          label="Acomptes encaissés"
          value={`${receivedDeposits.toLocaleString('fr-FR')} $`}
          sub={`${collectionPct}% encaissé · solde ${remainingBalance.toLocaleString('fr-FR')} $`}
          tone="success"
          icon={<BarChart3 className="w-4 h-4 text-emerald-400" />}
          onClick={() => onSelectModule('orders')}
        />
        <StatCard
          label="Rapports & tâches ouverts"
          value={`${pendingReports} / ${openTasks}`}
          sub="Rapports à valider · tâches terrain actives"
          tone={pendingReports > 0 ? 'warning' : 'info'}
          icon={<ClipboardCheck className="w-4 h-4 text-amber-400" />}
          onClick={onOpenMusala}
        />
        <StatCard
          label="Projets en retard"
          value={delayedProjectsCount}
          sub={`${activeProjectsList.length} projet(s) actif(s) · ${activeWorkers} travailleur(s)`}
          tone={delayedProjectsCount > 0 ? 'danger' : 'default'}
          icon={<FolderKanban className="w-4 h-4 text-rose-400" />}
          onClick={onOpenMusala}
        />
      </div>

      {/* Real-Data Operational Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard
          title="Répartition des commandes commerciales"
          subtitle="Données Firestore en temps réel (hors archivées)"
          action={
            <button
              type="button"
              onClick={() => onSelectModule('orders')}
              className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              Voir tout
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="space-y-3.5">
            <HorizontalBarRow
              label="En attente / révision"
              value={pendingOrders}
              max={maxOrderBucket}
              colorClass="bg-amber-400"
            />
            <HorizontalBarRow
              label="Confirmées / en cours"
              value={inProgressOrders}
              max={maxOrderBucket}
              colorClass="bg-sky-500"
            />
            <HorizontalBarRow
              label="Terminées"
              value={completedOrders}
              max={maxOrderBucket}
              colorClass="bg-emerald-500"
            />
            <HorizontalBarRow
              label="Annulées"
              value={cancelledOrders}
              max={maxOrderBucket}
              colorClass="bg-rose-500"
            />
            <div className="pt-3 border-t border-white/[0.07]">
              <HorizontalBarRow
                label="Taux d’encaissement (acomptes / volume actif)"
                value={collectionPct}
                max={100}
                valueSuffix="%"
                colorClass="bg-emerald-400"
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Avancement des projets Musala actifs"
          subtitle={`${activeProjectsList.length} chantier(s) en suivi opérationnel`}
          action={
            <button
              type="button"
              onClick={onOpenMusala}
              className="px-3 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
            >
              Ouvrir Musala
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {activeProjectsList.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Aucun projet Musala actif pour le moment.
            </p>
          ) : (
            <div className="space-y-3.5">
              {activeProjectsList.slice(0, 5).map((proj) => {
                const pct = Math.max(0, Math.min(100, Number(proj.progressPercentage) || 0));
                const isDelayed = proj.status === 'delayed';
                return (
                  <div key={proj.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-200 font-medium truncate">
                        <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                          {proj.projectCode || proj.id.slice(0, 8)}
                        </span>
                        {proj.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge tone={PROJECT_STATUS_TONE[proj.status] || 'neutral'}>
                          {PROJECT_STATUS_LABEL[proj.status] || proj.status}
                        </StatusBadge>
                        <span className="font-semibold text-white tabular-nums w-9 text-right">{pct}%</span>
                      </div>
                    </div>
                    <div
                      className="w-full h-2 rounded-full bg-slate-800 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Avancement ${proj.name}`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isDelayed ? 'bg-rose-500' : pct >= 80 ? 'bg-emerald-400' : 'bg-[#00D7FF]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Clickable KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectModule(c.id)}
              className="group text-left rounded-2xl bg-slate-900/80 hover:bg-slate-800/90 border border-white/[0.08] hover:border-sky-400/40 p-5 transition flex flex-col justify-between"
            >
              <div className="flex items-center justify-between w-full">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${c.accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-sky-300 transition" />
              </div>
              <div className="mt-4">
                <p className="text-2xl font-extrabold text-white tabular-nums">{c.value}</p>
                <p className="text-xs font-semibold text-slate-200 mt-0.5">{c.label}</p>
                <p className="text-[11px] text-slate-400 mt-1">{c.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Split: Quick Actions + Recent Immutable Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <SectionCard
          title="Raccourcis de gestion rapide"
          subtitle="Accès direct aux modules ICDD & Musala"
          className="lg:col-span-2"
          action={
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5" />
              ICDD
            </span>
          }
        >
          <div className="flex flex-wrap gap-2">
            {[
              { label: '+ Nouvelle commande', mod: 'orders' as AdminModuleId },
              { label: '+ Nouveau devis', mod: 'quotes' as AdminModuleId },
              { label: '+ Ajouter un produit', mod: 'products' as AdminModuleId },
              { label: '+ Ajouter un service', mod: 'services' as AdminModuleId },
              { label: '+ Ajouter une réalisation', mod: 'realisations' as AdminModuleId },
              { label: '+ Membre équipe publique', mod: 'staff' as AdminModuleId },
              { label: 'Utilisateurs & admins', mod: 'users' as AdminModuleId },
              { label: 'Documents & médias', mod: 'documents' as AdminModuleId },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={() => onSelectModule(btn.mod)}
                className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-xs font-semibold text-slate-200 hover:text-white transition inline-flex items-center gap-1.5"
              >
                <Briefcase className="w-3.5 h-3.5 text-sky-400" />
                {btn.label}
              </button>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          title="Journal d’audit récent (immuable)"
          subtitle="Dernières actions tracées dans musala_activity_logs"
          className="lg:col-span-3"
          action={
            <button
              type="button"
              onClick={() => onSelectModule('users')}
              className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              Audit complet
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {recentLogs.length === 0 ? (
            <p className="text-xs text-slate-400 py-5 text-center">
              Aucune entrée d’audit enregistrée pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Activity className="w-3.5 h-3.5 text-sky-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-100 font-medium truncate">
                        <span className="font-mono text-[10px] text-sky-300 mr-1.5">{log.action}</span>
                        {log.details || `${log.resourceType}/${log.resourceId}`}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {log.actorName || log.actorId} · <span className="font-mono">{log.actorRole || 'staff'}</span>
                      </p>
                    </div>
                  </div>
                  <StatusBadge tone={log.result === 'error' ? 'danger' : 'neutral'} mono className="shrink-0">
                    {formatFirestoreDate(log.createdAt)}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};
