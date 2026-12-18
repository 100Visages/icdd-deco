import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  FileText,
  KeyRound,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ClientQuote, DirectOrder } from '../../types';
import { MusalaOrder } from '../../types/musala';
import {
  buildOrderAppointmentGmailUrl,
  buildOrderAppointmentWhatsAppUrl,
  buildQuoteAppointmentGmailUrl,
  buildQuoteAppointmentWhatsAppUrl,
  normalizePhoneForWhatsApp,
} from '../../utils/contactLinks';
import { generateOrderCode, ORDER_STATUS_LABELS } from '../../utils/musalaHelpers';
import { formatFirestoreDate } from '../../utils/csvExport';
import {
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SearchFilterBar,
  SectionCard,
  StatusBadge,
  StepFormWizard,
} from '../shared/ui';

interface PMOrdersAndAccessTabProps {
  directOrders: DirectOrder[];
  directOrdersLoading?: boolean;
  quotes: ClientQuote[];
  quotesLoading?: boolean;
  orders: MusalaOrder[];
  currencies: { code: string; symbol: string }[];
  actorUid: string;
  actorName: string;
  onTransferDirectOrder: (order: DirectOrder) => Promise<{ musalaId: string; orderCode: string }>;
  onTransferQuote: (quote: ClientQuote) => Promise<{ musalaId: string; orderCode: string }>;
  onSaveMusalaOrder: (order: MusalaOrder, isNew?: boolean) => Promise<void>;
  onDeleteMusalaOrder?: (order: MusalaOrder) => void;
  onOpenConvertOrder: (order: MusalaOrder) => void;
  onIssueClientToken: (order: MusalaOrder, validityDays: number) => Promise<{ token: string; url: string }>;
  onRevokeClientToken: (order: MusalaOrder) => Promise<void>;
  onNotify: (msg: string) => void;
}

type OrdersSubView = 'site_orders' | 'quotes' | 'dossiers';

