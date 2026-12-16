import React, { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  DollarSign,
  Edit3,
  Eye,
  FileText,
  Globe,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { ClientQuote, QuoteStatus } from '../../types';
import {
  EligibleReviewTarget,
  MusalaClientView,
  MusalaOrder,
  MusalaOrderStatus,
  PreferredContactChannel,
  PublishedClientMessage,
} from '../../types/musala';
import { useQuotes } from '../../utils/useAppData';
import {
  allocateNextOrderCode,
  useMusalaAssignments,
  useMusalaConstats,
  useMusalaOrders,
  useMusalaProjects,
  useMusalaWorkers,
} from '../../utils/useMusala';
import { useMusalaSettings } from '../../utils/useAdminGovernance';
import {
  checkOrderCommercialCompleteness,
  computeOrderPaymentSummary,
  evaluateOrderDeletionEligibility,
  isValidatedQuoteTermsLocked,
  validateCmOrderFinancialUpdate,
} from '../../utils/musalaCoreLogic';
import {
  CONSTAT_STATUS_LABELS,
  generateOrderCode,
  getConstatDayLabel,
  getNextConstatDates,
  ORDER_STATUS_LABELS,
  WORKER_AVAILABILITY_LABELS,
} from '../../utils/musalaHelpers';
import {
  buildOrderAppointmentGmailUrl,
  buildOrderAppointmentWhatsAppUrl,
  buildQuoteAppointmentGmailUrl,
  buildQuoteAppointmentMessage,
  buildQuoteAppointmentWhatsAppUrl,
  isValidContactEmail,
  normalizePhoneForWhatsApp,
} from '../../utils/whatsapp';
import { formatFirestoreDate } from '../../utils/csvExport';
import { ConfirmModal } from '../shared/ConfirmModal';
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
  StatCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';
import type { BadgeTone } from '../shared/ui';

interface CustomerManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

const QUOTE_STATUS_META: Record<QuoteStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Brouillon', tone: 'neutral' },
  pending: { label: 'Nouveau devis', tone: 'warning' },
  in_review: { label: 'En étude', tone: 'info' },
  sent: { label: 'Devis envoyé', tone: 'accent' },
  awaiting_client: { label: 'Attente client', tone: 'info' },
  contacted: { label: 'Client contacté', tone: 'info' },
  accepted: { label: 'Accepté', tone: 'success' },
  refused: { label: 'Refusé', tone: 'danger' },
  expired: { label: 'Expiré', tone: 'neutral' },
  cancelled: { label: 'Annulé', tone: 'danger' },
  archived: { label: 'Archivé', tone: 'neutral' },
};

