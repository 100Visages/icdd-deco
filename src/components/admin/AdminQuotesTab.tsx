import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightCircle,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Loader2,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ClientQuote, QuoteLineItem, QuoteStatus } from '../../types';
import { ConfirmModal } from '../shared/ConfirmModal';
import { EmptyState, PaginationBar } from '../shared/ui';
import { exportRowsToCsv, formatFirestoreDate } from '../../utils/csvExport';

interface AdminQuotesTabProps {
  quotes: ClientQuote[];
  loading: boolean;
  onCreateQuote: (q: Omit<ClientQuote, 'id' | 'createdAt'>) => Promise<string>;
  onUpdateQuote: (id: string, updates: Partial<ClientQuote>) => Promise<void>;
  onUpdateStatus: (id: string, status: QuoteStatus) => Promise<void>;
  onDuplicateQuote: (q: ClientQuote) => Promise<string>;
  onDeleteQuote: (id: string) => Promise<void>;
  onTransferToMusala: (q: ClientQuote) => Promise<{ musalaId: string; orderCode: string }>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const QUOTE_STATUS_LABELS: Record<QuoteStatus, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  pending: { label: 'Nouveau / En attente', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  in_review: { label: 'En étude', color: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  sent: { label: 'Envoyé', color: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  awaiting_client: { label: 'Attente client', color: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  contacted: { label: 'Contacté', color: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  accepted: { label: 'Accepté', color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  refused: { label: 'Refusé', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  expired: { label: 'Expiré', color: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
  cancelled: { label: 'Annulé', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  archived: { label: 'Archivé', color: 'bg-slate-600/20 text-slate-400 border-slate-500/30' },
};

function newLineItem(): QuoteLineItem {
  return {
    id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    label: '',
    quantity: 1,
    unit: 'forfait',
    unitPrice: 0,
    total: 0,
  };
}

export const AdminQuotesTab: React.FC<AdminQuotesTabProps> = ({
  quotes,
  loading,
  onCreateQuote,
  onUpdateQuote,
  onUpdateStatus,
  onDuplicateQuote,
  onDeleteQuote,
  onTransferToMusala,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | QuoteStatus>('active');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewQuote, setPreviewQuote] = useState<ClientQuote | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [siteLocation, setSiteLocation] = useState('Kinshasa');
  const [selectedOffer, setSelectedOffer] = useState('Décoration classique');
  const [roomType, setRoomType] = useState('Salon');
  const [wallArea, setWallArea] = useState(25);
  const [validUntil, setValidUntil] = useState('');
  const [status, setStatus] = useState<QuoteStatus>('draft');
  const [clientMessage, setClientMessage] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [lineItems, setLineItems] = useState<QuoteLineItem[]>([newLineItem()]);
  const [discount, setDiscount] = useState(0);
  const [extraFees, setExtraFees] = useState(0);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    itemName?: string;
    message: string;
    severity: 'danger' | 'warning' | 'info';
    confirmLabel: string;
    action: () => Promise<void>;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((item) => {
      if (statusFilter === 'active' && (item.archived || item.status === 'archived')) return false;
      if (!['active', 'all'].includes(statusFilter) && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (item.quoteCode || '').toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        (item.clientPhone || '').toLowerCase().includes(q) ||
        (item.selectedOffer || '').toLowerCase().includes(q)
      );
    });
  }, [quotes, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedQuotes = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const subtotal = useMemo(
    () => lineItems.reduce((sum, li) => sum + (Number(li.quantity) || 0) * (Number(li.unitPrice) || 0), 0),
    [lineItems]
  );
  const totalAmount = Math.max(0, subtotal - (Number(discount) || 0) + (Number(extraFees) || 0));

  const openCreate = () => {
    setEditingId(null);
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setSiteLocation('Kinshasa');
    setSelectedOffer('Décoration classique');
    setRoomType('Salon');
    setWallArea(25);
    setValidUntil(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setStatus('draft');
    setClientMessage('');
    setInternalNotes('');
    setLineItems([{ ...newLineItem(), label: 'Fourniture & pose décoration', unit: 'm²', quantity: 25, unitPrice: 20, total: 500 }]);
    setDiscount(0);
    setExtraFees(0);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (q: ClientQuote) => {
    setEditingId(q.id);
    setClientName(q.clientName || '');
    setClientPhone(q.clientPhone || '');
    setClientEmail(q.clientEmail || '');
    setSiteLocation(q.siteLocation || 'Kinshasa');
    setSelectedOffer(q.selectedOffer || 'Décoration classique');
    setRoomType(q.roomType || 'Salon');
    setWallArea(Number(q.wallArea) || 1);
    setValidUntil(q.validUntil || '');
    setStatus(q.status || 'pending');
    setClientMessage(q.clientMessage || '');
    setInternalNotes(q.internalNotes || '');
    setLineItems(
      q.lineItems && q.lineItems.length > 0
        ? q.lineItems
        : [
            {
              ...newLineItem(),
              label: q.selectedOffer || 'Prestation ICDD',
              quantity: 1,
              unit: 'forfait',
              unitPrice: Number(q.totalAmount ?? q.estimatedBudgetMax ?? 0),
              total: Number(q.totalAmount ?? q.estimatedBudgetMax ?? 0),
            },
          ]
    );
    setDiscount(Number(q.discount) || 0);
    setExtraFees(Number(q.extraFees) || 0);
    setFormError(null);
    setShowForm(true);
  };

  const updateLine = (idx: number, patch: Partial<QuoteLineItem>) => {
    setLineItems((prev) =>
      prev.map((li, i) => {
        if (i !== idx) return li;
        const next = { ...li, ...patch };
        next.total = (Number(next.quantity) || 0) * (Number(next.unitPrice) || 0);
        return next;
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clientName.trim().length < 2) {
      setFormError('Le nom du client est obligatoire.');
      return;
    }
    if (clientPhone.trim().length < 5) {
      setFormError('Le téléphone du client est obligatoire.');
      return;
    }
    const cleanLines = lineItems
      .filter((li) => li.label.trim().length > 0)
      .map((li) => ({
        ...li,
        label: li.label.trim(),
        quantity: Math.max(0, Number(li.quantity) || 0),
        unitPrice: Math.max(0, Number(li.unitPrice) || 0),
        total: Math.max(0, (Number(li.quantity) || 0) * (Number(li.unitPrice) || 0)),
      }));

    setSaving(true);
    setFormError(null);
    try {
      const payload: Omit<ClientQuote, 'id' | 'createdAt'> = {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        clientEmail: clientEmail.trim(),
        siteLocation: siteLocation.trim(),
        selectedOffer: selectedOffer.trim(),
        roomType: roomType.trim(),
        wallArea: Math.max(1, Number(wallArea) || 1),
        ...(validUntil.trim() ? { validUntil: validUntil.trim() } : {}),
        status,
        archived: status === 'archived',
        clientMessage: clientMessage.trim(),
        internalNotes: internalNotes.trim(),
        lineItems: cleanLines,
        subtotal,
        discount: Math.max(0, Number(discount) || 0),
        extraFees: Math.max(0, Number(extraFees) || 0),
        totalAmount,
        estimatedBudgetMin: totalAmount,
        estimatedBudgetMax: totalAmount,
        currency: 'USD',
      };
      if (editingId) {
        await onUpdateQuote(editingId, payload);
        onNotify('Devis mis à jour.', 'success');
      } else {
        await onCreateQuote(payload);
        onNotify('Nouveau devis créé.', 'success');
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
      `icdd_devis_${new Date().toISOString().slice(0, 10)}`,
      ['Code', 'Date', 'Client', 'Téléphone', 'Offre', 'Espace', 'Surface (m²)', 'Total ($)', 'Statut', 'Musala'],
      filtered.map((q) => [
        q.quoteCode || q.id,
        formatFirestoreDate(q.createdAt),
        q.clientName,
        q.clientPhone || '',
        q.selectedOffer,
        q.roomType,
        q.wallArea,
        q.totalAmount ?? q.estimatedBudgetMax ?? 0,
        QUOTE_STATUS_LABELS[q.status]?.label || q.status,
        q.musalaOrderCode || '',
      ])
    );
    onNotify('Export CSV des devis généré.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher client, code devis, offre..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200"
          >
            <option value="active">Actifs (hors archivés)</option>
            <option value="all">Tous ({quotes.length})</option>
            {Object.entries(QUOTE_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Créer un devis
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Chargement des devis...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun devis trouvé"
          description="Modifiez votre recherche ou créez un nouveau devis client."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3">
          {pagedQuotes.map((q) => {
            const st = QUOTE_STATUS_LABELS[q.status] || QUOTE_STATUS_LABELS.pending;
            const amount = q.totalAmount ?? q.estimatedBudgetMax ?? 0;
            return (
              <div
                key={q.id}
                className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono text-sky-300">{q.quoteCode || q.id.slice(0, 14)}</span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${st.color}`}>
                      {st.label}
                    </span>
                    {q.musalaOrderCode && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Musala: {q.musalaOrderCode}
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-white">
                    {q.clientName} — <span className="text-slate-300 font-medium">{q.selectedOffer}</span>
                  </h4>
                  <p className="text-xs text-slate-400">
                    {q.roomType} · {q.wallArea} m² · {q.clientPhone}
                    {q.lineItems?.length ? ` · ${q.lineItems.length} ligne(s)` : ''} · {formatFirestoreDate(q.createdAt)}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-2.5 shrink-0">
                  <p className="text-base font-extrabold text-white">
                    {q.totalAmount !== undefined
                      ? `${amount.toLocaleString('fr-FR')} $`
                      : `${(q.estimatedBudgetMin ?? 0).toLocaleString('fr-FR')} - ${amount.toLocaleString('fr-FR')} $`}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={q.status}
                      onChange={(e) => {
                        onUpdateStatus(q.id, e.target.value as QuoteStatus)
                          .then(() => onNotify('Statut du devis mis à jour.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'));
                      }}
                      className="px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-[11px] text-slate-200"
                    >
                      {Object.entries(QUOTE_STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setPreviewQuote(q)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                      title="Aperçu / Imprimer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDuplicateQuote(q)
                          .then(() => onNotify('Devis dupliqué en brouillon.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                      title="Dupliquer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {!q.musalaOrderId && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: 'Transférer ce devis vers Musala',
                            itemName: `${q.quoteCode || q.id} — ${q.clientName}`,
                            message: 'Crée une commande opérationnelle Musala liée à ce devis (anti-doublon actif).',
                            severity: 'info',
                            confirmLabel: 'Transférer',
                            action: async () => {
                              const res = await onTransferToMusala(q);
                              onNotify(`Devis transféré vers Musala (${res.orderCode}).`, 'success');
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        Musala
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(q)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                      title="Modifier"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {q.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: 'Archiver le devis',
                            itemName: `${q.quoteCode || q.id} — ${q.clientName}`,
                            message: 'Le devis restera consultable via le filtre Archivé.',
                            severity: 'warning',
                            confirmLabel: 'Archiver',
                            action: async () => {
                              await onUpdateStatus(q.id, 'archived');
                              onNotify('Devis archivé.', 'success');
                            },
                          })
                        }
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-slate-500/30 border border-white/10 text-slate-300"
                        title="Archiver"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Supprimer définitivement le devis',
                          itemName: `${q.quoteCode || q.id} — ${q.clientName}`,
                          message: 'Cette suppression est irréversible.',
                          severity: 'danger',
                          confirmLabel: 'Supprimer',
                          action: async () => {
                            await onDeleteQuote(q.id);
                            onNotify('Devis supprimé.', 'success');
                          },
                        })
                      }
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
                      title="Supprimer"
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
            label="devis"
          />
        </div>
      )}

      {/* Quote Builder Modal */}
      {showForm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 z-10 px-6 py-4 bg-slate-900/95 backdrop-blur border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingId ? 'Modifier le devis' : 'Créer un devis structuré'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {formError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200">{formError}</div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Client *</label>
                  <input type="text" required value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Téléphone *</label>
                  <input type="text" required value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Email</label>
                  <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Offre / Intitulé</label>
                  <input type="text" value={selectedOffer} onChange={(e) => setSelectedOffer(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Type d’espace</label>
                  <input type="text" value={roomType} onChange={(e) => setRoomType(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Localisation chantier</label>
                  <input type="text" value={siteLocation} onChange={(e) => setSiteLocation(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Surface (m²)</label>
                  <input type="number" min={1} value={wallArea} onChange={(e) => setWallArea(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Valable jusqu’au</label>
                  <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Statut</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as QuoteStatus)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    {Object.entries(QUOTE_STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Multi-line items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">Lignes de prestation</h4>
                  <button
                    type="button"
                    onClick={() => setLineItems((prev) => [...prev, newLineItem()])}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Ajouter une ligne
                  </button>
                </div>
                <div className="space-y-2">
                  {lineItems.map((li, idx) => (
                    <div key={li.id} className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2 rounded-xl border border-white/10">
                      <input
                        type="text"
                        placeholder="Désignation..."
                        value={li.label}
                        onChange={(e) => updateLine(idx, { label: e.target.value })}
                        className="col-span-12 sm:col-span-5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={li.quantity}
                        onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                        className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        placeholder="Qté"
                      />
                      <input
                        type="text"
                        value={li.unit}
                        onChange={(e) => updateLine(idx, { unit: e.target.value })}
                        className="col-span-3 sm:col-span-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        placeholder="Unité"
                      />
                      <input
                        type="number"
                        min={0}
                        value={li.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                        className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        placeholder="PU ($)"
                      />
                      <div className="col-span-2 sm:col-span-1 text-right text-xs font-bold text-white">
                        {((Number(li.quantity) || 0) * (Number(li.unitPrice) || 0)).toLocaleString('fr-FR')}$
                      </div>
                      <button
                        type="button"
                        onClick={() => setLineItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                        className="col-span-1 p-1 text-slate-400 hover:text-rose-400 flex justify-center"
                        title="Retirer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Remise ($)</label>
                    <input type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Frais annexes / transport ($)</label>
                    <input type="number" min={0} value={extraFees} onChange={(e) => setExtraFees(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  </div>
                  <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3 flex flex-col justify-center items-end">
                    <span className="text-[11px] text-sky-200">Sous-total : {subtotal.toLocaleString('fr-FR')} $</span>
                    <span className="text-lg font-extrabold text-white">Total : {totalAmount.toLocaleString('fr-FR')} $</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Message / Conditions client</label>
                  <textarea rows={2} value={clientMessage} onChange={(e) => setClientMessage(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Notes internes</label>
                  <textarea rows={2} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300">
                  Annuler
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50">
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Enregistrer le devis
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Preview Modal */}
      {previewQuote && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl bg-white text-slate-900 p-6 sm:p-8 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-xl font-extrabold text-[#005EA6]">ICDD.company</h3>
                <p className="text-xs text-slate-500">Décoration &amp; Aménagement d’Intérieur — Kinshasa</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold uppercase text-slate-500">Devis commercial</p>
                <p className="text-sm font-mono font-bold">{previewQuote.quoteCode || previewQuote.id}</p>
                <p className="text-xs text-slate-500">{formatFirestoreDate(previewQuote.createdAt)}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-bold text-slate-500 uppercase">Client</p>
                <p className="font-bold text-sm">{previewQuote.clientName}</p>
                <p>{previewQuote.clientPhone}</p>
                {previewQuote.clientEmail && <p>{previewQuote.clientEmail}</p>}
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-500 uppercase">Projet</p>
                <p className="font-semibold">{previewQuote.selectedOffer}</p>
                <p>{previewQuote.roomType} · {previewQuote.wallArea} m²</p>
                {previewQuote.validUntil && <p className="text-slate-500">Valable jusqu’au {previewQuote.validUntil}</p>}
              </div>
            </div>
            {previewQuote.lineItems && previewQuote.lineItems.length > 0 && (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="p-2">Désignation</th>
                    <th className="p-2 text-right">Qté</th>
                    <th className="p-2 text-right">PU</th>
                    <th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {previewQuote.lineItems.map((li) => (
                    <tr key={li.id} className="border-b border-slate-200">
                      <td className="p-2">{li.label}</td>
                      <td className="p-2 text-right">{li.quantity} {li.unit}</td>
                      <td className="p-2 text-right">{li.unitPrice.toLocaleString('fr-FR')} $</td>
                      <td className="p-2 text-right font-semibold">{li.total.toLocaleString('fr-FR')} $</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="text-right space-y-1 text-sm border-t border-slate-200 pt-3">
              {Number(previewQuote.discount) > 0 && <p className="text-xs text-slate-600">Remise : -{previewQuote.discount?.toLocaleString('fr-FR')} $</p>}
              {Number(previewQuote.extraFees) > 0 && <p className="text-xs text-slate-600">Frais annexes : +{previewQuote.extraFees?.toLocaleString('fr-FR')} $</p>}
              <p className="text-lg font-extrabold text-[#005EA6]">
                Total estimé : {(previewQuote.totalAmount ?? previewQuote.estimatedBudgetMax ?? 0).toLocaleString('fr-FR')} USD
              </p>
            </div>
            {previewQuote.clientMessage && (
              <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">{previewQuote.clientMessage}</p>
            )}
            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-[#005EA6] text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Imprimer / PDF
              </button>
              <button type="button" onClick={() => setPreviewQuote(null)} className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-semibold">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        itemName={confirmState?.itemName}
        message={confirmState?.message || ''}
        severity={confirmState?.severity || 'danger'}
        confirmLabel={confirmState?.confirmLabel || 'Confirmer'}
        onConfirm={async () => {
          if (confirmState) await confirmState.action();
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