export const PMOrdersAndAccessTab: React.FC<PMOrdersAndAccessTabProps> = ({
  directOrders,
  directOrdersLoading = false,
  quotes,
  quotesLoading = false,
  orders,
  currencies,
  actorUid,
  actorName,
  onTransferDirectOrder,
  onTransferQuote,
  onSaveMusalaOrder,
  onDeleteMusalaOrder,
  onOpenConvertOrder,
  onIssueClientToken,
  onRevokeClientToken,
  onNotify,
}) => {
  const [subView, setSubView] = useState<OrdersSubView>('site_orders');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Issued secret cache in memory so PM can immediately copy / send after generation
  const [issuedSecrets, setIssuedSecrets] = useState<
    Record<string, { token: string; url: string; expiresDays: number }>
  >({});
  const [validityDays, setValidityDays] = useState(60);

  // Quick New Manual Order wizard
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [newOrderStep, setNewOrderStep] = useState(0);
  const [savingOrder, setSavingOrder] = useState(false);
  const [oClientName, setOClientName] = useState('');
  const [oClientPhone, setOClientPhone] = useState('');
  const [oClientEmail, setOClientEmail] = useState('');
  const [oLocation, setOLocation] = useState('Kinshasa');
  const [oServiceType, setOServiceType] = useState('Décoration intérieure');
  const [oEstimatedAmount, setOEstimatedAmount] = useState('');
  const [oCurrency, setOCurrency] = useState(currencies[0]?.code || 'USD');
  const [oDesc, setODesc] = useState('');

  const pendingSiteOrdersCount = useMemo(
    () => directOrders.filter((d) => !d.musalaOrderId && d.status !== 'archived' && d.status !== 'cancelled').length,
    [directOrders]
  );
  const pendingQuotesCount = useMemo(
    () => quotes.filter((q) => !q.musalaOrderId && q.status !== 'archived').length,
    [quotes]
  );

  const filteredSiteOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return directOrders.filter((d) => {
      if (!q) return true;
      return (
        (d.orderCode || d.id).toLowerCase().includes(q) ||
        d.clientName.toLowerCase().includes(q) ||
        d.clientPhone.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        (d.commune || '').toLowerCase().includes(q)
      );
    });
  }, [directOrders, search]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((item) => {
      if (!q) return true;
      return (
        (item.quoteCode || item.id).toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        (item.clientPhone || '').toLowerCase().includes(q) ||
        (item.clientEmail || '').toLowerCase().includes(q) ||
        (item.selectedOffer || '').toLowerCase().includes(q)
      );
    });
  }, [quotes, search]);

  const filteredDossiers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((ord) => {
      if (!q) return true;
      return (
        ord.orderCode.toLowerCase().includes(q) ||
        ord.clientName.toLowerCase().includes(q) ||
        ord.clientPhone.toLowerCase().includes(q) ||
        ord.siteLocation.toLowerCase().includes(q) ||
        ord.serviceType.toLowerCase().includes(q)
      );
    });
  }, [orders, search]);

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copié dans le presse-papiers.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      onNotify('Impossible de copier automatiquement.');
    }
  };

  const handleTransferSiteOrder = async (ord: DirectOrder) => {
    setErrorMsg(null);
    setBusyId(`do_${ord.id}`);
    try {
      const res = await onTransferDirectOrder(ord);
      onNotify(`Commande site transférée en dossier ${res.orderCode}.`);
      setSubView('dossiers');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors du transfert de la commande.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferSiteQuote = async (quote: ClientQuote) => {
    setErrorMsg(null);
    setBusyId(`qt_${quote.id}`);
    try {
      const res = await onTransferQuote(quote);
      onNotify(`Devis transféré en dossier ${res.orderCode}.`);
      setSubView('dossiers');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors du transfert du devis.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateToken = async (ord: MusalaOrder) => {
    setErrorMsg(null);
    setBusyId(`tok_${ord.id}`);
    try {
      const res = await onIssueClientToken(ord, validityDays);
      setIssuedSecrets((prev) => ({
        ...prev,
        [ord.id]: { ...res, expiresDays: validityDays },
      }));
      onNotify(`Lien & code client générés pour ${ord.orderCode}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la génération du code client.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeToken = async (ord: MusalaOrder) => {
    setErrorMsg(null);
    setBusyId(`rev_${ord.id}`);
    try {
      await onRevokeClientToken(ord);
      setIssuedSecrets((prev) => {
        const copy = { ...prev };
        delete copy[ord.id];
        return copy;
      });
      onNotify(`Code client révoqué pour ${ord.orderCode}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la révocation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateManualOrder = async () => {
    if (!oClientName.trim() || !oClientPhone.trim()) return;
    setSavingOrder(true);
    setErrorMsg(null);
    try {
      const nowIso = new Date().toISOString();
      const id = `ord_pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const orderCode = generateOrderCode(orders.length);
      const parsedAmount = Number(oEstimatedAmount);
      await onSaveMusalaOrder(
        {
          id,
          orderCode,
          clientName: oClientName.trim(),
          clientPhone: oClientPhone.trim(),
          clientEmail: oClientEmail.trim(),
          siteLocation: oLocation.trim() || 'Kinshasa',
          preferredContact: 'whatsapp',
          serviceType: oServiceType.trim() || 'Décoration intérieure',
          category: 'Décoration',
          description: oDesc.trim() || `Commande créée par le Project Manager (${oServiceType})`,
          receivedDate: nowIso.slice(0, 10),
          ownerUid: actorUid,
          ownerName: actorName,
          estimatedAmount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0,
          currency: oCurrency || 'USD',
          status: 'new_request',
          constatAppointments: [],
          activeAccessTokenHash: null,
          exchangeHistory: [
            {
              date: nowIso.slice(0, 10),
              author: actorName,
              note: 'Dossier créé directement depuis l’espace Project Manager.',
            },
          ],
        },
        true
      );
      setOClientName('');
      setOClientPhone('');
      setOClientEmail('');
      setOEstimatedAmount('');
      setODesc('');
      setNewOrderStep(0);
      setIsNewOrderOpen(false);
      setSubView('dossiers');
      onNotify(`Dossier ${orderCode} créé.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la création de la commande.');
    } finally {
      setSavingOrder(false);
    }
  };

  const buildClientShareWhatsApp = (ord: MusalaOrder, secret: { token: string; url: string }) => {
    const digits = normalizePhoneForWhatsApp(ord.clientPhone);
    if (!digits) return null;
    const text = [
      `Bonjour ${ord.clientName},`,
      ``,
      `Voici votre accès personnel de suivi de chantier ICDD :`,
      `• Dossier : ${ord.orderCode}`,
      `• Code secret : ${secret.token}`,
      `• Lien direct : ${secret.url}`,
      ``,
      `Conservez ce code confidentiel pour suivre l'avancement de votre projet.`,
      `L'équipe ICDD`,
    ].join('\n');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  const buildDirectOrderWhatsApp = (ord: DirectOrder) => {
    const digits = normalizePhoneForWhatsApp(ord.clientPhone);
    if (!digits) return null;
    const text = [
      `Bonjour ${ord.clientName},`,
      ``,
      `Nous avons bien reçu votre commande sur le site ICDD :`,
      `• Réalisation : ${ord.title}`,
      ord.estimatedPrice ? `• Prix indicatif : ${ord.estimatedPrice} ${ord.currency || 'USD'}` : null,
      ord.commune ? `• Commune : ${ord.commune}` : null,
      ``,
      `Nous souhaitons convenir d'un rendez-vous pour confirmer les détails de votre projet. Quel créneau vous convient le mieux ?`,
      ``,
      `Project Manager ICDD`,
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-4 text-xs">
      <SectionCard
        kicker="Réception site & Portail client"
        title="Commandes, Devis & Codes Clients"
        subtitle="Recevez les demandes du site, convertissez-les en projets avec mentor et générez les liens/codes clients."
        accent="indigo"
        action={
          <button
            type="button"
            onClick={() => {
              setNewOrderStep(0);
              setIsNewOrderOpen(true);
            }}
            className="min-h-[42px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle commande</span>
          </button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'site_orders' as const,
                  label: `Commandes du site (${pendingSiteOrdersCount > 0 ? `${pendingSiteOrdersCount} nouv. / ` : ''}${directOrders.length})`,
                  icon: ShoppingBag,
                },
                {
                  id: 'quotes' as const,
                  label: `Devis du site (${pendingQuotesCount > 0 ? `${pendingQuotesCount} nouv. / ` : ''}${quotes.length})`,
                  icon: FileText,
                },
                {
                  id: 'dossiers' as const,
                  label: `Dossiers & Codes clients (${orders.length})`,
                  icon: KeyRound,
                },
              ]
            ).map((item) => {
              const Icon = item.icon;
              const active = subView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubView(item.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#005EA6] text-white border-[#00D7FF]/45'
                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {subView === 'dossiers' && (
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300">
              <span>Validité code :</span>
              <input
                type="number"
                min={1}
                max={365}
                value={validityDays}
                onChange={(e) => setValidityDays(Math.max(1, Math.min(365, Number(e.target.value) || 60)))}
                className="w-16 min-h-[34px] px-2 rounded-lg bg-slate-950 border border-white/15 text-white font-mono text-center tabular-nums"
              />
              <span>jours</span>
            </label>
          )}
        </div>
      </SectionCard>

      {errorMsg && <AlertBanner tone="danger">{errorMsg}</AlertBanner>}

      <SearchFilterBar
        value={search}
        onChange={setSearch}
        placeholder="Rechercher par client, téléphone, code, commune ou prestation..."
        ariaLabel="Rechercher commandes et devis"
      />

      {/* SUBVIEW 1: WEBSITE DIRECT ORDERS */}
      {subView === 'site_orders' && (
        directOrdersLoading ? (
          <div className="p-8 rounded-2xl bg-slate-950/75 border border-white/10 text-center text-slate-400">
            Chargement des commandes du site…
          </div>
        ) : filteredSiteOrders.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-5 h-5" />}
            title="Aucune commande reçue du site"
            description="Les commandes effectuées depuis le catalogue et les réalisations apparaîtront ici en temps réel."
          />
        ) : (
          <div className="divide-y divide-white/10 rounded-[24px] bg-slate-950/78 border border-white/12 overflow-hidden">
            {filteredSiteOrders.map((ord) => {
              const waUrl = buildDirectOrderWhatsApp(ord);
              const linkedDossier = ord.musalaOrderId
                ? orders.find((o) => o.id === ord.musalaOrderId)
                : null;
              return (
                <div key={ord.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {ord.imageUrl ? (
                      <img
                        src={ord.imageUrl}
                        alt={ord.title}
                        className="w-16 h-16 rounded-xl object-cover border border-white/10 shrink-0 bg-slate-900"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[#00D7FF] font-bold">
                          {ord.orderCode || ord.id.slice(0, 12)}
                        </span>
                        <span className="font-display font-bold text-white text-sm truncate">
                          {ord.title}
                        </span>
                        {ord.musalaOrderId ? (
                          <StatusBadge tone="success">
                            Dossier {ord.musalaOrderCode || 'créé'}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="warning">À prendre en charge</StatusBadge>
                        )}
                      </div>
                      <div className="text-slate-300">
                        <strong className="text-white">{ord.clientName}</strong> ·{' '}
                        <span className="font-mono tabular-nums">{ord.clientPhone}</span>
                        {ord.commune ? ` · ${ord.commune}` : ''}
                        {ord.estimatedPrice ? (
                          <span className="font-mono font-bold text-emerald-300 tabular-nums">
                            {' '}· {ord.estimatedPrice} {ord.currency || 'USD'}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Reçue le {formatFirestoreDate(ord.createdAt)}
                        {ord.notes ? ` · « ${ord.notes} »` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/35 text-emerald-200 font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {!ord.musalaOrderId ? (
                      <button
                        type="button"
                        disabled={busyId === `do_${ord.id}`}
                        onClick={() => handleTransferSiteOrder(ord)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>{busyId === `do_${ord.id}` ? 'Transfert…' : 'Ouvrir dossier Musala'}</span>
                      </button>
                    ) : linkedDossier && !linkedDossier.convertedProjectId ? (
                      <button
                        type="button"
                        onClick={() => onOpenConvertOrder(linkedDossier)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Transformer en projet</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* SUBVIEW 2: WEBSITE QUOTES */}
      {subView === 'quotes' && (
        quotesLoading ? (
          <div className="p-8 rounded-2xl bg-slate-950/75 border border-white/10 text-center text-slate-400">
            Chargement des devis du site…
          </div>
        ) : filteredQuotes.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="Aucun devis reçu du site"
            description="Les demandes de devis envoyées par les visiteurs s’afficheront ici."
          />
        ) : (
          <div className="divide-y divide-white/10 rounded-[24px] bg-slate-950/78 border border-white/12 overflow-hidden">
            {filteredQuotes.map((qt) => {
              const waUrl = buildQuoteAppointmentWhatsAppUrl(qt);
              const gmailUrl = buildQuoteAppointmentGmailUrl(qt);
              const linkedDossier = qt.musalaOrderId
                ? orders.find((o) => o.id === qt.musalaOrderId)
                : null;
              return (
                <div key={qt.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[#00D7FF] font-bold">
                        {qt.quoteCode || qt.id.slice(0, 12)}
                      </span>
                      <span className="font-display font-bold text-white text-sm">
                        {qt.clientName}
                      </span>
                      <StatusBadge tone={qt.musalaOrderId ? 'success' : 'warning'}>
                        {qt.musalaOrderId ? `Dossier ${qt.musalaOrderCode || 'lié'}` : 'Nouveau devis'}
                      </StatusBadge>
                    </div>
                    <div className="text-slate-300 flex flex-wrap gap-x-2">
                      <span>{qt.selectedOffer}</span>
                      {qt.wallArea ? <span>· {qt.wallArea} m²</span> : null}
                      {qt.roomType ? <span>· {qt.roomType}</span> : null}
                      {(qt.totalAmount || qt.estimatedBudgetMax) ? (
                        <span className="font-mono font-bold text-emerald-300 tabular-nums">
                          · {qt.totalAmount ?? `${qt.estimatedBudgetMin ?? '?'}–${qt.estimatedBudgetMax ?? '?'}`} {qt.currency || 'USD'}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {qt.clientPhone ? `Tél : ${qt.clientPhone}` : ''}
                      {qt.clientPhone && qt.clientEmail ? ' · ' : ''}
                      {qt.clientEmail ? `Email : ${qt.clientEmail}` : ''}
                      {qt.siteLocation ? ` · ${qt.siteLocation}` : ''}
                      {qt.preferredDate ? ` · Souhaité : ${qt.preferredDate}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/35 text-emerald-200 font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {gmailUrl && (
                      <a
                        href={gmailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/35 text-sky-200 font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Gmail</span>
                      </a>
                    )}
                    {!qt.musalaOrderId ? (
                      <button
                        type="button"
                        disabled={busyId === `qt_${qt.id}`}
                        onClick={() => handleTransferSiteQuote(qt)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>{busyId === `qt_${qt.id}` ? 'Transfert…' : 'Ouvrir dossier'}</span>
                      </button>
                    ) : linkedDossier && !linkedDossier.convertedProjectId ? (
                      <button
                        type="button"
                        onClick={() => onOpenConvertOrder(linkedDossier)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Transformer en projet</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* SUBVIEW 3: MUSALA DOSSIERS + CLIENT PORTAL LINKS & CODES */}
      {subView === 'dossiers' && (
        filteredDossiers.length === 0 ? (
          <EmptyState
            icon={<KeyRound className="w-5 h-5" />}
            title="Aucun dossier Musala"
            description="Transférez une commande ou un devis du site, ou créez un nouveau dossier manuellement."
          />
        ) : (
          <div className="space-y-3">
            {filteredDossiers.map((ord) => {
              const secret = issuedSecrets[ord.id];
              const waOrderUrl = buildOrderAppointmentWhatsAppUrl(ord);
              const gmailOrderUrl = buildOrderAppointmentGmailUrl(ord);
              const shareWaUrl = secret ? buildClientShareWhatsApp(ord, secret) : null;
              const isConverted = ord.status === 'project_created' || Boolean(ord.convertedProjectId);

              return (
                <div
                  key={ord.id}
                  className="p-4 sm:p-5 rounded-[22px] bg-slate-950/80 border border-white/12 space-y-3.5"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[#00D7FF] font-bold">{ord.orderCode}</span>
                        <span className="font-display font-bold text-white text-sm">{ord.clientName}</span>
                        <StatusBadge tone={isConverted ? 'success' : 'info'}>
                          {ORDER_STATUS_LABELS[ord.status] || ord.status}
                        </StatusBadge>
                        <StatusBadge tone={ord.activeAccessTokenHash ? 'success' : 'neutral'}>
                          {ord.activeAccessTokenHash ? 'Code client actif' : 'Sans code client'}
                        </StatusBadge>
                      </div>
                      <div className="text-slate-300">
                        {ord.serviceType} · {ord.siteLocation} ·{' '}
                        <span className="font-mono tabular-nums">{ord.clientPhone}</span>
                        {ord.acceptedAmount || ord.estimatedAmount ? (
                          <span className="font-mono font-bold text-emerald-300 tabular-nums">
                            {' '}· {ord.acceptedAmount || ord.estimatedAmount} {ord.currency || 'USD'}
                          </span>
                        ) : null}
                      </div>
                      {ord.convertedProjectCode && (
                        <div className="text-[11px] text-emerald-300 font-mono">
                          Projet associé : {ord.convertedProjectCode}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isConverted && (
                        <button
                          type="button"
                          onClick={() => onOpenConvertOrder(ord)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Transformer en projet</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === `tok_${ord.id}`}
                        onClick={() => handleGenerateToken(ord)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {ord.activeAccessTokenHash ? (
                          <RefreshCw className="w-3.5 h-3.5" />
                        ) : (
                          <KeyRound className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {busyId === `tok_${ord.id}`
                            ? 'Génération…'
                            : ord.activeAccessTokenHash
                              ? 'Renouveler code'
                              : 'Générer lien & code'}
                        </span>
                      </button>
                      {ord.activeAccessTokenHash && (
                        <button
                          type="button"
                          disabled={busyId === `rev_${ord.id}`}
                          onClick={() => handleRevokeToken(ord)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-400/30 text-rose-200 font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          Révoquer
                        </button>
                      )}
                      {waOrderUrl && (
                        <a
                          href={waOrderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/30 border border-emerald-400/25 text-emerald-200 inline-flex items-center justify-center"
                          title="Contacter via WhatsApp"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                      )}
                      {gmailOrderUrl && (
                        <a
                          href={gmailOrderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-sky-600/15 hover:bg-sky-600/30 border border-sky-400/25 text-sky-200 inline-flex items-center justify-center"
                          title="Contacter via Gmail"
                        >
                          <Mail className="w-4 h-4" />
                        </a>
                      )}
                      {!isConverted && onDeleteMusalaOrder && (
                        <button
                          type="button"
                          onClick={() => onDeleteMusalaOrder(ord)}
                          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-white/[0.04] hover:bg-rose-600/25 border border-white/10 text-slate-300 hover:text-rose-200 inline-flex items-center justify-center cursor-pointer"
                          title="Supprimer ce dossier"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Newly generated link & code block */}
                  {secret && (
                    <div className="p-3.5 rounded-2xl bg-emerald-950/35 border border-emerald-400/35 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-200">
                        <span className="font-bold">
                          Accès client prêt à partager (valide {secret.expiresDays} jours — affiché une seule fois)
                        </span>
                        {shareWaUrl && (
                          <a
                            href={shareWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Envoyer via WhatsApp
                          </a>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-white/10 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] text-slate-400 uppercase font-mono">Code secret</div>
                            <div className="font-mono font-bold text-emerald-300 truncate">{secret.token}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`code_${ord.id}`, secret.token, 'Code secret')}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedKey === `code_${ord.id}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            Copier
                          </button>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-white/10 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] text-slate-400 uppercase font-mono">Lien client</div>
                            <div className="font-mono text-sky-200 truncate">{secret.url}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`url_${ord.id}`, secret.url, 'Lien client')}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedKey === `url_${ord.id}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            Copier
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* QUICK NEW MANUAL ORDER MODAL */}
      {isNewOrderOpen && (
        <ModalShell
          kicker="Nouvelle commande · PM"
          title="Enregistrer un dossier client"
          subtitle="Créez rapidement une commande reçue par téléphone ou au bureau."
          onClose={() => setIsNewOrderOpen(false)}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'client', label: 'Client' },
              { id: 'need', label: 'Prestation & Budget' },
            ]}
            currentStep={newOrderStep}
            onStepChange={setNewOrderStep}
            canProceed={
              newOrderStep === 0
                ? Boolean(oClientName.trim() && oClientPhone.trim())
                : Boolean(oServiceType.trim())
            }
            validationMessage={
              newOrderStep === 0 && (!oClientName.trim() || !oClientPhone.trim())
                ? 'Le nom et le téléphone du client sont obligatoires.'
                : null
            }
            submitting={savingOrder}
            submitLabel="Créer le dossier"
            onSubmit={handleCreateManualOrder}
            onCancel={() => setIsNewOrderOpen(false)}
          >
            {newOrderStep === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Nom du client *</label>
                  <input
                    value={oClientName}
                    onChange={(e) => setOClientName(e.target.value)}
                    placeholder="Ex. Marie Kabamba"
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Téléphone / WhatsApp *</label>
                  <input
                    value={oClientPhone}
                    onChange={(e) => setOClientPhone(e.target.value)}
                    placeholder="+243 ..."
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Email (optionnel)</label>
                  <input
                    type="email"
                    value={oClientEmail}
                    onChange={(e) => setOClientEmail(e.target.value)}
                    placeholder="client@email.com"
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Commune / Lieu</label>
                  <input
                    value={oLocation}
                    onChange={(e) => setOLocation(e.target.value)}
                    placeholder="Gombe, Ngaliema..."
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}
            {newOrderStep === 1 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Prestation souhaitée *</label>
                  <input
                    value={oServiceType}
                    onChange={(e) => setOServiceType(e.target.value)}
                    placeholder="Décoration intérieure, cuisine..."
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Montant estimé</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={oEstimatedAmount}
                      onChange={(e) => setOEstimatedAmount(e.target.value)}
                      placeholder="0"
                      className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Devise</label>
                    <select
                      value={oCurrency}
                      onChange={(e) => setOCurrency(e.target.value)}
                      className={ICDD_SELECT_CLASS}
                    >
                      {currencies.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} ({c.symbol})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Description du besoin</label>
                  <textarea
                    rows={3}
                    value={oDesc}
                    onChange={(e) => setODesc(e.target.value)}
                    placeholder="Surface, style souhaité, détails importants..."
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}
    </div>
  );
};
