import React from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Mail,
  ShieldAlert,
  ShoppingBag,
  Users,
  Wrench,
} from 'lucide-react';
import { ClientMessage, ClientQuote, DirectOrder, Project, ServiceItem, ShopProduct, StaffMember } from '../../types';
import { MusalaOrder, MusalaProgressReport, MusalaProject, MusalaTask, MusalaWorker } from '../../types/musala';
import { PRIMARY_OWNER_UID } from '../../context/AuthContext';

export type AdminModuleId =
  | 'overview'
  | 'orders'
  | 'quotes'
  | 'messages'
  | 'products'
  | 'services'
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
}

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
}) => {
  const pendingOrders = orders.filter((o) => !o.archived && !o.cancelled && (o.status === 'pending' || o.status === 'in_review')).length;
  const transferredOrders = orders.filter((o) => Boolean(o.musalaOrderId)).length;
  const acceptedRevenue = orders
    .filter((o) => !o.cancelled && !o.archived)
    .reduce((sum, o) => sum + (Number(o.acceptedPrice ?? o.estimatedPrice) || 0), 0);
  const receivedDeposits = orders
    .filter((o) => !o.cancelled && !o.archived)
    .reduce((sum, o) => sum + (Number(o.receivedDeposit) || 0), 0);

  const pendingQuotes = quotes.filter((q) => !q.archived && ['pending', 'in_review', 'draft', 'awaiting_client'].includes(q.status)).length;
  const unreadMessages = messages.filter((m) => m.status === 'unread').length;
  const activeProjects = musalaProjects.filter((p) => ['planning', 'prep', 'in_progress', 'inspection', 'delayed'].includes(p.status)).length;
  const activeWorkers = musalaWorkers.filter((w) => w.status === 'active').length;
  const pendingReports = musalaReports.filter((r) => r.status === 'pending' || r.status === 'verified').length;
  const openTasks = musalaTasks.filter((t) => !['approved', 'rejected'].includes(t.status)).length;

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
      value: orders.filter((o) => !o.archived).length,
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
      accent: unreadMessages > 0 ? 'text-amber-400 bg-amber-500/15 border-amber-500/30' : 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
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
      value: activeProjects,
      sub: `${musalaOrders.length} commande(s) · ${activeWorkers} travailleur(s)`,
      icon: FolderKanban,
      accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    },
  ];

  return (
    <div className="space-y-6">
      {isPrimaryOwner && ownerAdminDocExists === false && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-100 space-y-1">
            <p className="font-bold text-amber-300">
              Document propriétaire <code>/admins/{PRIMARY_OWNER_UID}</code> non détecté dans Firestore
            </p>
            <p className="text-amber-100/90 leading-relaxed">
              Votre accès propriétaire reste protégé côté serveur par les règles Firestore (UID vérifié). Par sécurité, l’application n’effectue plus d’auto-promotion automatique côté client. Créez ce document une fois depuis la Console Firebase ou Admin SDK avec <code>&#123; uid: &quot;{PRIMARY_OWNER_UID}&quot;, email: &quot;charlysalamau@gmail.com&quot;, role: &quot;owner&quot;, active: true &#125;</code>.
            </p>
          </div>
        </div>
      )}

      {/* Commercial Financial Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5">
          <p className="text-xs font-medium text-slate-400">Volume commandes actives</p>
          <p className="text-2xl font-extrabold text-white mt-1">
            {acceptedRevenue.toLocaleString('fr-FR')} $
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Calculé en temps réel (hors annulées et archivées)
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5">
          <p className="text-xs font-medium text-slate-400">Acomptes encaissés</p>
          <p className="text-2xl font-extrabold text-emerald-400 mt-1">
            {receivedDeposits.toLocaleString('fr-FR')} $
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Solde estimé restant : {Math.max(0, acceptedRevenue - receivedDeposits).toLocaleString('fr-FR')} $
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-400">Supervision Musala</p>
            <p className="text-lg font-bold text-white mt-1">
              {pendingReports} rapport(s) · {openTasks} tâche(s)
            </p>
            <p className="text-[11px] text-slate-400 mt-1">En attente d’action terrain</p>
          </div>
          <button
            type="button"
            onClick={onOpenMusala}
            className="px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
          >
            Ouvrir
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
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
              className="group text-left rounded-2xl bg-slate-900/80 hover:bg-slate-800/90 border border-white/10 hover:border-sky-400/40 p-5 transition flex flex-col justify-between"
            >
              <div className="flex items-center justify-between w-full">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${c.accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-sky-300 transition" />
              </div>
              <div className="mt-4">
                <p className="text-2xl font-extrabold text-white">{c.value}</p>
                <p className="text-xs font-semibold text-slate-200 mt-0.5">{c.label}</p>
                <p className="text-[11px] text-slate-400 mt-1">{c.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-sky-400" />
            Raccourcis de gestion rapide
          </h3>
          <span className="text-[11px] text-slate-400 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5" />
            ICDD.company &amp; Musala
          </span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {[
            { label: '+ Nouvelle commande', mod: 'orders' as AdminModuleId },
            { label: '+ Nouveau devis', mod: 'quotes' as AdminModuleId },
            { label: '+ Ajouter un produit', mod: 'products' as AdminModuleId },
            { label: '+ Ajouter un service', mod: 'services' as AdminModuleId },
            { label: '+ Ajouter une réalisation', mod: 'realisations' as AdminModuleId },
            { label: '+ Membre équipe publique', mod: 'staff' as AdminModuleId },
            { label: 'Gérer utilisateurs & admins', mod: 'users' as AdminModuleId },
            { label: 'Documents & médias', mod: 'documents' as AdminModuleId },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => onSelectModule(btn.mod)}
              className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-xs font-semibold text-slate-200 hover:text-white transition inline-flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-sky-400" />
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
