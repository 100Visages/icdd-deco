import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightCircle,
  Ban,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DirectOrder, DirectOrderStatus, OrderPaymentStatus } from '../../types';
import { ConfirmModal } from '../shared/ConfirmModal';
import { EmptyState, PaginationBar } from '../shared/ui';
import { exportRowsToCsv, formatFirestoreDate } from '../../utils/csvExport';
import { uploadFileToSupabase } from '../../lib/supabase';

interface AdminOrdersTabProps {
  orders: DirectOrder[];
  loading: boolean;
  onCreateOrder: (order: Omit<DirectOrder, 'id' | 'createdAt'>) => Promise<string>;
  onUpdateOrder: (id: string, updates: Partial<DirectOrder>) => Promise<void>;
  onUpdateStatus: (id: string, status: DirectOrderStatus) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
  onTransferToMusala: (order: DirectOrder) => Promise<{ musalaId: string; orderCode: string }>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_LABELS: Record<DirectOrderStatus, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  in_review: { label: 'En étude', color: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  contacted: { label: 'Contacté', color: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  confirmed: { label: 'Confirmée', color: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  in_progress: { label: 'En cours', color: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  completed: { label: 'Terminée', color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  cancelled: { label: 'Annulée', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  archived: { label: 'Archivée', color: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

const EMPTY_FORM: Omit<DirectOrder, 'id' | 'createdAt'> = {
  itemId: 'manual_admin',
  title: '',
  category: 'Décoration',
  serviceType: 'Décoration intérieure',
  imageUrl: '',
  clientName: '',
  clientPhone: '',
  clientEmail: '',
  address: '',
  commune: 'Gombe',
  preferredContact: 'whatsapp',
  description: '',
  notes: '',
  urgency: 'normal',
  estimatedPrice: 0,
  acceptedPrice: 0,
  expectedDeposit: 0,
  receivedDeposit: 0,
  currency: 'USD',
  paymentStatus: 'unpaid',
  quoteRef: '',
  internalNotes: '',
  nextAction: '',
  assigneeName: '',
  attachments: [],
  status: 'pending',
  archived: false,
  cancelled: false,
};

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  orders,
  loading,
  onCreateOrder,
  onUpdateOrder,
  onUpdateStatus,
  onDeleteOrder,
  onTransferToMusala,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'transferred' | DirectOrderStatus>('active');
  const [sortBy, setSortBy] = useState<'newest' | 'amount_desc' | 'client_asc'>('newest');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<DirectOrder, 'id' | 'createdAt'>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    itemName?: string;
    message: string;
    consequences?: string[];
    severity: 'danger' | 'warning' | 'info';
    confirmLabel: string;
    requireText?: string;
    action: () => Promise<void>;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (statusFilter === 'active' && (o.archived || o.status === 'archived')) return false;
      if (statusFilter === 'transferred' && !o.musalaOrderId) return false;
      if (!['all', 'active', 'transferred'].includes(statusFilter) && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (o.orderCode || '').toLowerCase().includes(q) ||
        o.clientName.toLowerCase().includes(q) ||
        o.clientPhone.toLowerCase().includes(q) ||
        o.title.toLowerCase().includes(q) ||
        o.commune.toLowerCase().includes(q) ||
        (o.musalaOrderCode || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'amount_desc') {
      return [...list].sort((a, b) => (Number(b.acceptedPrice ?? b.estimatedPrice) || 0) - (Number(a.acceptedPrice ?? a.estimatedPrice) || 0));
    }
    if (sortBy === 'client_asc') {
      return [...list].sort((a, b) => a.clientName.localeCompare(b.clientName));
    }
    return list;
  }, [orders, search, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (o: DirectOrder) => {
    setEditingId(o.id);
    const { id: _id, createdAt: _c, ...rest } = o;
    setForm({
      ...EMPTY_FORM,
      ...rest,
      estimatedPrice: Number(o.estimatedPrice) || 0,
      acceptedPrice: Number(o.acceptedPrice) || 0,
      expectedDeposit: Number(o.expectedDeposit) || 0,
      receivedDeposit: Number(o.receivedDeposit) || 0,
      attachments: o.attachments || [],
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'orders');
      setForm((prev) => ({
        ...prev,
        imageUrl: prev.imageUrl || res.url,
        attachments: [...(prev.attachments || []), res.url],
      }));
      onNotify(
        res.source === 'supabase'
          ? 'Pièce jointe téléversée sur Supabase.'
          : `Pièce jointe optimisée (${Math.round((res.byteSize || res.url.length) / 1024)} Ko) — aucun bucket Supabase actif.`,
        'success'
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors du téléversement du fichier.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.clientName.trim().length < 2) {
      setFormError('Le nom du client est obligatoire (min. 2 caractères).');
      return;
    }
    if (form.clientPhone.trim().length < 5) {
      setFormError('Le téléphone du client est obligatoire.');
      return;
    }
    if (form.title.trim().length < 2) {
      setFormError('Le titre / objet de la commande est obligatoire.');
      return;
    }
    if (!form.commune.trim()) {
      setFormError('La commune / localisation du chantier est obligatoire.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const baseAmount = Number(form.acceptedPrice) > 0 ? Number(form.acceptedPrice) : Number(form.estimatedPrice) || 0;
      const received = Number(form.receivedDeposit) || 0;
      const autoPayment: OrderPaymentStatus =
        form.paymentStatus === 'refunded'
          ? 'refunded'
          : received <= 0
          ? 'unpaid'
          : baseAmount > 0 && received >= baseAmount
          ? 'paid'
          : 'partial';

      const payload: Omit<DirectOrder, 'id' | 'createdAt'> = {
        ...form,
        title: form.title.trim(),
        clientName: form.clientName.trim(),
        clientPhone: form.clientPhone.trim(),
        clientEmail: (form.clientEmail || '').trim(),
        commune: form.commune.trim(),
        estimatedPrice: Math.max(0, Number(form.estimatedPrice) || 0),
        acceptedPrice: Math.max(0, Number(form.acceptedPrice) || 0),
        expectedDeposit: Math.max(0, Number(form.expectedDeposit) || 0),
        receivedDeposit: Math.max(0, received),
        paymentStatus: autoPayment,
        archived: form.status === 'archived',
        cancelled: form.status === 'cancelled',
      };

      if (editingId) {
        await onUpdateOrder(editingId, payload);
        onNotify('Commande mise à jour avec succès.', 'success');
      } else {
        await onCreateOrder(payload);
        onNotify('Nouvelle commande enregistrée.', 'success');
      }
      setShowForm(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      `icdd_commandes_${new Date().toISOString().slice(0, 10)}`,
      [
        'Code',
        'Date',
        'Client',
        'Téléphone',
        'Email',
        'Commune',
        'Objet',
        'Catégorie',
        'Statut',
        'Estimé ($)',
        'Accepté ($)',
        'Acompte reçu ($)',
        'Solde ($)',
        'Paiement',
        'Code Musala',
      ],
      filtered.map((o) => {
        const ref = Number(o.acceptedPrice) > 0 ? Number(o.acceptedPrice) : Number(o.estimatedPrice) || 0;
        const rec = Number(o.receivedDeposit) || 0;
        return [
          o.orderCode || o.id,
          formatFirestoreDate(o.createdAt),
          o.clientName,
          o.clientPhone,
          o.clientEmail || '',
          o.commune,
          o.title,
          o.category,
          STATUS_LABELS[o.status]?.label || o.status,
          o.estimatedPrice ?? 0,
          o.acceptedPrice ?? 0,
          rec,
          Math.max(0, ref - rec),
          o.paymentStatus || 'unpaid',
          o.musalaOrderCode || '',
        ];
      })
    );
    onNotify('Export CSV généré.', 'success');
  };

  const basePrice = Number(form.acceptedPrice) > 0 ? Number(form.acceptedPrice) : Number(form.estimatedPrice) || 0;
  const remainingBalance = Math.max(0, basePrice - (Number(form.receivedDeposit) || 0));

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher client, code, téléphone, commune..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
          >
            <option value="active">Actives (hors archivées)</option>
            <option value="all">Toutes ({orders.length})</option>
            <option value="transferred">Transférées Musala</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
          >
            <option value="newest">Plus récentes</option>
            <option value="amount_desc">Montant décroissant</option>
            <option value="client_asc">Client (A → Z)</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            Ajouter une commande
          </button>
        </div>
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="py-12 flex items-center justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Chargement des commandes...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucune commande trouvée pour ce filtre"
          description="Modifiez vos critères de recherche ou créez une nouvelle commande."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3">
          {pagedOrders.map((o) => {
            const st = STATUS_LABELS[o.status] || STATUS_LABELS.pending;
            const total = Number(o.acceptedPrice) > 0 ? Number(o.acceptedPrice) : Number(o.estimatedPrice) || 0;
            const rec = Number(o.receivedDeposit) || 0;
            const bal = Math.max(0, total - rec);

            return (
              <div
                key={o.id}
                className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {o.imageUrl ? (
                    <img
                      src={o.imageUrl}
                      alt={o.title}
                      loading="lazy"
                      className="w-16 h-16 rounded-xl object-cover border border-white/10 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                      ICDD
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono text-sky-300">{o.orderCode || o.id.slice(0, 14)}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${st.color}`}>
                        {st.label}
                      </span>
                      {o.urgency === 'urgent' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                          Urgent
                        </span>
                      )}
                      {o.musalaOrderCode && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Musala: {o.musalaOrderCode}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-white truncate">{o.title}</h4>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                      <span className="font-semibold text-white">{o.clientName}</span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Phone className="w-3 h-3" /> {o.clientPhone}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <MapPin className="w-3 h-3" /> {o.commune}
                      </span>
                      <span className="text-slate-500">{formatFirestoreDate(o.createdAt)}</span>
                    </div>
                    {(o.description || o.notes) && (
                      <p className="text-xs text-slate-400 line-clamp-2">{o.description || o.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                  <div className="text-left lg:text-right">
                    <p className="text-sm font-extrabold text-white">
                      {total.toLocaleString('fr-FR')} {o.currency || 'USD'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Reçu: <span className="text-emerald-300">{rec.toLocaleString('fr-FR')} $</span> · Solde:{' '}
                      <span className={bal > 0 ? 'text-amber-300' : 'text-emerald-300'}>{bal.toLocaleString('fr-FR')} $</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={o.status}
                      onChange={(e) => {
                        const next = e.target.value as DirectOrderStatus;
                        onUpdateStatus(o.id, next)
                          .then(() => onNotify('Statut mis à jour.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur statut.', 'error'));
                      }}
                      className="px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-[11px] text-slate-200"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>

                    {!o.musalaOrderId && o.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Transférer vers Musala',
                            itemName: `${o.orderCode || o.id} — ${o.clientName}`,
                            message:
                              'Cette action crée une commande opérationnelle dans Musala avec les informations client, chantier et financières, et conserve un lien stable anti-doublon.',
                            consequences: [
                              `Service : ${o.serviceType || o.title}`,
                              `Localisation : ${o.commune}`,
                              `Montant de référence : ${total.toLocaleString('fr-FR')} ${o.currency || 'USD'}`,
                              'Le transfert est unique (aucun doublon ne sera possible).',
                            ],
                            severity: 'info',
                            confirmLabel: 'Transférer vers Musala',
                            action: async () => {
                              const res = await onTransferToMusala(o);
                              onNotify(`Commande transférée vers Musala (${res.orderCode}).`, 'success');
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                        title="Transférer vers Musala"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        Musala
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEdit(o)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300 transition"
                      title="Modifier"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {o.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Annuler la commande',
                            itemName: `${o.orderCode || o.id} — ${o.clientName}`,
                            message: 'La commande sera marquée comme annulée tout en conservant son historique commercial.',
                            severity: 'warning',
                            confirmLabel: 'Annuler la commande',
                            action: async () => {
                              await onUpdateStatus(o.id, 'cancelled');
                              onNotify('Commande annulée.', 'success');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 border border-white/10 text-slate-300 hover:text-amber-300 transition"
                        title="Annuler (conserve historique)"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {o.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: 'Archiver la commande',
                            itemName: `${o.orderCode || o.id} — ${o.clientName}`,
                            message: 'La commande sera masquée de la vue active mais restera consultable via le filtre Archivée.',
                            severity: 'warning',
                            confirmLabel: 'Archiver',
                            action: async () => {
                              await onUpdateStatus(o.id, 'archived');
                              onNotify('Commande archivée.', 'success');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-slate-500/30 border border-white/10 text-slate-300 transition"
                        title="Archiver"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: 'Supprimer définitivement la commande',
                          itemName: `${o.orderCode || o.id} — ${o.clientName}`,
                          message: o.musalaOrderId
                            ? `Attention : cette commande est déjà liée à la commande Musala ${o.musalaOrderCode}. Préférez l’archivage pour préserver la traçabilité.`
                            : 'Cette suppression est irréversible et efface le document Firestore.',
                          consequences: o.musalaOrderId
                            ? ['La commande Musala liée ne sera PAS supprimée.', 'La référence commerciale disparaîtra.']
                            : ['Action définitive, aucune restauration possible.'],
                          severity: 'danger',
                          confirmLabel: 'Supprimer définitivement',
                          requireText: o.musalaOrderId ? 'SUPPRIMER' : undefined,
                          action: async () => {
                            await onDeleteOrder(o.id);
                            onNotify('Commande supprimée définitivement.', 'success');
                          },
                        })
                      }
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition"
                      title="Supprimer définitivement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
          <PaginationBar
            page={safePage}
            pageSize={PAGE_SIZE}
            totalItems={filtered.length}
            onPageChange={setPage}
            label="commandes"
          />
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 z-10 px-6 py-4 bg-slate-900/95 backdrop-blur border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingId ? 'Modifier la commande commerciale' : 'Nouvelle commande commerciale'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {formError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200">
                  {formError}
                </div>
              )}

              {/* Section 1: Client */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">1. Informations client</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Nom complet *</label>
                    <input
                      type="text"
                      required
                      value={form.clientName}
                      onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Téléphone / WhatsApp *</label>
                    <input
                      type="text"
                      required
                      value={form.clientPhone}
                      onChange={(e) => setForm({ ...form, clientPhone: e.target.value })}
                      placeholder="+243 ..."
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Email</label>
                    <input
                      type="email"
                      value={form.clientEmail || ''}
                      onChange={(e) => setForm({ ...form, clientEmail: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Canal de contact préféré</label>
                    <select
                      value={form.preferredContact || 'whatsapp'}
                      onChange={(e) => setForm({ ...form, preferredContact: e.target.value as DirectOrder['preferredContact'] })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    >
                      <option value="whatsapp">WhatsApp</option>
                      <option value="phone">Téléphone</option>
                      <option value="email">Email</option>
                      <option value="other">Autre</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Commune / Zone *</label>
                    <input
                      type="text"
                      required
                      value={form.commune}
                      onChange={(e) => setForm({ ...form, commune: e.target.value })}
                      placeholder="Gombe, Ngaliema, Limete..."
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Adresse précise</label>
                    <input
                      type="text"
                      value={form.address || ''}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Order Details */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">2. Détails de la commande</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Objet / Titre de la commande *</label>
                    <input
                      type="text"
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="Ex: Aménagement salon + faux plafond LED"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Catégorie</label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    >
                      {['Décoration', 'Staff', 'Peintures', 'Cuisines', 'Portes', 'Meubles', 'Bureaux', 'Appartements', 'Chambres', 'Autre'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Type de service</label>
                    <input
                      type="text"
                      value={form.serviceType || ''}
                      onChange={(e) => setForm({ ...form, serviceType: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Urgence</label>
                    <select
                      value={form.urgency || 'normal'}
                      onChange={(e) => setForm({ ...form, urgency: e.target.value as DirectOrder['urgency'] })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    >
                      <option value="normal">Normale</option>
                      <option value="high">Élevée</option>
                      <option value="urgent">Urgente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Statut</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as DirectOrderStatus })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Description / Besoin client</label>
                    <textarea
                      rows={3}
                      value={form.description || ''}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Financials */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">3. Suivi financier (USD)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Montant estimé</label>
                    <input
                      type="number"
                      min={0}
                      value={form.estimatedPrice ?? 0}
                      onChange={(e) => setForm({ ...form, estimatedPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Montant accepté</label>
                    <input
                      type="number"
                      min={0}
                      value={form.acceptedPrice ?? 0}
                      onChange={(e) => setForm({ ...form, acceptedPrice: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Acompte attendu</label>
                    <input
                      type="number"
                      min={0}
                      value={form.expectedDeposit ?? 0}
                      onChange={(e) => setForm({ ...form, expectedDeposit: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Acompte reçu</label>
                    <input
                      type="number"
                      min={0}
                      value={form.receivedDeposit ?? 0}
                      onChange={(e) => setForm({ ...form, receivedDeposit: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Référence devis :{' '}
                    <input
                      type="text"
                      value={form.quoteRef || ''}
                      onChange={(e) => setForm({ ...form, quoteRef: e.target.value })}
                      placeholder="ICDD-D-2026-..."
                      className="ml-1 px-2 py-0.5 rounded bg-slate-900 border border-white/10 text-white w-36"
                    />
                  </span>
                  <span className="font-bold text-white">
                    Solde calculé :{' '}
                    <span className={remainingBalance > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                      {remainingBalance.toLocaleString('fr-FR')} USD
                    </span>
                  </span>
                </div>
              </div>

              {/* Section 4: Internal & Attachments */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">4. Notes internes &amp; pièces jointes</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Prochaine action</label>
                    <input
                      type="text"
                      value={form.nextAction || ''}
                      onChange={(e) => setForm({ ...form, nextAction: e.target.value })}
                      placeholder="Ex: Appeler pour planifier constat Mardi"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Responsable commercial</label>
                    <input
                      type="text"
                      value={form.assigneeName || ''}
                      onChange={(e) => setForm({ ...form, assigneeName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Notes internes (non visibles client)</label>
                    <textarea
                      rows={2}
                      value={form.internalNotes || ''}
                      onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 cursor-pointer">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Joindre une image / fichier
                    <input type="file" accept="image/*,.pdf" onChange={handleUploadAttachment} className="hidden" />
                  </label>
                  {(form.attachments || []).length > 0 && (
                    <span className="text-xs text-emerald-300">{form.attachments?.length} pièce(s) jointe(s)</span>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingId ? 'Enregistrer les modifications' : 'Créer la commande'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmState?.open)}
        title={confirmState?.title || ''}
        itemName={confirmState?.itemName}
        message={confirmState?.message || ''}
        consequences={confirmState?.consequences}
        severity={confirmState?.severity || 'danger'}
        confirmLabel={confirmState?.confirmLabel || 'Confirmer'}
        requireConfirmText={confirmState?.requireText}
        onConfirm={async () => {
          if (confirmState) await confirmState.action();
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
