import React, { useState } from 'react';
import {
  ClipboardList,
  Plus,
  Calendar,
  KeyRound,
  Send,
  Copy,
  RefreshCw,
  Ban,
  Eye,
  CheckCircle2,
  MapPin,
  Phone,
  Lock,
  Users,
  AlertCircle,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  EligibleReviewTarget,
  MusalaClientView,
  MusalaOrder,
  MusalaOrderStatus,
  PreferredContactChannel,
  PublishedClientMessage,
} from '../../types/musala';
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
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
} from '../shared/ui';

interface CustomerManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const CustomerManagerWorkspace: React.FC<CustomerManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, hasPermission, isPrimaryOwner, isDG } = useAuth();
  const canFinancials = hasPermission('orders.financials');
  const canPublish = hasPermission('client_portal.publish');
  const canManageAccess = hasPermission('client_portal.manage');
  const canOverrideLockedTerms = isPrimaryOwner || isDG;

  const {
    orders,
    loading,
    saveOrder,
    recordAppendOnlyOrderPayment,
    issueClientAccessToken,
    revokeClientAccessToken,
    publishToClientView,
  } = useMusalaOrders(true);
  const { projects, saveProject } = useMusalaProjects(true);
  const { assignments } = useMusalaAssignments(true);
  const { constats, proposeConstat } = useMusalaConstats(true);
  const { workers } = useMusalaWorkers(true);
  const { settings } = useMusalaSettings(true);
  const [showWorkerAvailability, setShowWorkerAvailability] = useState(false);

  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState(0);
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Create order form
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [siteLocation, setSiteLocation] = useState('');
  const [preferredContact, setPreferredContact] = useState<PreferredContactChannel>('whatsapp');
  const [serviceType, setServiceType] = useState('Décoration & Aménagement');
  const [category, setCategory] = useState('Appartement');
  const [description, setDescription] = useState('');
  const [estimatedAmount, setEstimatedAmount] = useState('');

  // Constat proposal form (Decision D1: CM proposes Mardi / Jeudi / Samedi + technical brief; PM assigns technician)
  const upcomingDates = getNextConstatDates(12);
  const [constatDate, setConstatDate] = useState(upcomingDates[0]?.date || '');
  const [constatTime, setConstatTime] = useState('10:00');
  const [constatNotes, setConstatNotes] = useState('');

  // Commercial & readiness inline edits for selectedOrder
  const [quoteRefDraft, setQuoteRefDraft] = useState('');
  const [estimatedDraft, setEstimatedDraft] = useState('');
  const [acceptedDraft, setAcceptedDraft] = useState('');
  const [depositDraft, setDepositDraft] = useState('');
  const [quoteAcceptedDraft, setQuoteAcceptedDraft] = useState(false);
  const [depositPaidDraft, setDepositPaidDraft] = useState(false);
  const [constatValidatedDraft, setConstatValidatedDraft] = useState(false);
  const [savingCommercial, setSavingCommercial] = useState(false);

  // Structured payment recording form (Decision D2 / D3)
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Mobile Money');
  const [payReference, setPayReference] = useState('');
  const [payNote, setPayNote] = useState('');
  const [recordingPayment, setRecordingPayment] = useState(false);

  // Token issuance state (shown ONCE in plaintext)
  const [validityDays, setValidityDays] = useState<number>(60);
  const [issuedTokenBanner, setIssuedTokenBanner] = useState<{
    orderCode: string;
    token: string;
    url: string;
  } | null>(null);

  // Publish to client portal form (3-step wizard)
  const [pubStep, setPubStep] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubBody, setPubBody] = useState('');
  const [pubType, setPubType] = useState<PublishedClientMessage['type']>('update');
  const [pubPhotoUrl, setPubPhotoUrl] = useState('');
  const [pubPhotoTitle, setPubPhotoTitle] = useState('');
  const [pubShowFinancials, setPubShowFinancials] = useState(false);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0] || null;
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

  const closeCreateModal = () => {
    setIsCreateOpen(false);
    setCreateStep(0);
  };

  const handleCreateOrder = async () => {
    if (!user || !clientName.trim() || !clientPhone.trim()) return;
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
        ownerName: userProfile?.displayName || user.displayName || user.email || 'Responsable Client',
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
            author: userProfile?.displayName || 'Responsable Client',
            note: `Demande reçue via ${preferredContact}.`,
          },
        ],
      };
      const id = await saveOrder(newOrder, 'order.create');
      setSelectedOrderId(id);
      setClientName('');
      setClientPhone('');
      setClientEmail('');
      setSiteLocation('');
      setDescription('');
      setEstimatedAmount('');
      closeCreateModal();
      onNotify(`Commande ${code} créée avec succès.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création de la commande.');
    } finally {
      setCreatingOrder(false);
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

  const handleScheduleConstat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const dayLabel = getConstatDayLabel(constatDate);
    if (!dayLabel) {
      onNotify('Les constats terrain sont autorisés uniquement le Mardi, le Jeudi ou le Samedi.');
      return;
    }
    try {
      await proposeConstat({
        order: selectedOrder,
        proposedDate: constatDate,
        timeSlot: constatTime,
        technicalBrief: constatNotes.trim() || selectedOrder.description || selectedOrder.serviceType,
      });
      setConstatNotes('');
      onNotify(
        `Proposition de constat (${dayLabel} ${constatDate} à ${constatTime}) transmise au Project Manager pour affectation du technicien.`
      );
    } catch (err) {
      console.error(err);
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la proposition du constat.');
    }
  };

  const handleSaveCommercialReadiness = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onNotify(`Suivi commercial & préparation mis à jour pour ${selectedOrder.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify(
        err instanceof Error ? err.message : 'Erreur lors de la mise à jour commerciale.'
      );
    } finally {
      setSavingCommercial(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onNotify(
        `Paiement de ${res.entry.amount} ${res.entry.currency} enregistré (${
          res.summary.depositThresholdMet
            ? 'seuil acompte atteint'
            : `total ${res.nextTotal}/${res.summary.requiredDepositAmount} ${res.entry.currency}`
        }).`
      );
    } catch (err) {
      console.error(err);
      onNotify(
        err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du paiement.'
      );
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleIssueToken = async (order: MusalaOrder) => {
    try {
      const issuer = userProfile?.displayName || user?.displayName || 'ICDD';
      const { token } = await issueClientAccessToken(order, validityDays, issuer);
      const url = `${window.location.origin}/musala/client?order=${encodeURIComponent(order.orderCode)}`;
      setIssuedTokenBanner({ orderCode: order.orderCode, token, url });
      onNotify(`Nouvel accès secret généré pour ${order.orderCode}. Transmettez le lien et le code séparément.`);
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
          author: userProfile?.displayName || 'Responsable Client ICDD',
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
            publishedBy: !s.publishedToClient ? userProfile?.displayName || 'Responsable Client' : undefined,
          }
        : s
    );
    try {
      await saveProject({ ...linkedProject, stages: updatedStages });
      onNotify('Visibilité client de l’étape mise à jour. Publiez sur le portail pour synchroniser.');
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
  const readyOrConvertedCount = orders.filter(
    (o) => o.status === 'ready_for_project' || o.status === 'converted_to_project'
  ).length;

  const createCanProceed =
    createStep === 0
      ? Boolean(clientName.trim() && clientPhone.trim())
      : createStep === 1
        ? Boolean(siteLocation.trim() || serviceType.trim())
        : true;

  const createValidationMessage =
    createStep === 0 && (!clientName.trim() || !clientPhone.trim())
      ? 'Indiquez le nom complet et le numéro de téléphone / WhatsApp du client.'
      : null;

  return (
    <div className="space-y-6">
      {/* 01 · CM WORKFLOW OVERVIEW */}
      <SectionCard
        kicker="01 · Bureau Commercial · Circuit client"
        title="Prise de commande, constats & suivi portail"
        subtitle="De la demande initiale jusqu’à la publication client. La conversion en projet et le pilotage technique relèvent du Project Manager."
        accent="sky"
        action={<StatusBadge tone="accent">Constats : Mar · Jeu · Sam</StatusBadge>}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/10 -mx-2">
          <div className="px-3 py-2 flex items-start gap-3">
            <span className="font-mono text-xs font-extrabold text-[#00D7FF] tabular-nums pt-0.5">01</span>
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-white">Réception & complétude</div>
              <p className="text-[11px] text-slate-400 mt-0.5">Client, besoin technique, localisation & canal préféré</p>
            </div>
          </div>
          <div className="px-3 py-2 flex items-start gap-3">
            <span className="font-mono text-xs font-extrabold text-[#00D7FF] tabular-nums pt-0.5">02</span>
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-white">Constat D1 (Mar · Jeu · Sam)</div>
              <p className="text-[11px] text-slate-400 mt-0.5">Proposition de créneau & prise de mesures terrain</p>
            </div>
          </div>
          <div className="px-3 py-2 flex items-start gap-3">
            <span className="font-mono text-xs font-extrabold text-[#00D7FF] tabular-nums pt-0.5">03</span>
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-white">Devis, paiements & portail</div>
              <p className="text-[11px] text-slate-400 mt-0.5">Encaissements tracés, code secret & suivi client</p>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* CM METRICS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          accent="sky"
          label="Commandes suivies"
          value={orders.length}
          hint={`${readyOrConvertedCount} prête(s) ou en projet`}
          icon={<ClipboardList className="w-4 h-4" />}
        />
        <StatCard
          accent="sky"
          label="Constats ouverts"
          value={openConstatsCount}
          hint="Jours autorisés : Mar · Jeu · Sam"
          icon={<Calendar className="w-4 h-4" />}
        />
        <StatCard
          accent="sky"
          label="Techniciens disponibles"
          value={`${availableWorkersCount} / ${activeWorkersCount}`}
          hint="Consultation des disponibilités"
          icon={<Users className="w-4 h-4" />}
        />
      </div>

      {/* HEADER ACTIONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white tracking-tight">
            Commandes, Constats & Portail Client ({orders.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Sélectionnez une commande pour planifier son constat, enregistrer les paiements ou publier le suivi client.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowWorkerAvailability((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-950/80 hover:bg-slate-900 text-slate-200 text-xs font-bold border border-white/15 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Users className="w-4 h-4 text-[#00D7FF]" />
            <span>
              {showWorkerAvailability
                ? 'Masquer disponibilités'
                : `Disponibilités (${activeWorkersCount})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateStep(0);
              setIsCreateOpen(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-extrabold border border-[#00D7FF]/35 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_10px_25px_rgba(0,94,166,0.35)]"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle Commande</span>
          </button>
        </div>
      </div>

      {/* READ-ONLY WORKER AVAILABILITY */}
      {showWorkerAvailability && (
        <SectionCard
          kicker="Consultation seule · Affectation par le PM"
          title="Techniciens & disponibilités ICDD"
          accent="sky"
          action={<StatusBadge tone="info">{availableWorkersCount} disponible(s)</StatusBadge>}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto custom-scrollbar text-xs">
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
                    {(w.verifiedSkills?.length || w.skills?.length) ? (
                      <div className="text-[10px] text-slate-400 truncate">
                        Compétences : {(w.verifiedSkills?.length ? w.verifiedSkills : w.skills).join(', ')}
                      </div>
                    ) : null}
                  </div>
                );
              })}
          </div>
        </SectionCard>
      )}

      {/* ONE-TIME PLAINTEXT TOKEN BANNER */}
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
              Seule l’empreinte SHA-256 est stockée en base. Transmettez ce lien et ce code séparément au client :
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-slate-950/90 border border-white/15 flex items-center justify-between gap-2">
                <span className="font-mono text-sky-200 truncate">{issuedTokenBanner.token}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(issuedTokenBanner.token);
                    onNotify('Identifiant secret copié.');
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

      {/* MAIN MASTER-DETAIL GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT: ORDERS LIST */}
        <div className="space-y-2.5">
          {loading ? (
            <SectionCard>
              <p className="text-center text-xs text-slate-400 py-6">Chargement des commandes...</p>
            </SectionCard>
          ) : orders.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="w-5 h-5" />}
              title="Aucune commande enregistrée"
              description="Créez la première demande reçue par WhatsApp, téléphone ou email."
            />
          ) : (
            orders.map((ord) => {
              const isSelected = selectedOrder?.id === ord.id;
              return (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => setSelectedOrderId(ord.id)}
                  className={`w-full text-left p-4 rounded-[20px] border transition-all cursor-pointer space-y-1.5 min-h-[44px] ${
                    isSelected
                      ? 'bg-[#005EA6]/25 border-[#00D7FF]/55 shadow-[0_10px_28px_rgba(0,94,166,0.25)]'
                      : 'bg-slate-950/75 border-white/12 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#00D7FF] tabular-nums">{ord.orderCode}</span>
                    <StatusBadge tone={ord.activeAccessTokenHash ? 'success' : 'neutral'}>
                      {ORDER_STATUS_LABELS[ord.status]}
                    </StatusBadge>
                  </div>
                  <div className="font-display text-sm font-bold text-white truncate">{ord.clientName}</div>
                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0" /> {ord.siteLocation}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Phone className="w-3 h-3 shrink-0" /> {ord.clientPhone}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* RIGHT: SELECTED ORDER DETAIL */}
        <div className="lg:col-span-2 space-y-5">
          {!selectedOrder ? (
            <EmptyState
              icon={<ClipboardList className="w-5 h-5" />}
              title="Sélectionnez une commande"
              description="Gérez son constat technique, son dossier commercial, son lien secret et la publication vers le portail client."
            />
          ) : (
            <>
              {/* 02 · HEADER & COMMERCIAL STATUS */}
              <SectionCard
                kicker={`02 · Dossier commande · ${selectedOrder.orderCode}`}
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
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                }
              >
                <div className="space-y-4 text-xs">
                  {selectedOrder.description && (
                    <p className="text-slate-300 leading-relaxed bg-white/[0.03] p-3.5 rounded-2xl border border-white/10">
                      {selectedOrder.description}
                    </p>
                  )}

                  {commercialCompleteness && (
                    <AlertBanner
                      tone={commercialCompleteness.complete ? 'success' : 'warning'}
                      action={
                        <StatusBadge tone={commercialCompleteness.complete ? 'success' : 'warning'}>
                          {commercialCompleteness.complete ? 'Prêt pour devis' : 'Incomplet'}
                        </StatusBadge>
                      }
                    >
                      <strong>Complétude commerciale avant devis :</strong>{' '}
                      {commercialCompleteness.complete
                        ? 'Dossier complet (coordonnées, besoin et constat D1 enregistrés).'
                        : `Éléments manquants : ${commercialCompleteness.missingItems.join(', ')}.`}
                    </AlertBanner>
                  )}

                  {canFinancials ? (
                    <>
                      {(() => {
                        const paySummary = computeOrderPaymentSummary(
                          selectedOrder,
                          settings.defaultDepositPercent ?? 50
                        );
                        return (
                          <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
                            <div className="p-3">
                              <dt className="text-[10px] font-mono uppercase text-slate-400">Seuil D2 requis</dt>
                              <dd className="font-mono font-bold text-[#00D7FF] tabular-nums mt-0.5">
                                {paySummary.requiredDepositPercent}%
                              </dd>
                            </div>
                            <div className="p-3">
                              <dt className="text-[10px] font-mono uppercase text-slate-400">Montant référence</dt>
                              <dd className="font-mono font-bold text-white tabular-nums mt-0.5">
                                {paySummary.referenceAmount > 0 ? `${paySummary.referenceAmount} ${paySummary.currency}` : '—'}
                              </dd>
                            </div>
                            <div className="p-3">
                              <dt className="text-[10px] font-mono uppercase text-slate-400">Encaissé</dt>
                              <dd className="font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                                {paySummary.recordedPaymentTotal} {paySummary.currency}
                              </dd>
                            </div>
                            <div className="p-3">
                              <dt className="text-[10px] font-mono uppercase text-slate-400">Reste à payer</dt>
                              <dd className="font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                                {paySummary.referenceAmount > 0 ? `${paySummary.remainingAmount} ${paySummary.currency}` : '—'}
                              </dd>
                            </div>
                          </dl>
                        );
                      })()}

                      {quoteTermsLocked && (
                        <AlertBanner tone="warning">
                          Devis accepté et verrouillé ({selectedOrder.acceptedAmount} {selectedOrder.currency || 'USD'}). Seuls le DG ou le Propriétaire peuvent réviser le montant accepté ; utilisez le formulaire d’encaissement ci-dessous pour enregistrer de nouveaux paiements traçables.
                        </AlertBanner>
                      )}

                      <form onSubmit={handleSaveCommercialReadiness} className="space-y-3 pt-3 border-t border-white/10">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className={ICDD_LABEL_CLASS}>Réf. devis</label>
                            <input
                              type="text"
                              value={quoteRefDraft}
                              onChange={(e) => setQuoteRefDraft(e.target.value)}
                              placeholder="DEV-2026-..."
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
                          <div>
                            <label className={ICDD_LABEL_CLASS}>
                              Devis accepté {quoteTermsLocked ? '· Verrouillé' : ''}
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
                          <div>
                            <label className={ICDD_LABEL_CLASS}>
                              Total encaissé {canOverrideLockedTerms ? '' : '· Auto'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              disabled={!canOverrideLockedTerms}
                              value={depositDraft}
                              onChange={(e) => setDepositDraft(e.target.value)}
                              title={
                                canOverrideLockedTerms
                                  ? 'Autorité DG/Propriétaire'
                                  : 'Utilisez « + Enregistrer paiement » ci-dessous (paiements traçables non modifiables).'
                              }
                              className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
                            <label className="flex items-center gap-2 min-h-[36px] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={constatValidatedDraft}
                                onChange={(e) => setConstatValidatedDraft(e.target.checked)}
                                className="accent-[#00D7FF]"
                              />
                              <span>Constat validé</span>
                            </label>
                            <label className="flex items-center gap-2 min-h-[36px] cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={quoteTermsLocked}
                                checked={quoteAcceptedDraft}
                                onChange={(e) => setQuoteAcceptedDraft(e.target.checked)}
                                className="accent-[#00D7FF] disabled:opacity-60"
                              />
                              <span>Devis accepté</span>
                            </label>
                            <label className="flex items-center gap-2 min-h-[36px] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={depositPaidDraft}
                                onChange={(e) => setDepositPaidDraft(e.target.checked)}
                                className="accent-[#00D7FF]"
                              />
                              <span>Acompte confirmé</span>
                            </label>
                            <span className="font-mono text-[#00D7FF]">
                              Projet : {selectedOrder.convertedProjectCode || 'Non convertie'}
                            </span>
                          </div>
                          <button
                            type="submit"
                            disabled={savingCommercial}
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {savingCommercial ? 'Enregistrement...' : 'Mettre à jour commercial'}
                          </button>
                        </div>
                      </form>

                      {/* Structured payment recording (Decision D2 / D3) */}
                      <form onSubmit={handleRecordPayment} className="space-y-3 pt-4 border-t border-white/10">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display font-bold text-emerald-300">
                            Enregistrer un paiement / acompte client
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {(selectedOrder.paymentHistory || []).length} encaissement(s) tracé(s)
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <input
                            type="number"
                            min={1}
                            step="any"
                            required
                            placeholder={`Montant (${selectedOrder.currency || 'USD'}) *`}
                            value={payAmount}
                            onChange={(e) => setPayAmount(e.target.value)}
                            className={ICDD_INPUT_CLASS}
                          />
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
                          <input
                            type="text"
                            placeholder="Réf. reçu (optionnel)"
                            value={payReference}
                            onChange={(e) => setPayReference(e.target.value)}
                            className={`${ICDD_INPUT_CLASS} font-mono`}
                          />
                          <button
                            type="submit"
                            disabled={recordingPayment}
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {recordingPayment ? 'Ajout...' : '+ Enregistrer paiement'}
                          </button>
                        </div>
                        {selectedOrder.paymentHistory && selectedOrder.paymentHistory.length > 0 && (
                          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10 max-h-36 overflow-y-auto custom-scrollbar">
                            {selectedOrder.paymentHistory.map((p) => (
                              <div key={p.id} className="px-3.5 py-2 flex flex-wrap justify-between gap-2 text-[11px]">
                                <span className="text-slate-200">
                                  <strong className="font-mono text-emerald-300 tabular-nums">{p.amount} {p.currency}</strong> · {p.method || 'Paiement'}
                                  {p.reference ? ` (${p.reference})` : ''}
                                </span>
                                <span className="font-mono text-slate-400 tabular-nums">
                                  {p.date} {p.recordedByName ? `· ${p.recordedByName}` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </form>
                    </>
                  ) : (
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Données financières masquées (permission <code>orders.financials</code> requise).</span>
                    </div>
                  )}
                </div>
              </SectionCard>

              {/* 03 · SITE VISIT (CONSTAT) PROPOSAL — DECISION D1 */}
              <SectionCard
                kicker="03 · Constat terrain (D1)"
                title="Proposer une visite de constat"
                subtitle="Le Responsable Client propose le créneau (Mardi, Jeudi ou Samedi) et le brief technique ; le Project Manager sélectionne le technicien."
                accent="sky"
                action={<StatusBadge tone="info">PM affecte le technicien</StatusBadge>}
              >
                <form onSubmit={handleScheduleConstat} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={constatNotes}
                      onChange={(e) => setConstatNotes(e.target.value)}
                      placeholder="Brief technique pour le constat (dimensions à relever, accès, contraintes...)"
                      className={ICDD_INPUT_CLASS}
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Proposer au PM
                    </button>
                  </div>

                  {selectedOrderConstats.length > 0 && (
                    <div className="pt-3 space-y-2.5 border-t border-white/10">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00D7FF]">
                        Constats D1 suivis ({selectedOrderConstats.length})
                      </div>
                      <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                        {selectedOrderConstats.map((c) => (
                          <div key={c.id} className="p-3.5 space-y-1.5">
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
                            <div className="text-[11px] text-slate-300">
                              Technicien : <strong className="text-white">{c.assignedWorkerName || 'En attente d’affectation par le PM'}</strong>
                            </div>
                            {c.measurements && (
                              <div className="text-[11px] text-slate-200 bg-slate-950/70 p-2.5 rounded-xl border border-white/5">
                                <strong>Mesures :</strong> {c.measurements}
                              </div>
                            )}
                            {c.observations && (
                              <div className="text-[11px] text-slate-300 bg-slate-950/70 p-2.5 rounded-xl border border-white/5">
                                <strong>Observations :</strong> {c.observations}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedOrder.constatAppointments && selectedOrder.constatAppointments.length > 0 && (
                    <div className="pt-2 space-y-1.5 border-t border-white/10">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Historique des rendez-vous
                      </div>
                      <div className="divide-y divide-white/10 rounded-xl bg-white/[0.02] border border-white/10">
                        {selectedOrder.constatAppointments.map((a) => (
                          <div key={a.id} className="px-3 py-2 flex flex-wrap justify-between gap-2 text-[11px]">
                            <span className="text-white font-semibold">
                              {a.dayLabel} {a.date} à {a.timeSlot} {a.workerName ? `· ${a.workerName}` : ''}
                            </span>
                            <span className="font-mono text-[#00D7FF] font-bold uppercase">{a.status}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              </SectionCard>

              {/* 04 · SECRET TOKEN MANAGEMENT */}
              {canManageAccess && (
                <SectionCard
                  kicker="04 · Accès sécurisé sans compte"
                  title="Lien & code secret client"
                  subtitle={`Le client ouvre ${window.location.origin}/musala/client?order=${selectedOrder.orderCode} puis saisit son code secret.`}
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
                      <span>{selectedOrder.activeAccessTokenHash ? 'Renouveler le code secret' : 'Générer lien & code secret'}</span>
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

              {/* 05 · CONTROLLED PUBLICATION TO CLIENT PORTAL (3-STEP WIZARD) */}
              {canPublish && selectedOrder.activeAccessTokenHash && (
                <SectionCard
                  kicker="05 · Publication portail client"
                  title="Diffuser l’avancement au client"
                  subtitle="Seules les étapes autorisées et le message validé ci-dessous apparaissent sur la page client."
                  accent="sky"
                >
                  <StepFormWizard
                    steps={[
                      { id: 'stages', label: 'Étapes visibles' },
                      { id: 'media', label: 'Message & Photo' },
                      { id: 'publish', label: 'Options & Publier' },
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
                          <>
                            <p className="text-slate-300">
                              Cliquez sur les étapes du chantier <strong>{linkedProject.name}</strong> à rendre visibles côté client :
                            </p>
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
                                    <div className="font-bold truncate">{st.order}. {st.name}</div>
                                    <div className="text-[10px] opacity-80">Interne : {st.status}</div>
                                  </div>
                                  <StatusBadge tone={st.publishedToClient ? 'success' : 'neutral'}>
                                    {st.publishedToClient ? 'Publiée' : 'Interne'}
                                  </StatusBadge>
                                </button>
                              ))}
                            </div>
                          </>
                        ) : (
                          <AlertBanner tone="info">
                            Cette commande n’est pas encore convertie en projet technique. Vous pouvez tout de même publier un message ou une photo de suivi à l’étape suivante.
                          </AlertBanner>
                        )}
                      </div>
                    )}

                    {pubStep === 1 && (
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={ICDD_LABEL_CLASS}>Titre du message (optionnel)</label>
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
                          <label className={ICDD_LABEL_CLASS}>Commentaire destiné au client</label>
                          <textarea
                            rows={3}
                            value={pubBody}
                            onChange={(e) => setPubBody(e.target.value)}
                            placeholder="Message clair et rassurant pour le client..."
                            className={ICDD_TEXTAREA_CLASS}
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={ICDD_LABEL_CLASS}>URL photo autorisée (optionnel)</label>
                            <input
                              type="url"
                              value={pubPhotoUrl}
                              onChange={(e) => setPubPhotoUrl(e.target.value)}
                              placeholder="https://..."
                              className={ICDD_INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className={ICDD_LABEL_CLASS}>Légende de la photo</label>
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
                          <span>Inclure les montants commerciaux autorisés (devis, acomptes reçus, reste à payer)</span>
                        </label>
                        <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                          <div className="px-4 py-2.5 flex justify-between gap-2">
                            <dt className="text-slate-400">Commande / Client</dt>
                            <dd className="font-semibold text-white">{selectedOrder.orderCode} · {selectedOrder.clientName}</dd>
                          </div>
                          <div className="px-4 py-2.5 flex justify-between gap-2">
                            <dt className="text-slate-400">Étapes publiées</dt>
                            <dd className="font-mono text-[#00D7FF] tabular-nums">
                              {linkedProject ? linkedProject.stages.filter((s) => s.publishedToClient).length : 0}
                            </dd>
                          </div>
                          <div className="px-4 py-2.5 flex justify-between gap-2">
                            <dt className="text-slate-400">Nouveau message</dt>
                            <dd className="text-slate-200 truncate max-w-[60%]">{pubTitle.trim() || 'Aucun'}</dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </StepFormWizard>
                </SectionCard>
              )}
            </>
          )}
        </div>
      </div>

      {/* CREATE ORDER MODAL (3-STEP WIZARD) */}
      {isCreateOpen && (
        <ModalShell
          kicker="Nouvelle demande · Réception client"
          title="Enregistrer une commande client"
          subtitle="Renseignez les coordonnées, le lieu du chantier et le besoin initial."
          onClose={closeCreateModal}
          maxWidth="lg"
        >
          <StepFormWizard
            steps={[
              { id: 'client', label: 'Client & Contacts' },
              { id: 'site', label: 'Chantier & Prestation' },
              { id: 'details', label: 'Estimation & Besoin' },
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
                  <label className={ICDD_LABEL_CLASS}>Téléphone / WhatsApp *</label>
                  <input
                    required
                    placeholder="+243 ..."
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Email (si disponible)</label>
                  <input
                    type="email"
                    placeholder="client@exemple.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Canal de contact préféré</label>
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
                  <label className={ICDD_LABEL_CLASS}>Localisation du chantier *</label>
                  <input
                    placeholder="Ex. Gombe, Avenue..."
                    value={siteLocation}
                    onChange={(e) => setSiteLocation(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Type de service</label>
                  <input
                    placeholder="Décoration & Aménagement"
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className={ICDD_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={ICDD_LABEL_CLASS}>Catégorie (Salon, Cuisine...)</label>
                  <input
                    placeholder="Appartement, Bureau..."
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
                    <label className={ICDD_LABEL_CLASS}>Montant estimé initial (USD, optionnel)</label>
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
                  <label className={ICDD_LABEL_CLASS}>Description du besoin client</label>
                  <textarea
                    rows={4}
                    placeholder="Détails demandés, dimensions approximatives, délais souhaités..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={ICDD_TEXTAREA_CLASS}
                  />
                </div>
                <dl className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10">
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Client</dt>
                    <dd className="font-semibold text-white">{clientName} · {clientPhone}</dd>
                  </div>
                  <div className="px-3.5 py-2 flex justify-between gap-2">
                    <dt className="text-slate-400">Prestation</dt>
                    <dd className="text-slate-200">{serviceType} ({category}) · {siteLocation || 'Kinshasa'}</dd>
                  </div>
                </dl>
              </div>
            )}
          </StepFormWizard>
        </ModalShell>
      )}
    </div>
  );
};