export const CustomerManagerWorkspace: React.FC<CustomerManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, hasPermission, isAdmin, isPrimaryOwner, isDG } = useAuth();
  const canFinancials = hasPermission('orders.financials');
  const canPublish = hasPermission('client_portal.publish');
  const canManageAccess = hasPermission('client_portal.manage');
  const canOverrideLockedTerms = isPrimaryOwner || isDG;

  const {
    quotes,
    loading: quotesLoading,
    updateQuoteStatus,
    transferQuoteToMusala,
  } = useQuotes(true);

  const {
    orders,
    loading: ordersLoading,
    saveOrder,
    recordAppendOnlyOrderPayment,
    issueClientAccessToken,
    revokeClientAccessToken,
    publishToClientView,
    requestOrderDeletion,
    cancelOrderDeletionRequest,
    deleteAuthorizedOrder,
  } = useMusalaOrders(true);

  const { projects, saveProject } = useMusalaProjects(true);
  const { assignments } = useMusalaAssignments(true);
  const { constats, proposeConstat } = useMusalaConstats(true);
  const { workers } = useMusalaWorkers(true);
  const { settings } = useMusalaSettings(true);

  // Top-level simplified navigation: "quotes" (Devis site) | "orders" (Commandes & Suivi)
  const [workspaceTab, setWorkspaceTab] = useState<'quotes' | 'orders'>('quotes');
  const [showWorkerAvailability, setShowWorkerAvailability] = useState(false);

  // Quote master-detail & filter state
  const [quoteFilter, setQuoteFilter] = useState<'to_handle' | 'contacted' | 'converted' | 'all'>('to_handle');
  const [quoteSearch, setQuoteSearch] = useState('');
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>('');
  const [showQuoteMsgPreview, setShowQuoteMsgPreview] = useState(false);
  const [transferringQuoteId, setTransferringQuoteId] = useState<string | null>(null);

  // Order master-detail & filter state
  const [orderFilter, setOrderFilter] = useState<'active' | 'deletion' | 'projects' | 'all'>('active');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [orderDetailTab, setOrderDetailTab] = useState<'overview' | 'constat' | 'commercial' | 'portal'>('overview');

  // 3-step Create Order Modal Wizard
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState(0);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [siteLocation, setSiteLocation] = useState('');
  const [preferredContact, setPreferredContact] = useState<PreferredContactChannel>('whatsapp');
  const [serviceType, setServiceType] = useState('Décoration & Aménagement');
  const [category, setCategory] = useState('Salon');
  const [description, setDescription] = useState('');
  const [estimatedAmount, setEstimatedAmount] = useState('');

  // 2-step Constat D1 Proposal Modal Wizard
  const upcomingDates = getNextConstatDates(12);
  const [isConstatOpen, setIsConstatOpen] = useState(false);
  const [constatStep, setConstatStep] = useState(0);
  const [submittingConstat, setSubmittingConstat] = useState(false);
  const [constatDate, setConstatDate] = useState(upcomingDates[0]?.date || '');
  const [constatTime, setConstatTime] = useState('10:00');
  const [constatNotes, setConstatNotes] = useState('');

  // 2-step Commercial Terms Modal Wizard
  const [isCommercialOpen, setIsCommercialOpen] = useState(false);
  const [commercialStep, setCommercialStep] = useState(0);
  const [savingCommercial, setSavingCommercial] = useState(false);
  const [quoteRefDraft, setQuoteRefDraft] = useState('');
  const [estimatedDraft, setEstimatedDraft] = useState('');
  const [acceptedDraft, setAcceptedDraft] = useState('');
  const [depositDraft, setDepositDraft] = useState('');
  const [quoteAcceptedDraft, setQuoteAcceptedDraft] = useState(false);
  const [depositPaidDraft, setDepositPaidDraft] = useState(false);
  const [constatValidatedDraft, setConstatValidatedDraft] = useState(false);

  // 2-step Payment Recording Modal Wizard
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [paymentStep, setPaymentStep] = useState(0);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Mobile Money');
  const [payReference, setPayReference] = useState('');
  const [payNote, setPayNote] = useState('');

  // Deletion request / confirm delete modal state
  const [deletionModalOrder, setDeletionModalOrder] = useState<MusalaOrder | null>(null);
  const [deletionReasonDraft, setDeletionReasonDraft] = useState('');
  const [submittingDeletionReq, setSubmittingDeletionReq] = useState(false);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<MusalaOrder | null>(null);

  // Secret token issuance banner
  const [validityDays, setValidityDays] = useState<number>(60);
  const [issuedTokenBanner, setIssuedTokenBanner] = useState<{
    orderCode: string;
    token: string;
    url: string;
  } | null>(null);

  // 3-step Client Portal Publish Wizard
  const [pubStep, setPubStep] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubBody, setPubBody] = useState('');
  const [pubType, setPubType] = useState<PublishedClientMessage['type']>('update');
  const [pubPhotoUrl, setPubPhotoUrl] = useState('');
  const [pubPhotoTitle, setPubPhotoTitle] = useState('');
  const [pubShowFinancials, setPubShowFinancials] = useState(false);

  // Filtered Quotes
  const pendingQuotesCount = useMemo(
    () =>
      quotes.filter(
        (q) => !q.archived && !q.musalaOrderId && (q.status === 'pending' || q.status === 'in_review')
      ).length,
    [quotes]
  );

  const filteredQuotes = useMemo(() => {
    const qLower = quoteSearch.trim().toLowerCase();
    return quotes.filter((q) => {
      if (quoteFilter === 'to_handle' && (q.archived || q.musalaOrderId || !['pending', 'in_review', 'draft'].includes(q.status))) {
        return false;
      }
      if (quoteFilter === 'contacted' && !['contacted', 'sent', 'awaiting_client', 'accepted'].includes(q.status)) {
        return false;
      }
      if (quoteFilter === 'converted' && !q.musalaOrderId) {
        return false;
      }
      if (!qLower) return true;
      return (
        (q.clientName || '').toLowerCase().includes(qLower) ||
        (q.quoteCode || q.id).toLowerCase().includes(qLower) ||
        (q.clientPhone || '').toLowerCase().includes(qLower) ||
        (q.clientEmail || '').toLowerCase().includes(qLower) ||
        (q.selectedOffer || '').toLowerCase().includes(qLower) ||
        (q.siteLocation || '').toLowerCase().includes(qLower)
      );
    });
  }, [quotes, quoteFilter, quoteSearch]);

  const selectedQuote: ClientQuote | null =
    filteredQuotes.find((q) => q.id === selectedQuoteId) ||
    quotes.find((q) => q.id === selectedQuoteId) ||
    filteredQuotes[0] ||
    null;

  // Filtered Orders
  const deletionWaitingCount = useMemo(
    () => orders.filter((o) => o.deletionRequested || o.deletionAuthorizedByPm).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const qLower = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter === 'active' && (o.status === 'cancelled' || o.status === 'archived' || o.archived)) {
        return false;
      }
      if (orderFilter === 'deletion' && !o.deletionRequested && !o.deletionAuthorizedByPm) {
        return false;
      }
      if (orderFilter === 'projects' && !o.convertedProjectId && o.status !== 'project_created') {
        return false;
      }
      if (!qLower) return true;
      return (
        (o.orderCode || '').toLowerCase().includes(qLower) ||
        (o.clientName || '').toLowerCase().includes(qLower) ||
        (o.clientPhone || '').toLowerCase().includes(qLower) ||
        (o.siteLocation || '').toLowerCase().includes(qLower) ||
        (o.serviceType || '').toLowerCase().includes(qLower)
      );
    });
  }, [orders, orderFilter, orderSearch]);

  const selectedOrder =
    filteredOrders.find((o) => o.id === selectedOrderId) ||
    orders.find((o) => o.id === selectedOrderId) ||
    filteredOrders[0] ||
    null;

  const linkedProject = selectedOrder?.convertedProjectId
    ? projects.find((p) => p.id === selectedOrder.convertedProjectId) || null
    : null;
  const selectedOrderConstats = selectedOrder
    ? constats.filter((c) => c.orderId === selectedOrder.id)
    : [];
  const commercialCompleteness = selectedOrder
    ? checkOrderCommercialCompleteness(selectedOrder, selectedOrderConstats)
    : null;
  const quoteTermsLocked = selectedOrder
    ? isValidatedQuoteTermsLocked(selectedOrder) && !canOverrideLockedTerms
    : false;

  const selectedOrderDeletion = selectedOrder
    ? evaluateOrderDeletionEligibility({
        order: selectedOrder,
        callerUid: user?.uid,
        isAdmin,
        isPrimaryOwner,
        isDg: isDG,
        userRole: userProfile?.role,
      })
    : null;

  React.useEffect(() => {
    if (!selectedOrder) return;
    setQuoteRefDraft(selectedOrder.quoteReference || '');
    setEstimatedDraft(selectedOrder.estimatedAmount != null ? String(selectedOrder.estimatedAmount) : '');
    setAcceptedDraft(selectedOrder.acceptedAmount != null ? String(selectedOrder.acceptedAmount) : '');
    setDepositDraft(selectedOrder.depositAmount != null ? String(selectedOrder.depositAmount) : '');
    setQuoteAcceptedDraft(Boolean(selectedOrder.quoteAccepted));
    setDepositPaidDraft(Boolean(selectedOrder.depositPaid));
    setConstatValidatedDraft(Boolean(selectedOrder.constatValidated));
    setPubStep(0);
  }, [selectedOrder?.id, selectedOrder?.updatedAt]);

  // Helpers to open Create Order wizard (empty or pre-filled from a quote)
  const openCreateOrderWizard = (prefillQuote?: ClientQuote) => {
    if (prefillQuote) {
      setClientName(prefillQuote.clientName || '');
      setClientPhone(normalizePhoneForWhatsApp(prefillQuote.clientPhone) ? prefillQuote.clientPhone : '');
      setClientEmail(isValidContactEmail(prefillQuote.clientEmail) ? prefillQuote.clientEmail || '' : '');
      setSiteLocation(prefillQuote.siteLocation || '');
      setPreferredContact(normalizePhoneForWhatsApp(prefillQuote.clientPhone) ? 'whatsapp' : 'email');
      setServiceType(prefillQuote.selectedOffer || 'Décoration & Aménagement');
      setCategory(prefillQuote.roomType || 'Salon');
      setEstimatedAmount(
        String(prefillQuote.totalAmount ?? prefillQuote.estimatedBudgetMax ?? '')
      );
      setDescription(
        [
          `Devis ${prefillQuote.quoteCode || prefillQuote.id} — ${prefillQuote.wallArea} m²`,
          prefillQuote.preferredDate ? `Date souhaitée : ${prefillQuote.preferredDate}` : '',
          prefillQuote.clientMessage || '',
        ]
          .filter(Boolean)
          .join(' · ')
      );
    } else {
      setClientName('');
      setClientPhone('');
      setClientEmail('');
      setSiteLocation('');
      setPreferredContact('whatsapp');
      setServiceType('Décoration & Aménagement');
      setCategory('Salon');
      setDescription('');
      setEstimatedAmount('');
    }
    setCreateStep(0);
    setIsCreateOpen(true);
  };

  const closeCreateModal = () => {
    setIsCreateOpen(false);
    setCreateStep(0);
  };

  const handleCreateOrder = async () => {
    if (!user || !clientName.trim() || (!clientPhone.trim() && !isValidContactEmail(clientEmail))) return;
    setCreatingOrder(true);
    try {
      let code: string;
      try {
        code = await allocateNextOrderCode();
      } catch {
        code = generateOrderCode(orders.length);
      }
      const newOrder: MusalaOrder = {
        id: `ord_${Date.now()}`,
        orderCode: code,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        clientEmail: clientEmail.trim() || '',
        siteLocation: siteLocation.trim() || 'Kinshasa',
        preferredContact,
        serviceType: serviceType.trim(),
        category: category.trim(),
        description: description.trim(),
        receivedDate: new Date().toISOString().split('T')[0],
        ownerUid: user.uid,
        ownerName: userProfile?.displayName || user.displayName || user.email || 'Responsable Commercial',
        ...(canFinancials && estimatedAmount && Number.isFinite(Number(estimatedAmount))
          ? { estimatedAmount: Number(estimatedAmount) }
          : {}),
        currency: 'USD',
        status: 'new_request',
        constatAppointments: [],
        activeAccessTokenHash: null,
        exchangeHistory: [
          {
            date: new Date().toISOString().split('T')[0],
            author: userProfile?.displayName || 'Responsable Commercial',
            note: `Commande créée via ${preferredContact}.`,
          },
        ],
      };
      const id = await saveOrder(newOrder, 'order.create');
      setSelectedOrderId(id);
      setWorkspaceTab('orders');
      setOrderDetailTab('overview');
      closeCreateModal();
      onNotify(`Commande ${code} créée avec succès.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création de la commande.');
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleMarkQuoteContactedOnClick = async (quote: ClientQuote) => {
    if (quote.status === 'pending' || quote.status === 'in_review') {
      try {
        await updateQuoteStatus(quote.id, 'contacted');
      } catch {
        // Non-blocking: let the RDV link open immediately
      }
    }
  };

  const handleTransferQuote = async (quote: ClientQuote) => {
    if (transferringQuoteId) return;
    setTransferringQuoteId(quote.id);
    try {
      const res = await transferQuoteToMusala(quote);
      setSelectedOrderId(res.musalaId);
      setWorkspaceTab('orders');
      setOrderDetailTab('overview');
      onNotify(`Devis converti en commande Musala ${res.orderCode}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Impossible de convertir ce devis.');
    } finally {
      setTransferringQuoteId(null);
    }
  };

  const handleStatusChange = async (order: MusalaOrder, status: MusalaOrderStatus) => {
    try {
      await saveOrder({ ...order, status }, 'order.update_status');
      onNotify(`Statut de ${order.orderCode} : ${ORDER_STATUS_LABELS[status]}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la mise à jour du statut.');
    }
  };

  const handleScheduleConstat = async () => {
    if (!selectedOrder) return;
    const dayLabel = getConstatDayLabel(constatDate);
    if (!dayLabel) {
      onNotify('Les constats terrain sont autorisés uniquement le Mardi, le Jeudi ou le Samedi.');
      return;
    }
    setSubmittingConstat(true);
    try {
      await proposeConstat({
        order: selectedOrder,
        proposedDate: constatDate,
        timeSlot: constatTime,
        technicalBrief: constatNotes.trim() || selectedOrder.description || selectedOrder.serviceType,
      });
      setConstatNotes('');
      setIsConstatOpen(false);
      setConstatStep(0);
      onNotify(
        `Proposition de constat (${dayLabel} ${constatDate} à ${constatTime}) transmise au Project Manager.`
      );
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la proposition du constat.');
    } finally {
      setSubmittingConstat(false);
    }
  };

  const handleSaveCommercialReadiness = async () => {
    if (!selectedOrder) return;
    const nextAccepted =
      canFinancials && acceptedDraft.trim() ? Number(acceptedDraft) : selectedOrder.acceptedAmount;
    const finCheck = validateCmOrderFinancialUpdate({
      existingOrder: selectedOrder,
      nextAcceptedAmount: nextAccepted,
      nextQuoteAccepted: quoteAcceptedDraft,
      canOverrideLockedTerms,
    });
    if (!finCheck.ok) {
      onNotify('error' in finCheck ? finCheck.error : 'Modification financière non autorisée.');
      return;
    }
    setSavingCommercial(true);
    try {
      const nextOrder: MusalaOrder = {
        ...selectedOrder,
        quoteReference: quoteRefDraft.trim() || undefined,
        quoteAccepted: quoteTermsLocked ? selectedOrder.quoteAccepted : quoteAcceptedDraft,
        constatValidated: constatValidatedDraft,
        ...(canFinancials
          ? {
              estimatedAmount: estimatedDraft.trim() ? Number(estimatedDraft) : undefined,
              acceptedAmount: quoteTermsLocked
                ? selectedOrder.acceptedAmount
                : acceptedDraft.trim()
                  ? Number(acceptedDraft)
                  : undefined,
              depositAmount:
                canOverrideLockedTerms && depositDraft.trim()
                  ? Number(depositDraft)
                  : selectedOrder.depositAmount,
              depositPaid: depositPaidDraft,
            }
          : {}),
      };
      await saveOrder(nextOrder, 'order.update_commercial_readiness');
      setIsCommercialOpen(false);
      setCommercialStep(0);
      onNotify(`Dossier commercial mis à jour pour ${selectedOrder.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la mise à jour commerciale.');
    } finally {
      setSavingCommercial(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!selectedOrder || !user || !canFinancials) return;
    const numericAmount = Number(payAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onNotify('Saisissez un montant de paiement positif.');
      return;
    }
    setRecordingPayment(true);
    try {
      const res = await recordAppendOnlyOrderPayment(selectedOrder.id, {
        amount: numericAmount,
        method: payMethod,
        reference: payReference,
        note: payNote,
        defaultDepositPercent: settings.defaultDepositPercent ?? 50,
      });
      setPayAmount('');
      setPayReference('');
      setPayNote('');
      setIsPaymentOpen(false);
      setPaymentStep(0);
      onNotify(
        `Paiement de ${res.entry.amount} ${res.entry.currency} enregistré (${
          res.summary.depositThresholdMet
            ? 'seuil acompte atteint'
            : `total ${res.nextTotal}/${res.summary.requiredDepositAmount} ${res.entry.currency}`
        }).`
      );
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du paiement.');
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleRequestDeletionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletionModalOrder) return;
    setSubmittingDeletionReq(true);
    try {
      await requestOrderDeletion(deletionModalOrder, deletionReasonDraft);
      setDeletionModalOrder(null);
      setDeletionReasonDraft('');
      onNotify('Demande d’autorisation envoyée au Project Manager.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Impossible d’envoyer la demande.');
    } finally {
      setSubmittingDeletionReq(false);
    }
  };

  const handleIssueToken = async (order: MusalaOrder) => {
    try {
      const issuer = userProfile?.displayName || user?.displayName || 'ICDD';
      const { token } = await issueClientAccessToken(order, validityDays, issuer);
      const url = `${window.location.origin}/musala/client?order=${encodeURIComponent(order.orderCode)}`;
      setIssuedTokenBanner({ orderCode: order.orderCode, token, url });
      onNotify(`Nouvel accès secret généré pour ${order.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify("Erreur lors de la génération de l'accès client.");
    }
  };

  const handleRevokeToken = async (order: MusalaOrder) => {
    try {
      await revokeClientAccessToken(order);
      if (issuedTokenBanner?.orderCode === order.orderCode) setIssuedTokenBanner(null);
      onNotify(`Accès portail révoqué pour ${order.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify("Erreur lors de la révocation de l'accès.");
    }
  };

  const handlePublishUpdate = async () => {
    if (!selectedOrder?.activeAccessTokenHash) {
      onNotify("Générez d'abord un lien d'accès secret pour cette commande.");
      return;
    }
    setPublishing(true);
    try {
      const hash = selectedOrder.activeAccessTokenHash;
      const existingSnap = await getDoc(doc(db, 'musala_client_views', hash));
      const prev = existingSnap.exists() ? (existingSnap.data() as MusalaClientView) : null;

      const messages = [...(prev?.messages || [])];
      if (pubTitle.trim() && pubBody.trim()) {
        messages.unshift({
          id: `msg_${Date.now()}`,
          date: new Date().toISOString().split('T')[0],
          author: userProfile?.displayName || 'Responsable Commercial ICDD',
          title: pubTitle.trim(),
          body: pubBody.trim(),
          type: pubType,
        });
      }

      const approvedMediaUrls = [...(prev?.approvedMediaUrls || [])];
      if (pubPhotoUrl.trim()) {
        approvedMediaUrls.unshift({
          url: pubPhotoUrl.trim(),
          title: pubPhotoTitle.trim() || 'Photo de suivi validée',
          date: new Date().toISOString().split('T')[0],
        });
      }

      const publishedStages = linkedProject
        ? linkedProject.stages
            .filter((s) => s.publishedToClient)
            .map((s) => ({
              id: s.id,
              name: s.name,
              status: s.status === 'completed_internal' ? 'completed' : s.status,
              order: s.order,
              clientNote: s.clientNote,
              publishedAt: s.publishedAt,
            }))
        : [];

      const eligibleReviews: EligibleReviewTarget[] = linkedProject
        ? assignments
            .filter(
              (a) =>
                a.projectId === linkedProject.id &&
                (a.status === 'validated' || a.status === 'closed')
            )
            .map((a) => ({
              missionId: a.id,
              missionCode: a.missionCode,
              missionTitle: a.title,
              workerId: a.workerId,
              workerProfessionalId: a.workerProfessionalId,
              workerName: a.workerName,
              workerPhotoUrl: a.workerPhotoUrl,
              workerRole: a.role,
            }))
        : [];

      const latestConstat = selectedOrder.constatAppointments?.slice(-1)[0] || null;
      const paySummary = computeOrderPaymentSummary(
        selectedOrder,
        linkedProject?.depositRequiredPercent ?? settings.defaultDepositPercent ?? 50
      );

      await publishToClientView(
        hash,
        {
          orderCode: selectedOrder.orderCode,
          orderId: selectedOrder.id,
          orderStatus: selectedOrder.status,
          clientName: selectedOrder.clientName,
          serviceType: selectedOrder.serviceType,
          siteLocation: selectedOrder.siteLocation,
          projectId: linkedProject?.id || null,
          projectCode: linkedProject?.projectCode || null,
          projectName: linkedProject?.name || selectedOrder.serviceType,
          status: linkedProject?.status || 'order_only',
          progressPercentage: linkedProject?.progressPercentage || 0,
          activeStageName:
            publishedStages.slice(-1)[0]?.name || ORDER_STATUS_LABELS[selectedOrder.status],
          constatSummary: latestConstat
            ? {
                date: latestConstat.date,
                dayLabel: latestConstat.dayLabel,
                timeSlot: latestConstat.timeSlot,
                status: latestConstat.status,
                workerName: latestConstat.workerName,
              }
            : null,
          authorizedFinancials: pubShowFinancials
            ? {
                showToClient: true,
                quoteReference: linkedProject?.quoteReference || selectedOrder.quoteReference,
                acceptedAmount: paySummary.referenceAmount > 0 ? paySummary.referenceAmount : undefined,
                depositAmount: paySummary.recordedPaymentTotal,
                depositRequiredPercent: paySummary.requiredDepositPercent,
                remainingAmount: paySummary.remainingAmount,
                depositPaid: paySummary.depositThresholdMet,
                currency: paySummary.currency,
                paymentsSummary: (selectedOrder.paymentHistory || []).map((p) => ({
                  date: p.date,
                  amount: p.amount,
                  currency: p.currency,
                  method: p.method,
                  reference: p.reference,
                })),
              }
            : { showToClient: false, currency: paySummary.currency },
          stagesSummary: publishedStages,
          approvedMediaUrls,
          messages,
          deliveryInfo: {
            location: linkedProject?.deliveryInfo?.location || selectedOrder.siteLocation,
            targetDate:
              linkedProject?.deliveryInfo?.targetDate ||
              linkedProject?.targetEndDate ||
              'À confirmer',
            notes: linkedProject?.deliveryInfo?.notes,
          },
          eligibleReviews,
        },
        selectedOrder.orderCode
      );

      setPubTitle('');
      setPubBody('');
      setPubPhotoUrl('');
      setPubPhotoTitle('');
      setPubStep(0);
      onNotify(`Portail client mis à jour pour ${selectedOrder.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la publication vers le portail client.');
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleStagePublished = async (stageId: string) => {
    if (!linkedProject) return;
    const nowIso = new Date().toISOString().split('T')[0];
    const updatedStages = linkedProject.stages.map((s) =>
      s.id === stageId
        ? {
            ...s,
            publishedToClient: !s.publishedToClient,
            publishedAt: !s.publishedToClient ? nowIso : undefined,
            publishedBy: !s.publishedToClient ? userProfile?.displayName || 'Responsable Commercial' : undefined,
          }
        : s
    );
    try {
      await saveProject({ ...linkedProject, stages: updatedStages });
      onNotify('Visibilité client de l’étape mise à jour. Publiez pour synchroniser.');
    } catch (err) {
      console.error(err);
      onNotify("Impossible de modifier la publication de l'étape.");
    }
  };

  const activeWorkersCount = workers.filter((w) => w.status === 'active').length;
  const availableWorkersCount = workers.filter(
    (w) => w.status === 'active' && (w.availability || 'available') === 'available'
  ).length;
  const openConstatsCount = constats.filter(
    (c) => c.status === 'proposed' || c.status === 'confirmed'
  ).length;

  const hasValidCreateContact = Boolean(
    normalizePhoneForWhatsApp(clientPhone) ||
      clientPhone.trim().length >= 5 ||
      isValidContactEmail(clientEmail)
  );
  const createCanProceed =
    createStep === 0
      ? Boolean(clientName.trim().length >= 2 && hasValidCreateContact)
      : createStep === 1
        ? Boolean(siteLocation.trim() && serviceType.trim())
        : true;
  const createValidationMessage =
    createStep === 0 && (!clientName.trim() || !hasValidCreateContact)
      ? 'Indiquez le nom du client et au moins un contact (WhatsApp/Téléphone ou Email).'
      : createStep === 1 && (!siteLocation.trim() || !serviceType.trim())
        ? 'Renseignez la commune du chantier et le type de prestation.'
        : null;

  const selectedQuoteWaUrl = selectedQuote ? buildQuoteAppointmentWhatsAppUrl(selectedQuote) : null;
  const selectedQuoteGmailUrl = selectedQuote ? buildQuoteAppointmentGmailUrl(selectedQuote) : null;
  const selectedQuoteMessage = selectedQuote ? buildQuoteAppointmentMessage(selectedQuote) : '';

  const selectedOrderWaUrl = selectedOrder ? buildOrderAppointmentWhatsAppUrl(selectedOrder) : null;
  const selectedOrderGmailUrl = selectedOrder ? buildOrderAppointmentGmailUrl(selectedOrder) : null;

  return (
    <div className="space-y-6">
      {/* SIMPLIFIED HEADER BAR */}
      <SectionCard
        kicker="Espace Commercial · ICDD"
        title="Devis du site & Suivi Commandes"
        subtitle="Contactez vos prospects en 1 clic pour prendre rendez-vous, créez vos commandes par étapes et gérez le suivi client."
        accent="sky"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWorkerAvailability(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-950/80 hover:bg-slate-900 text-slate-200 text-xs font-bold border border-white/15 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-[#00D7FF]" />
              <span>Techniciens ({availableWorkersCount}/{activeWorkersCount})</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateOrderWizard()}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-extrabold border border-[#00D7FF]/35 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_10px_25px_rgba(0,94,166,0.35)]"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle Commande</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard
            accent="sky"
            label="Devis du site à traiter"
            value={pendingQuotesCount}
            hint={`${quotes.length} devis enregistrés au total`}
            tone={pendingQuotesCount > 0 ? 'warning' : 'default'}
            icon={<FileText className="w-4 h-4" />}
            onClick={() => setWorkspaceTab('quotes')}
          />
          <StatCard
            accent="sky"
            label="Commandes actives"
            value={orders.length}
            hint={
              deletionWaitingCount > 0
                ? `${deletionWaitingCount} dossier(s) en suivi suppression`
                : 'Suivi commercial & portail'
            }
            icon={<ClipboardList className="w-4 h-4" />}
            onClick={() => setWorkspaceTab('orders')}
          />
          <StatCard
            accent="sky"
            label="Constats D1 ouverts"
            value={openConstatsCount}
            hint="Visites terrain : Mar · Jeu · Sam"
            icon={<Calendar className="w-4 h-4" />}
            onClick={() => {
              setWorkspaceTab('orders');
              setOrderDetailTab('constat');
            }}
          />
        </div>
      </SectionCard>

      {/* PRIMARY WORKSPACE TABS */}
      <TabStrip
        ariaLabel="Navigation Espace Commercial"
        activeId={workspaceTab}
        accent="sky"
        onSelect={(id) => setWorkspaceTab(id as 'quotes' | 'orders')}
        items={[
          {
            id: 'quotes',
            label: 'Devis reçus du site',
            icon: FileText,
            badge: pendingQuotesCount || undefined,
          },
          {
            id: 'orders',
            label: 'Commandes & Suivi',
            icon: ClipboardList,
            badge: orders.length || undefined,
          },
        ]}
      />

      {/* =================================================================== */}
      {/* TAB 1 · QUOTES FROM WEBSITE + PRE-FILLED WHATSAPP & GMAIL RDV       */}
      {/* =================================================================== */}
      {workspaceTab === 'quotes' && (
        <div className="space-y-4">
          <SearchFilterBar
            value={quoteSearch}
            onChange={setQuoteSearch}
            placeholder="Rechercher un devis (nom, code ICDD-D, téléphone, email, commune)..."
            ariaLabel="Rechercher un devis"
          >
            {(
              [
                { id: 'to_handle', label: `À traiter (${pendingQuotesCount})` },
                { id: 'contacted', label: 'Contactés' },
                { id: 'converted', label: 'Convertis' },
                { id: 'all', label: `Tous (${quotes.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setQuoteFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  quoteFilter === chip.id
                    ? 'bg-[#005EA6] text-white border-[#00D7FF]/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </SearchFilterBar>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* LEFT: QUOTES LIST */}
            <div className="space-y-2.5">
              {quotesLoading ? (
                <SectionCard>
                  <p className="text-center text-xs text-slate-400 py-6">Chargement des devis...</p>
                </SectionCard>
              ) : filteredQuotes.length === 0 ? (
                <EmptyState
                  icon={<FileText className="w-5 h-5" />}
                  title="Aucun devis dans cette vue"
                  description="Les demandes soumises depuis la carte devis du site apparaissent ici instantanément."
                />
              ) : (
                filteredQuotes.map((q) => {
                  const isSelected = selectedQuote?.id === q.id;
                  const hasWa = Boolean(normalizePhoneForWhatsApp(q.clientPhone));
                  const hasMail = isValidContactEmail(q.clientEmail);
                  const meta = QUOTE_STATUS_META[q.status] || { label: q.status, tone: 'neutral' as BadgeTone };
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setSelectedQuoteId(q.id);
                        setShowQuoteMsgPreview(false);
                      }}
                      className={`w-full text-left p-4 rounded-[20px] border transition-all cursor-pointer space-y-2 ${
                        isSelected
                          ? 'bg-[#005EA6]/25 border-[#00D7FF]/55 shadow-[0_10px_28px_rgba(0,94,166,0.25)]'
                          : 'bg-slate-950/75 border-white/12 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#00D7FF] tabular-nums truncate">
                          {q.quoteCode || q.id}
                        </span>
                        <StatusBadge tone={q.musalaOrderId ? 'success' : meta.tone}>
                          {q.musalaOrderId ? `Cmd ${q.musalaOrderCode || 'liée'}` : meta.label}
                        </StatusBadge>
                      </div>
                      <div className="font-display text-sm font-bold text-white truncate">
                        {q.clientName}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {q.selectedOffer} · {q.wallArea} m²
                        {q.siteLocation ? ` · ${q.siteLocation}` : ''}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
                        <div className="flex items-center gap-2">
                          {hasWa && (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                              <MessageCircle className="w-3 h-3" /> WhatsApp
                            </span>
                          )}
                          {hasMail && (
                            <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                              <Mail className="w-3 h-3" /> Gmail
                            </span>
                          )}
                          {!hasWa && !hasMail && (
                            <span className="text-amber-300">Contact manquant</span>
                          )}
                        </div>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {q.estimatedBudgetMin && q.estimatedBudgetMax
                            ? `${q.estimatedBudgetMin}–${q.estimatedBudgetMax} $`
                            : q.totalAmount
                              ? `${q.totalAmount} $`
                              : formatFirestoreDate(q.createdAt)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* RIGHT: SELECTED QUOTE DETAIL + RDV ACTIONS */}
            <div className="lg:col-span-2 space-y-4">
              {!selectedQuote ? (
                <EmptyState
                  icon={<FileText className="w-5 h-5" />}
                  title="Sélectionnez un devis"
                  description="Consultez ses détails et contactez le client par WhatsApp ou Gmail avec le message de rendez-vous pré-rempli."
                />
              ) : (
                <SectionCard
                  kicker={`Devis client · ${selectedQuote.quoteCode || selectedQuote.id}`}
                  title={selectedQuote.clientName}
                  subtitle={`${selectedQuote.selectedOffer} · ${selectedQuote.wallArea} m² (${selectedQuote.roomType}) · Reçu le ${formatFirestoreDate(selectedQuote.createdAt)}`}
                  accent="sky"
                  action={
                    <select
                      aria-label="Statut du devis"
                      value={selectedQuote.status}
                      onChange={(e) =>
                        updateQuoteStatus(selectedQuote.id, e.target.value as QuoteStatus).then(() =>
                          onNotify(`Statut du devis mis à jour (${QUOTE_STATUS_META[e.target.value as QuoteStatus]?.label || e.target.value}).`)
                        )
                      }
                      className={`${ICDD_SELECT_CLASS} sm:w-auto font-bold`}
                    >
                      <option value="pending">Nouveau devis</option>
                      <option value="contacted">Client contacté (RDV)</option>
                      <option value="accepted">Devis accepté</option>
                      <option value="refused">Refusé</option>
                      <option value="archived">Archivé</option>
                    </select>
                  }
                >
                  <div className="space-y-5 text-xs">
                    {/* PRISE DE RENDEZ-VOUS RAPIDE (WHATSAPP / GMAIL) */}
                    <div className="p-4 rounded-2xl bg-[#005EA6]/12 border border-[#00D7FF]/25 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#00D7FF]">
                            Prise de rendez-vous rapide (Message pré-rempli)
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5">
                            Les boutons disponibles s’adaptent automatiquement aux coordonnées saisies par le client.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowQuoteMsgPreview((v) => !v)}
                          className="min-h-[36px] px-3 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{showQuoteMsgPreview ? 'Masquer message' : 'Voir le message'}</span>
                        </button>
                      </div>

                      {selectedQuoteWaUrl || selectedQuoteGmailUrl ? (
                        <div className="flex flex-wrap items-center gap-2.5">
                          {selectedQuoteWaUrl && (
                            <a
                              href={selectedQuoteWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleMarkQuoteContactedOnClick(selectedQuote)}
                              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-2 shadow-[0_10px_25px_rgba(16,185,129,0.28)] whitespace-nowrap transition-colors"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>WhatsApp · Prendre RDV</span>
                            </a>
                          )}
                          {selectedQuoteGmailUrl && (
                            <a
                              href={selectedQuoteGmailUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleMarkQuoteContactedOnClick(selectedQuote)}
                              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] border border-[#00D7FF]/35 text-white font-extrabold inline-flex items-center gap-2 shadow-[0_10px_25px_rgba(0,94,166,0.3)] whitespace-nowrap transition-colors"
                            >
                              <Mail className="w-4 h-4" />
                              <span>Gmail · Prendre RDV</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(selectedQuoteMessage);
                              onNotify('Message de rendez-vous copié.');
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copier le texte</span>
                          </button>
                        </div>
                      ) : (
                        <AlertBanner tone="warning">
                          Aucun numéro WhatsApp valide ni adresse email n’a été saisi dans ce devis. Utilisez les coordonnées ou complétez la fiche manuellement.
                        </AlertBanner>
                      )}

                      {showQuoteMsgPreview && (
                        <pre className="p-3.5 rounded-xl bg-slate-950/90 border border-white/12 text-[11px] text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
                          {selectedQuoteMessage}
                        </pre>
                      )}
                    </div>

                    {/* CLEAN DETAILS HAIRLINE <DL> */}
                    <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 border border-white/10 rounded-2xl bg-white/[0.02] overflow-hidden">
                      <div className="p-3.5 sm:border-b sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          WhatsApp / Téléphone
                        </dt>
                        <dd className="font-mono font-bold text-white mt-1 tabular-nums">
                          {normalizePhoneForWhatsApp(selectedQuote.clientPhone)
                            ? selectedQuote.clientPhone
                            : 'Non renseigné'}
                        </dd>
                      </div>
                      <div className="p-3.5 sm:border-b border-white/10">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Email (Gmail)
                        </dt>
                        <dd className="font-semibold text-white mt-1 break-all">
                          {isValidContactEmail(selectedQuote.clientEmail)
                            ? selectedQuote.clientEmail
                            : 'Non renseigné'}
                        </dd>
                      </div>
                      <div className="p-3.5 sm:border-b sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Formule & Surface
                        </dt>
                        <dd className="font-semibold text-white mt-1">
                          {selectedQuote.selectedOffer} · {selectedQuote.wallArea} m² ({selectedQuote.roomType})
                        </dd>
                      </div>
                      <div className="p-3.5 sm:border-b border-white/10">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Budget estimé
                        </dt>
                        <dd className="font-mono font-extrabold text-[#00D7FF] mt-1 tabular-nums">
                          {selectedQuote.estimatedBudgetMin && selectedQuote.estimatedBudgetMax
                            ? `${selectedQuote.estimatedBudgetMin} $ – ${selectedQuote.estimatedBudgetMax} $`
                            : selectedQuote.totalAmount
                              ? `${selectedQuote.totalAmount} ${selectedQuote.currency || 'USD'}`
                              : 'À chiffrer'}
                        </dd>
                      </div>
                      <div className="p-3.5 sm:border-r border-white/10">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Commune / Lieu du chantier
                        </dt>
                        <dd className="text-slate-200 font-semibold mt-1">
                          {selectedQuote.siteLocation || 'Kinshasa (à préciser)'}
                        </dd>
                      </div>
                      <div className="p-3.5">
                        <dt className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Date souhaitée
                        </dt>
                        <dd className="text-slate-200 font-semibold mt-1">
                          {selectedQuote.preferredDate || 'Flexible'}
                        </dd>
                      </div>
                    </dl>

                    {(selectedQuote.materialsIncluded?.length || selectedQuote.clientMessage) && (
                      <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                        {selectedQuote.materialsIncluded && selectedQuote.materialsIncluded.length > 0 && (
                          <div>
                            <span className="text-[10px] font-mono uppercase text-slate-400">Finitions souhaitées : </span>
                            <span className="text-slate-200 font-medium">
                              {selectedQuote.materialsIncluded.join(' · ')}
                            </span>
                          </div>
                        )}
                        {selectedQuote.clientMessage && (
                          <p className="text-slate-300 leading-relaxed">
                            <span className="text-[10px] font-mono uppercase text-slate-400 block mb-0.5">
                              Note du client
                            </span>
                            {selectedQuote.clientMessage}
                          </p>
                        )}
                      </div>
                    )}

                    {/* QUOTE -> MUSALA ORDER ACTION */}
                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                      {selectedQuote.musalaOrderId ? (
                        <AlertBanner
                          tone="success"
                          className="w-full"
                          action={
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOrderId(selectedQuote.musalaOrderId!);
                                setWorkspaceTab('orders');
                                setOrderDetailTab('overview');
                              }}
                              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer whitespace-nowrap"
                            >
                              Ouvrir commande {selectedQuote.musalaOrderCode}
                            </button>
                          }
                        >
                          Ce devis est déjà lié à la commande Musala <strong>{selectedQuote.musalaOrderCode}</strong>.
                        </AlertBanner>
                      ) : (
                        <>
                          <span className="text-slate-400">
                            Client intéressé ? Créez sa commande Musala pour planifier le constat et le portail client.
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openCreateOrderWizard(selectedQuote)}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-200 font-bold cursor-pointer whitespace-nowrap"
                            >
                              Assistant 3 étapes
                            </button>
                            <button
                              type="button"
                              disabled={transferringQuoteId === selectedQuote.id}
                              onClick={() => handleTransferQuote(selectedQuote)}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_10px_25px_rgba(16,185,129,0.28)]"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>
                                {transferringQuoteId === selectedQuote.id
                                  ? 'Conversion...'
                                  : 'Convertir en commande (1 clic)'}
                              </span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </SectionCard>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2 · COMMANDES & SUIVI (STEP-BY-STEP SUB-TABS & MODALS)          */}
      {/* =================================================================== */}
      {workspaceTab === 'orders' && (
        <div className="space-y-4">
          {issuedTokenBanner && (
            <AlertBanner
              tone="success"
              title={`Accès secret généré pour ${issuedTokenBanner.orderCode} (affiché une seule fois)`}
              action={
                <button
                  type="button"
                  onClick={() => setIssuedTokenBanner(null)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 text-xs font-bold cursor-pointer"
                >
                  Fermer
                </button>
              }
            >
              <div className="space-y-2.5 mt-1">
                <p className="text-emerald-100/90">
                  Transmettez ce lien et ce code séparément au client :
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-white/15 flex items-center justify-between gap-2">
                    <span className="font-mono text-sky-200 truncate">{issuedTokenBanner.token}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(issuedTokenBanner.token);
                        onNotify('Code secret copié.');
                      }}
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1 cursor-pointer shrink-0 font-bold"
                    >
                      <Copy className="w-3.5 h-3.5" /> Code
                    </button>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-white/15 flex items-center justify-between gap-2">
                    <span className="font-mono text-sky-200 truncate">{issuedTokenBanner.url}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(issuedTokenBanner.url);
                        onNotify('Lien portail client copié.');
                      }}
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1 cursor-pointer shrink-0 font-bold"
                    >
                      <Copy className="w-3.5 h-3.5" /> Lien
                    </button>
                  </div>
                </div>
              </div>
            </AlertBanner>
          )}

          <SearchFilterBar
            value={orderSearch}
            onChange={setOrderSearch}
            placeholder="Rechercher une commande (code ICDD-C, client, téléphone, commune)..."
            ariaLabel="Rechercher une commande"
          >
            {(
              [
                { id: 'active', label: 'Actives' },
                { id: 'deletion', label: `Suppressions (${deletionWaitingCount})` },
                { id: 'projects', label: 'En projet' },
                { id: 'all', label: `Toutes (${orders.length})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setOrderFilter(chip.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  orderFilter === chip.id
                    ? 'bg-[#005EA6] text-white border-[#00D7FF]/45'
                    : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </SearchFilterBar>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* LEFT: ORDERS LIST */}
            <div className="space-y-2.5">
              {ordersLoading ? (
                <SectionCard>
                  <p className="text-center text-xs text-slate-400 py-6">Chargement des commandes...</p>
                </SectionCard>
              ) : filteredOrders.length === 0 ? (
                <EmptyState
                  icon={<ClipboardList className="w-5 h-5" />}
                  title="Aucune commande"
                  description="Créez une commande ou convertissez un devis reçu du site."
                />
              ) : (
                filteredOrders.map((ord) => {
                  const isSelected = selectedOrder?.id === ord.id;
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => setSelectedOrderId(ord.id)}
                      className={`w-full text-left p-4 rounded-[20px] border transition-all cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-[#005EA6]/25 border-[#00D7FF]/55 shadow-[0_10px_28px_rgba(0,94,166,0.25)]'
                          : 'bg-slate-950/75 border-white/12 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#00D7FF] tabular-nums">
                          {ord.orderCode}
                        </span>
                        <StatusBadge
                          tone={
                            ord.deletionAuthorizedByPm
                              ? 'danger'
                              : ord.deletionRequested
                                ? 'warning'
                                : ord.activeAccessTokenHash
                                  ? 'success'
                                  : 'neutral'
                          }
                        >
                          {ord.deletionAuthorizedByPm
                            ? 'Suppression autorisée'
                            : ord.deletionRequested
                              ? 'Attente PM'
                              : ORDER_STATUS_LABELS[ord.status]}
                        </StatusBadge>
                      </div>
                      <div className="font-display text-sm font-bold text-white truncate">
                        {ord.clientName}
                      </div>
                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0" /> {ord.siteLocation}
                        </span>
                        {ord.clientPhone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Phone className="w-3 h-3 shrink-0" /> {ord.clientPhone}
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* RIGHT: SELECTED ORDER DETAIL WITH 4 CLEAN SUB-TABS */}
            <div className="lg:col-span-2 space-y-4">
              {!selectedOrder ? (
                <EmptyState
                  icon={<ClipboardList className="w-5 h-5" />}
                  title="Sélectionnez une commande"
                  description="Chaque commande est organisée en 4 onglets simples : Résumé, Constat, Devis & Paiements, Portail Client."
                />
              ) : (
                <>
                  {/* ORDER HEADER + CONTACT RDV */}
                  <SectionCard
                    kicker={`Commande · ${selectedOrder.orderCode}`}
                    title={selectedOrder.clientName}
                    subtitle={`${selectedOrder.serviceType} · ${selectedOrder.siteLocation} · Reçue le ${selectedOrder.receivedDate}`}
                    accent="sky"
                    action={
                      <select
                        aria-label="Statut de la commande"
                        value={selectedOrder.status}
                        onChange={(e) => handleStatusChange(selectedOrder, e.target.value as MusalaOrderStatus)}
                        className={`${ICDD_SELECT_CLASS} sm:w-auto font-bold`}
                      >
                        {Object.entries(ORDER_STATUS_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    }
                  >
                    {(selectedOrderWaUrl || selectedOrderGmailUrl) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedOrderWaUrl && (
                          <a
                            href={selectedOrderWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp RDV</span>
                          </a>
                        )}
                        {selectedOrderGmailUrl && (
                          <a
                            href={selectedOrderGmailUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Gmail RDV</span>
                          </a>
                        )}
                      </div>
                    )}
                  </SectionCard>

                  {/* ORDER DETAIL SUB-TABS */}
                  <TabStrip
                    ariaLabel="Sections du dossier commande"
                    activeId={orderDetailTab}
                    accent="sky"
                    onSelect={(id) => setOrderDetailTab(id as typeof orderDetailTab)}
                    items={[
                      { id: 'overview', label: 'Résumé & Suppression', icon: ClipboardList },
                      {
                        id: 'constat',
                        label: 'Constat D1',
                        icon: Calendar,
                        badge: selectedOrderConstats.length || undefined,
                      },
                      { id: 'commercial', label: 'Devis & Paiements', icon: DollarSign },
                      { id: 'portal', label: 'Portail Client', icon: Globe },
                    ]}
                  />

                  {/* SUB-TAB 1: OVERVIEW + PM-AUTHORIZED DELETION */}
                  {orderDetailTab === 'overview' && (
                    <SectionCard title="Fiche récapitulative" accent="sky">
                      <div className="space-y-4 text-xs">
                        {commercialCompleteness && (
                          <AlertBanner
                            tone={commercialCompleteness.complete ? 'success' : 'warning'}
                            action={
                              <StatusBadge tone={commercialCompleteness.complete ? 'success' : 'warning'}>
                                {commercialCompleteness.complete ? 'Dossier complet' : 'Incomplet'}
                              </StatusBadge>
                            }
                          >
                            {commercialCompleteness.complete
                              ? 'Coordonnées, besoin et constat D1 enregistrés.'
                              : `Manquant : ${commercialCompleteness.missingItems.join(', ')}.`}
                          </AlertBanner>
                        )}

                        <dl className="grid grid-cols-1 sm:grid-cols-2 border border-white/10 rounded-2xl bg-white/[0.02] overflow-hidden">
                          <div className="p-3.5 border-b sm:border-r border-white/10">
                            <dt className="text-[10px] font-mono uppercase text-slate-400">Téléphone / WhatsApp</dt>
                            <dd className="font-mono font-bold text-white mt-0.5 tabular-nums">
                              {selectedOrder.clientPhone || 'Non renseigné'}
                            </dd>
                          </div>
                          <div className="p-3.5 border-b border-white/10">
                            <dt className="text-[10px] font-mono uppercase text-slate-400">Email</dt>
                            <dd className="font-semibold text-white mt-0.5 break-all">
                              {isValidContactEmail(selectedOrder.clientEmail)
                                ? selectedOrder.clientEmail
                                : 'Non renseigné'}
                            </dd>
                          </div>
                          <div className="p-3.5 border-b sm:border-r border-white/10">
                            <dt className="text-[10px] font-mono uppercase text-slate-400">Créée par</dt>
                            <dd className="text-slate-200 font-semibold mt-0.5">
                              {selectedOrder.ownerName || 'Commercial ICDD'}
                            </dd>
                          </div>
                          <div className="p-3.5 border-b border-white/10">
                            <dt className="text-[10px] font-mono uppercase text-slate-400">Projet lié</dt>
                            <dd className="font-mono font-bold text-[#00D7FF] mt-0.5">
                              {selectedOrder.convertedProjectCode || 'Non convertie'}
                            </dd>
                          </div>
                          <div className="p-3.5 sm:col-span-2">
                            <dt className="text-[10px] font-mono uppercase text-slate-400">Description du besoin</dt>
                            <dd className="text-slate-200 leading-relaxed mt-1">
                              {selectedOrder.description || 'Aucune description complémentaire.'}
                            </dd>
                          </div>
                        </dl>

                        {/* PM-AUTHORIZED DELETION SECTION */}
                        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/12 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 text-amber-300" />
                              <span className="font-display font-bold text-white">
                                Suppression de la commande (autorisation PM requise)
                              </span>
                            </div>
                            {selectedOrder.deletionAuthorizedByPm ? (
                              <StatusBadge tone="success">Autorisée par le PM</StatusBadge>
                            ) : selectedOrder.deletionRequested ? (
                              <StatusBadge tone="warning">Validation PM en attente</StatusBadge>
                            ) : null}
                          </div>

                          {selectedOrder.deletionRejectionNote &&
                            !selectedOrder.deletionRequested &&
                            !selectedOrder.deletionAuthorizedByPm && (
                              <AlertBanner tone="warning">
                                Dernier avis du Project Manager : {selectedOrder.deletionRejectionNote}
                              </AlertBanner>
                            )}

                          {selectedOrderDeletion?.isConvertedToProject ? (
                            <AlertBanner tone="info">
                              {selectedOrderDeletion.reasonIfBlocked}
                            </AlertBanner>
                          ) : selectedOrderDeletion?.status === 'pending_pm' ? (
                            <AlertBanner
                              tone="warning"
                              action={
                                selectedOrderDeletion.canCancelRequest ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      cancelOrderDeletionRequest(selectedOrder)
                                        .then(() => onNotify('Demande de suppression annulée.'))
                                        .catch((err) =>
                                          onNotify(err instanceof Error ? err.message : 'Erreur.')
                                        )
                                    }
                                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    Annuler demande
                                  </button>
                                ) : undefined
                              }
                            >
                              Demande envoyée au Project Manager (motif : «{' '}
                              {selectedOrder.deletionReason || 'non précisé'} »). La suppression sera
                              débloquée dès son accord.
                            </AlertBanner>
                          ) : selectedOrderDeletion?.canDeleteNow ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <span className="text-emerald-200">
                                {selectedOrder.deletionAuthorizedByPm
                                  ? `Autorisée par ${selectedOrder.deletionAuthorizedByName || 'le Project Manager'}. Vous pouvez supprimer définitivement cette commande.`
                                  : 'Suppression directe autorisée selon vos droits administrateur.'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrder(selectedOrder)}
                                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>Supprimer définitivement</span>
                              </button>
                            </div>
                          ) : selectedOrderDeletion?.canRequestDeletion ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <span className="text-slate-400">
                                Vous avez créé cette commande. Demandez d’abord l’autorisation du Project Manager pour pouvoir la supprimer.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletionReasonDraft('');
                                  setDeletionModalOrder(selectedOrder);
                                }}
                                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>Demander la suppression au PM</span>
                              </button>
                            </div>
                          ) : (
                            <p className="text-slate-400">
                              {selectedOrderDeletion?.reasonIfBlocked ||
                                'Seul le responsable commercial ayant créé cette commande peut demander sa suppression.'}
                            </p>
                          )}
                        </div>
                      </div>
                    </SectionCard>
                  )}

                  {/* SUB-TAB 2: CONSTAT D1 */}
                  {orderDetailTab === 'constat' && (
                    <SectionCard
                      kicker="Décision D1 · Mar · Jeu · Sam"
                      title="Visites de constat terrain"
                      subtitle="Proposez un créneau en 2 étapes ; le Project Manager affecte le technicien."
                      accent="sky"
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            setConstatStep(0);
                            setIsConstatOpen(true);
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Proposer un constat</span>
                        </button>
                      }
                    >
                      <div className="space-y-3 text-xs">
                        {selectedOrderConstats.length === 0 ? (
                          <EmptyState
                            icon={<Calendar className="w-5 h-5" />}
                            title="Aucun constat planifié"
                            description="Cliquez sur « Proposer un constat » pour choisir un créneau Mardi, Jeudi ou Samedi."
                          />
                        ) : (
                          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                            {selectedOrderConstats.map((c) => (
                              <div key={c.id} className="p-4 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono font-bold text-[#00D7FF] tabular-nums">
                                    {c.constatCode} · {c.dayLabel} {c.proposedDate} ({c.timeSlot})
                                  </span>
                                  <StatusBadge
                                    tone={
                                      c.status === 'validated'
                                        ? 'success'
                                        : c.status === 'completed'
                                          ? 'info'
                                          : c.status === 'assigned'
                                            ? 'accent'
                                            : 'warning'
                                    }
                                  >
                                    {CONSTAT_STATUS_LABELS[c.status]}
                                  </StatusBadge>
                                </div>
                                <div className="text-slate-300">
                                  Technicien :{' '}
                                  <strong className="text-white">
                                    {c.assignedWorkerName || 'En attente d’affectation par le PM'}
                                  </strong>
                                </div>
                                {c.technicalBrief && (
                                  <p className="text-slate-400">{c.technicalBrief}</p>
                                )}
                                {c.measurements && (
                                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-white/5 text-slate-200">
                                    <strong>Mesures :</strong> {c.measurements}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </SectionCard>
                  )}

                  {/* SUB-TAB 3: COMMERCIAL & PAIEMENTS */}
                  {orderDetailTab === 'commercial' && (
                    <SectionCard
                      kicker="Suivi financier & encaissements"
                      title="Devis & Paiements"
                      accent="sky"
                      action={
                        canFinancials ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCommercialStep(0);
                                setIsCommercialOpen(true);
                              }}
                              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Mettre à jour devis</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentStep(0);
                                setIsPaymentOpen(true);
                              }}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Enregistrer paiement</span>
                            </button>
                          </div>
                        ) : undefined
                      }
                    >
                      {!canFinancials ? (
                        <div className="text-xs text-slate-400 flex items-center gap-2 py-4">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>Données financières masquées (permission <code>orders.financials</code> requise).</span>
                        </div>
                      ) : (
                        <div className="space-y-4 text-xs">
                          {(() => {
                            const paySummary = computeOrderPaymentSummary(
                              selectedOrder,
                              settings.defaultDepositPercent ?? 50
                            );
                            return (
                              <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
                                <div className="p-3.5">
                                  <dt className="text-[10px] font-mono uppercase text-slate-400">Seuil D2 requis</dt>
                                  <dd className="font-mono font-bold text-[#00D7FF] tabular-nums mt-1">
                                    {paySummary.requiredDepositPercent}%
                                  </dd>
                                </div>
                                <div className="p-3.5">
                                  <dt className="text-[10px] font-mono uppercase text-slate-400">Montant référence</dt>
                                  <dd className="font-mono font-bold text-white tabular-nums mt-1">
                                    {paySummary.referenceAmount > 0 ? `${paySummary.referenceAmount} ${paySummary.currency}` : '—'}
                                  </dd>
                                </div>
                                <div className="p-3.5">
                                  <dt className="text-[10px] font-mono uppercase text-slate-400">Encaissé</dt>
                                  <dd className="font-mono font-bold text-emerald-300 tabular-nums mt-1">
                                    {paySummary.recordedPaymentTotal} {paySummary.currency}
                                  </dd>
                                </div>
                                <div className="p-3.5">
                                  <dt className="text-[10px] font-mono uppercase text-slate-400">Reste à payer</dt>
                                  <dd className="font-mono font-bold text-amber-300 tabular-nums mt-1">
                                    {paySummary.referenceAmount > 0 ? `${paySummary.remainingAmount} ${paySummary.currency}` : '—'}
                                  </dd>
                                </div>
                              </dl>
                            );
                          })()}

                          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 flex items-center justify-between">
                              <dt className="text-slate-400">Réf. devis</dt>
                              <dd className="font-mono font-bold text-white">{selectedOrder.quoteReference || '—'}</dd>
                            </div>
                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 flex items-center justify-between">
                              <dt className="text-slate-400">Constat validé</dt>
                              <dd className="font-bold text-white">{selectedOrder.constatValidated ? 'Oui' : 'Non'}</dd>
                            </div>
                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 flex items-center justify-between">
                              <dt className="text-slate-400">Devis accepté</dt>
                              <dd className="font-bold text-white">{selectedOrder.quoteAccepted ? 'Oui' : 'Non'}</dd>
                            </div>
                          </dl>

                          <div>
                            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                              Historique des encaissements ({(selectedOrder.paymentHistory || []).length})
                            </div>
                            {selectedOrder.paymentHistory && selectedOrder.paymentHistory.length > 0 ? (
                              <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                                {selectedOrder.paymentHistory.map((p) => (
                                  <div key={p.id} className="px-4 py-2.5 flex flex-wrap justify-between gap-2 text-[11px]">
                                    <span className="text-slate-200">
                                      <strong className="font-mono text-emerald-300 tabular-nums">
                                        {p.amount} {p.currency}
                                      </strong>{' '}
                                      · {p.method || 'Paiement'}
                                      {p.reference ? ` (${p.reference})` : ''}
                                    </span>
                                    <span className="font-mono text-slate-400 tabular-nums">
                                      {p.date} {p.recordedByName ? `· ${p.recordedByName}` : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-slate-400">Aucun paiement enregistré pour le moment.</p>
                            )}
                          </div>
                        </div>
                      )}
                    </SectionCard>
                  )}

                  {/* SUB-TAB 4: PORTAIL CLIENT */}
                  {orderDetailTab === 'portal' && (
                    <div className="space-y-4">
                      {canManageAccess && (
                        <SectionCard
                          kicker="Accès sécurisé sans compte"
                          title="Lien & code secret client"
                          subtitle={`${window.location.origin}/musala/client?order=${selectedOrder.orderCode}`}
                          accent="sky"
                          action={
                            <StatusBadge tone={selectedOrder.activeAccessTokenHash ? 'success' : 'neutral'}>
                              {selectedOrder.activeAccessTokenHash ? 'Accès actif' : 'Aucun accès actif'}
                            </StatusBadge>
                          }
                        >
                          <div className="flex flex-wrap items-end gap-3 text-xs">
                            <div className="w-32">
                              <label className={ICDD_LABEL_CLASS}>Validité (jours)</label>
                              <input
                                type="number"
                                min={1}
                                max={365}
                                value={validityDays}
                                onChange={(e) => setValidityDays(Number(e.target.value) || 60)}
                                className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleIssueToken(selectedOrder)}
                              className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                            >
                              <RefreshCw className="w-4 h-4" />
                              <span>
                                {selectedOrder.activeAccessTokenHash
                                  ? 'Renouveler le code secret'
                                  : 'Générer lien & code secret'}
                              </span>
                            </button>
                            {selectedOrder.activeAccessTokenHash && (
                              <button
                                type="button"
                                onClick={() => handleRevokeToken(selectedOrder)}
                                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600/85 hover:bg-rose-600 text-white font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                              >
                                <Ban className="w-4 h-4" />
                                <span>Révoquer</span>
                              </button>
                            )}
                          </div>
                        </SectionCard>
                      )}

                      {canPublish && selectedOrder.activeAccessTokenHash && (
                        <SectionCard
                          kicker="Publication portail client"
                          title="Diffuser l’avancement (3 étapes)"
                          accent="sky"
                        >
                          <StepFormWizard
                            steps={[
                              { id: 'stages', label: 'Étapes' },
                              { id: 'media', label: 'Message & Photo' },
                              { id: 'publish', label: 'Publier' },
                            ]}
                            currentStep={pubStep}
                            onStepChange={setPubStep}
                            submitting={publishing}
                            submitLabel="Publier sur le portail client"
                            onSubmit={handlePublishUpdate}
                          >
                            {pubStep === 0 && (
                              <div className="space-y-3 text-xs">
                                {linkedProject ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {linkedProject.stages.map((st) => (
                                      <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => handleToggleStagePublished(st.id)}
                                        className={`min-h-[48px] p-3 rounded-2xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                          st.publishedToClient
                                            ? 'bg-emerald-950/35 border-emerald-400/40 text-emerald-100'
                                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="font-bold truncate">
                                            {st.order}. {st.name}
                                          </div>
                                          <div className="text-[10px] opacity-80">Interne : {st.status}</div>
                                        </div>
                                        <StatusBadge tone={st.publishedToClient ? 'success' : 'neutral'}>
                                          {st.publishedToClient ? 'Publiée' : 'Interne'}
                                        </StatusBadge>
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <AlertBanner tone="info">
                                    Pas encore convertie en projet technique. Passez à l’étape suivante pour publier un message ou une photo de suivi.
                                  </AlertBanner>
                                )}
                              </div>
                            )}

                            {pubStep === 1 && (
                              <div className="space-y-3 text-xs">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className={ICDD_LABEL_CLASS}>Titre du message</label>
                                    <input
                                      type="text"
                                      value={pubTitle}
                                      onChange={(e) => setPubTitle(e.target.value)}
                                      placeholder="Ex. Démarrage des travaux"
                                      className={ICDD_INPUT_CLASS}
                                    />
                                  </div>
                                  <div>
                                    <label className={ICDD_LABEL_CLASS}>Catégorie</label>
                                    <select
                                      value={pubType}
                                      onChange={(e) => setPubType(e.target.value as PublishedClientMessage['type'])}
                                      className={ICDD_SELECT_CLASS}
                                    >
                                      <option value="update">Mise à jour d’avancement</option>
                                      <option value="constat">Information constat</option>
                                      <option value="planning">Changement de planning</option>
                                      <option value="attention">Point nécessitant attention</option>
                                    </select>
                                  </div>
                                </div>
                                <div>
                                  <label className={ICDD_LABEL_CLASS}>Message pour le client</label>
                                  <textarea
                                    rows={3}
                                    value={pubBody}
                                    onChange={(e) => setPubBody(e.target.value)}
                                    placeholder="Message clair pour le client..."
                                    className={ICDD_TEXTAREA_CLASS}
                                  />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className={ICDD_LABEL_CLASS}>URL photo (optionnel)</label>
                                    <input
                                      type="url"
                                      value={pubPhotoUrl}
                                      onChange={(e) => setPubPhotoUrl(e.target.value)}
                                      placeholder="https://..."
                                      className={ICDD_INPUT_CLASS}
                                    />
                                  </div>
                                  <div>
                                    <label className={ICDD_LABEL_CLASS}>Légende photo</label>
                                    <input
                                      type="text"
                                      value={pubPhotoTitle}
                                      onChange={(e) => setPubPhotoTitle(e.target.value)}
                                      placeholder="Ex. Finition mur principal"
                                      className={ICDD_INPUT_CLASS}
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {pubStep === 2 && (
                              <div className="space-y-4 text-xs">
                                <label className="min-h-[48px] p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-3 text-slate-200 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={pubShowFinancials}
                                    onChange={(e) => setPubShowFinancials(e.target.checked)}
                                    className="accent-[#00D7FF]"
                                  />
                                  <span>Afficher les montants autorisés (devis, acomptes, solde) sur la page client</span>
                                </label>
                                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                                  <div className="px-4 py-2.5 flex justify-between gap-2">
                                    <dt className="text-slate-400">Commande</dt>
                                    <dd className="font-semibold text-white">
                                      {selectedOrder.orderCode} · {selectedOrder.clientName}
                                    </dd>
                                  </div>
                                  <div className="px-4 py-2.5 flex justify-between gap-2">
                                    <dt className="text-slate-400">Étapes visibles</dt>
                                    <dd className="font-mono text-[#00D7FF] tabular-nums">
                                      {linkedProject ? linkedProject.stages.filter((s) => s.publishedToClient).length : 0}
                                    </dd>
                                  </div>
                                </dl>
                              </div>
                            )}
                          </StepFormWizard>
                        </SectionCard>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODALS (ALL MULTI-FIELD FORMS IN CLEAN STEP WIZARDS)                */}
      {/* =================================================================== */}

      {/* CREATE ORDER MODAL (3-STEP WIZARD) */}
      {isCreateOpen && (
        <ModalShell
          kicker="Nouvelle demande · Réception client"
          title="Enregistrer une commande client"
          subtitle="Formulaire rapide en 3 étapes."
          onClose={closeCreateModal}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'client', label: 'Client' },
              { id: 'site', label: 'Chantier' },
              { id: 'details', label: 'Besoin' },
            ]}
            currentStep={createStep}
            onStepChange={setCreateStep}
            canProceed={createCanProceed}
            validationMessage={createValidationMessage}
            submitting={creatingOrder}
            submitLabel="Créer la commande"
            onSubmit={handleCreateOrder}
            onCancel={closeCreateModal}
          >
            {createStep === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Nom complet du client *</label>
                  <input
                    required
                    placeholder="Ex. M. Jean Mukendi"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Téléphone / WhatsApp</label>
                  <input
                    placeholder="+243 ..."
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Email (Gmail)</label>
                  <input
                    type="email"
                    placeholder="client@gmail.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Canal préféré</label>
                  <select
                    value={preferredContact}
                    onChange={(e) => setPreferredContact(e.target.value as PreferredContactChannel)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="phone">Téléphone</option>
                    <option value="email">Email</option>
                    <option value="other">Autre canal</option>
                  </select>
                </div>
              </div>
            )}

            {createStep === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className={ICDD_LABEL_CLASS}>Commune / Adresse du chantier *</label>
                  <input
                    placeholder="Ex. Gombe, Avenue..."
                    value={siteLocation}
                    onChange={(e) => setSiteLocation(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Type de prestation *</label>
                  <input
                    placeholder="Décoration & Aménagement"
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Espace (Salon, Bureau...)</label>
                  <input
                    placeholder="Salon, Appartement..."
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}

            {createStep === 2 && (
              <div className="space-y-3 text-xs">
                {canFinancials && (
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Estimation initiale (USD, optionnel)</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Ex. 2500"
                      value={estimatedAmount}
                      onChange={(e) => setEstimatedAmount(e.target.value)}
                      className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                )}
                <div>
                  <label className={ICDD_LABEL_CLASS}>Description du besoin</label>
                  <textarea
                    rows={3}
                    placeholder="Dimensions, finitions demandées, délais..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Client</dt>
                    <dd className="font-semibold text-white">
                      {clientName} · {clientPhone || clientEmail}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Prestation</dt>
                    <dd className="text-slate-200">
                      {serviceType} ({category}) · {siteLocation}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* PROPOSE CONSTAT MODAL (2-STEP WIZARD) */}
      {isConstatOpen && selectedOrder && (
        <ModalShell
          kicker={`Constat D1 · ${selectedOrder.orderCode}`}
          title="Proposer une visite de constat"
          subtitle="Créneaux autorisés : Mardi, Jeudi ou Samedi."
          onClose={() => setIsConstatOpen(false)}
          maxWidth="md"
        >
          <StepFormWizard
            steps={[
              { id: 'slot', label: 'Créneau' },
              { id: 'brief', label: 'Brief & Envoi' },
            ]}
            currentStep={constatStep}
            onStepChange={setConstatStep}
            canProceed={Boolean(constatDate && constatTime)}
            submitting={submittingConstat}
            submitLabel="Envoyer au PM"
            onSubmit={handleScheduleConstat}
            onCancel={() => setIsConstatOpen(false)}
          >
            {constatStep === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Jour de visite</label>
                  <select
                    value={constatDate}
                    onChange={(e) => setConstatDate(e.target.value)}
                    className={ICDD_SELECT_CLASS}
                  >
                    {upcomingDates.map((d) => (
                      <option key={d.date} value={d.date}>
                        {d.dayLabel} {d.date}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Heure souhaitée</label>
                  <input
                    type="time"
                    value={constatTime}
                    onChange={(e) => setConstatTime(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}
            {constatStep === 1 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Brief technique pour le technicien</label>
                  <textarea
                    rows={3}
                    value={constatNotes}
                    onChange={(e) => setConstatNotes(e.target.value)}
                    placeholder="Dimensions à mesurer, accès, points à vérifier..."
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-slate-300 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#00D7FF] shrink-0" />
                  <span>
                    Visite proposée : <strong className="text-white">{getConstatDayLabel(constatDate)} {constatDate} à {constatTime}</strong>
                  </span>
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* COMMERCIAL TERMS MODAL (2-STEP WIZARD) */}
      {isCommercialOpen && selectedOrder && canFinancials && (
        <ModalShell
          kicker={`Dossier commercial · ${selectedOrder.orderCode}`}
          title="Mettre à jour devis & validations"
          onClose={() => setIsCommercialOpen(false)}
          maxWidth="md"
        >
          <StepFormWizard
            steps={[
              { id: 'amounts', label: 'Montants' },
              { id: 'checks', label: 'Validations' },
            ]}
            currentStep={commercialStep}
            onStepChange={setCommercialStep}
            submitting={savingCommercial}
            submitLabel="Enregistrer"
            onSubmit={handleSaveCommercialReadiness}
            onCancel={() => setIsCommercialOpen(false)}
          >
            {commercialStep === 0 && (
              <div className="space-y-3 text-xs">
                {quoteTermsLocked && (
                  <AlertBanner tone="warning">
                    Devis accepté verrouillé ({selectedOrder.acceptedAmount} {selectedOrder.currency || 'USD'}).
                  </AlertBanner>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Référence devis</label>
                    <input
                      type="text"
                      value={quoteRefDraft}
                      onChange={(e) => setQuoteRefDraft(e.target.value)}
                      placeholder="ICDD-D-2026-..."
                      className={`${ICDD_INPUT_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Estimé ({selectedOrder.currency || 'USD'})</label>
                    <input
                      type="number"
                      min={0}
                      value={estimatedDraft}
                      onChange={(e) => setEstimatedDraft(e.target.value)}
                      className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={ICDD_LABEL_CLASS}>
                      Montant devis accepté {quoteTermsLocked ? '· Verrouillé' : ''}
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={quoteTermsLocked}
                      value={acceptedDraft}
                      onChange={(e) => setAcceptedDraft(e.target.value)}
                      className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>
            )}
            {commercialStep === 1 && (
              <div className="space-y-2.5 text-xs">
                <label className="min-h-[44px] p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={constatValidatedDraft}
                    onChange={(e) => setConstatValidatedDraft(e.target.checked)}
                    className="accent-[#00D7FF]"
                  />
                  <span className="text-slate-200 font-semibold">Constat terrain validé</span>
                </label>
                <label className="min-h-[44px] p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={quoteTermsLocked}
                    checked={quoteAcceptedDraft}
                    onChange={(e) => setQuoteAcceptedDraft(e.target.checked)}
                    className="accent-[#00D7FF] disabled:opacity-60"
                  />
                  <span className="text-slate-200 font-semibold">Devis accepté par le client</span>
                </label>
                <label className="min-h-[44px] p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={depositPaidDraft}
                    onChange={(e) => setDepositPaidDraft(e.target.checked)}
                    className="accent-[#00D7FF]"
                  />
                  <span className="text-slate-200 font-semibold">Acompte confirmé</span>
                </label>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* PAYMENT RECORDING MODAL (2-STEP WIZARD) */}
      {isPaymentOpen && selectedOrder && canFinancials && (
        <ModalShell
          kicker={`Encaissement · ${selectedOrder.orderCode}`}
          title="Enregistrer un paiement client"
          onClose={() => setIsPaymentOpen(false)}
          maxWidth="md"
        >
          <StepFormWizard
            steps={[
              { id: 'amount', label: 'Montant' },
              { id: 'ref', label: 'Référence' },
            ]}
            currentStep={paymentStep}
            onStepChange={setPaymentStep}
            canProceed={paymentStep === 0 ? Number(payAmount) > 0 : true}
            validationMessage={
              paymentStep === 0 && (!payAmount || Number(payAmount) <= 0)
                ? 'Saisissez un montant positif.'
                : null
            }
            submitting={recordingPayment}
            submitLabel="Valider l’encaissement"
            onSubmit={handleRecordPayment}
            onCancel={() => setIsPaymentOpen(false)}
          >
            {paymentStep === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Montant ({selectedOrder.currency || 'USD'}) *</label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    placeholder="Ex. 1000"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Mode de paiement</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className={ICDD_SELECT_CLASS}
                  >
                    <option value="Mobile Money">Mobile Money</option>
                    <option value="Cash">Espèces / Caisse</option>
                    <option value="Virement">Virement bancaire</option>
                    <option value="Autre">Autre</option>
                  </select>
                </div>
              </div>
            )}
            {paymentStep === 1 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={ICDD_LABEL_CLASS}>Référence reçu (optionnel)</label>
                  <input
                    type="text"
                    placeholder="Ex. REC-2026-..."
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    className={`${ICDD_INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Note interne (optionnel)</label>
                  <input
                    type="text"
                    placeholder="Précision..."
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}

      {/* REQUEST ORDER DELETION MODAL */}
      {deletionModalOrder && (
        <ModalShell
          kicker={`Demande au Project Manager · ${deletionModalOrder.orderCode}`}
          title="Demander l’autorisation de suppression"
          subtitle={`Commande de ${deletionModalOrder.clientName}`}
          onClose={() => setDeletionModalOrder(null)}
          maxWidth="md"
        >
          <form onSubmit={handleRequestDeletionSubmit} className="space-y-4 text-xs">
            <AlertBanner tone="info">
              Cette commande ne sera pas supprimée immédiatement. Le Project Manager recevra votre motif et devra valider l’autorisation.
            </AlertBanner>
            <div>
              <label className={ICDD_LABEL_CLASS}>Motif de suppression *</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={deletionReasonDraft}
                onChange={(e) => setDeletionReasonDraft(e.target.value)}
                placeholder="Ex. Commande créée en double ou demande annulée par le client..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setDeletionModalOrder(null)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.06] text-slate-300 font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingDeletionReq || deletionReasonDraft.trim().length < 5}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white font-bold cursor-pointer"
              >
                {submittingDeletionReq ? 'Envoi...' : 'Envoyer au PM'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CONFIRM FINAL DELETION MODAL */}
      <ConfirmModal
        isOpen={Boolean(confirmDeleteOrder)}
        title="Supprimer définitivement la commande"
        itemName={
          confirmDeleteOrder
            ? `${confirmDeleteOrder.orderCode} — ${confirmDeleteOrder.clientName}`
            : undefined
        }
        message="Le Project Manager a autorisé cette suppression. L’action supprimera définitivement la commande et révoquera son lien client."
        confirmLabel="Supprimer définitivement"
        severity="danger"
        onCancel={() => setConfirmDeleteOrder(null)}
        onConfirm={async () => {
          if (!confirmDeleteOrder) return;
          const code = confirmDeleteOrder.orderCode;
          await deleteAuthorizedOrder(confirmDeleteOrder);
          if (selectedOrderId === confirmDeleteOrder.id) setSelectedOrderId('');
          onNotify(`Commande ${code} supprimée définitivement.`);
        }}
      />

      {/* WORKER AVAILABILITY MODAL */}
      {showWorkerAvailability && (
        <ModalShell
          kicker="Consultation seule · Affectation par le PM"
          title="Techniciens & disponibilités ICDD"
          subtitle={`${availableWorkersCount} disponible(s) sur ${activeWorkersCount} actif(s)`}
          onClose={() => setShowWorkerAvailability(false)}
          maxWidth="2xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {workers
              .filter((w) => w.status === 'active')
              .map((w) => {
                const avail = w.availability || 'available';
                return (
                  <div
                    key={w.id}
                    className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">{w.fullName}</span>
                      <StatusBadge
                        tone={avail === 'available' ? 'success' : avail === 'busy' ? 'warning' : 'danger'}
                      >
                        {WORKER_AVAILABILITY_LABELS[avail]}
                      </StatusBadge>
                    </div>
                    <div className="text-[11px] text-sky-300">
                      {w.primaryTradeName || w.functionTitle}
                      {w.specialty ? ` · ${w.specialty}` : ''}
                    </div>
                  </div>
                );
              })}
          </div>
        </ModalShell>
      )}
    </div>
  );
};
