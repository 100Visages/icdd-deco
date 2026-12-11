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
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  EligibleReviewTarget,
  MusalaClientView,
  MusalaOrder,
  MusalaOrderPaymentEntry,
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
} from '../../utils/useMusala';
import { useMusalaSettings } from '../../utils/useAdminGovernance';
import { computeOrderPaymentSummary } from '../../utils/musalaCoreLogic';
import {
  CONSTAT_STATUS_LABELS,
  generateOrderCode,
  getConstatDayLabel,
  getNextConstatDates,
  ORDER_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import { AlertBanner, StatusBadge } from '../shared/ui';

interface CustomerManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const CustomerManagerWorkspace: React.FC<CustomerManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, hasPermission } = useAuth();
  const canFinancials = hasPermission('orders.financials');
  const canPublish = hasPermission('client_portal.publish');
  const canManageAccess = hasPermission('client_portal.manage');

  const {
    orders,
    loading,
    saveOrder,
    issueClientAccessToken,
    revokeClientAccessToken,
    publishToClientView,
  } = useMusalaOrders(true);
  const { projects, saveProject } = useMusalaProjects(true);
  const { assignments } = useMusalaAssignments(true);
  const { constats, proposeConstat } = useMusalaConstats(true);
  const { settings } = useMusalaSettings(true);

  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);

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

  // Publish to client portal form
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

  React.useEffect(() => {
    if (!selectedOrder) return;
    setQuoteRefDraft(selectedOrder.quoteReference || '');
    setEstimatedDraft(selectedOrder.estimatedAmount != null ? String(selectedOrder.estimatedAmount) : '');
    setAcceptedDraft(selectedOrder.acceptedAmount != null ? String(selectedOrder.acceptedAmount) : '');
    setDepositDraft(selectedOrder.depositAmount != null ? String(selectedOrder.depositAmount) : '');
    setQuoteAcceptedDraft(Boolean(selectedOrder.quoteAccepted));
    setDepositPaidDraft(Boolean(selectedOrder.depositPaid));
    setConstatValidatedDraft(Boolean(selectedOrder.constatValidated));
  }, [selectedOrder?.id, selectedOrder?.updatedAt]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !clientName.trim() || !clientPhone.trim()) return;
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
      setIsCreateOpen(false);
      onNotify(`Commande ${code} créée avec succès.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création de la commande.');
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
    setSavingCommercial(true);
    try {
      const nextOrder: MusalaOrder = {
        ...selectedOrder,
        quoteReference: quoteRefDraft.trim() || undefined,
        quoteAccepted: quoteAcceptedDraft,
        constatValidated: constatValidatedDraft,
        ...(canFinancials
          ? {
              estimatedAmount: estimatedDraft.trim() ? Number(estimatedDraft) : undefined,
              acceptedAmount: acceptedDraft.trim() ? Number(acceptedDraft) : undefined,
              depositAmount: depositDraft.trim() ? Number(depositDraft) : undefined,
              depositPaid: depositPaidDraft,
            }
          : {}),
      };
      await saveOrder(nextOrder, 'order.update_commercial_readiness');
      onNotify(`Suivi commercial & préparation mis à jour pour ${selectedOrder.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la mise à jour commerciale.');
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
      const todayIso = new Date().toISOString().split('T')[0];
      const actorName = userProfile?.displayName || user.displayName || 'Responsable Client';
      const entry: MusalaOrderPaymentEntry = {
        id: `pay_${Date.now()}`,
        date: todayIso,
        amount: numericAmount,
        currency: selectedOrder.currency || 'USD',
        method: payMethod.trim() || 'Autre',
        reference: payReference.trim() || undefined,
        recordedByUid: user.uid,
        recordedByName: actorName,
        note: payNote.trim() || undefined,
      };
      const nextHistory = [...(selectedOrder.paymentHistory || []), entry];
      const nextTotal = nextHistory.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      const summary = computeOrderPaymentSummary(
        { ...selectedOrder, paymentHistory: nextHistory, depositAmount: nextTotal },
        settings.defaultDepositPercent ?? 50
      );
      const nextOrder: MusalaOrder = {
        ...selectedOrder,
        paymentHistory: nextHistory,
        depositAmount: nextTotal,
        depositPaid: summary.depositThresholdMet,
        exchangeHistory: [
          ...(selectedOrder.exchangeHistory || []),
          {
            date: todayIso,
            author: actorName,
            note: `Paiement enregistré : ${numericAmount} ${entry.currency} (${entry.method}${entry.reference ? ` · réf ${entry.reference}` : ''}). Total encaissé : ${nextTotal} ${entry.currency}.`,
          },
        ],
      };
      await saveOrder(nextOrder, 'order.record_payment');
      setPayAmount('');
      setPayReference('');
      setPayNote('');
      onNotify(
        `Paiement de ${numericAmount} ${entry.currency} enregistré (${summary.depositThresholdMet ? 'seuil acompte atteint ✓' : `total ${nextTotal}/${summary.requiredDepositAmount} ${entry.currency}`}).`
      );
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de l’enregistrement du paiement.');
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleIssueToken = async (order: MusalaOrder) => {
    try {
      const issuer = userProfile?.displayName || user?.displayName || 'ICDD';
      const { token } = await issueClientAccessToken(order, validityDays, issuer);
      // Do NOT embed plaintext secret token in URL query string (prevents browser history/log leakage)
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

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder?.activeAccessTokenHash) {
      onNotify("Générez d'abord un lien d'accès secret pour cette commande.");
      return;
    }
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

      // Only stages explicitly marked publishedToClient are exposed!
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

      // Eligible AFTER_MISSION review targets: ONLY validated/closed missions on this project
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
                quoteReference: selectedOrder.quoteReference,
                acceptedAmount: selectedOrder.acceptedAmount ?? selectedOrder.estimatedAmount,
                depositAmount: selectedOrder.depositAmount,
                depositPaid: selectedOrder.depositPaid,
                currency: selectedOrder.currency || 'USD',
              }
            : { showToClient: false, currency: selectedOrder.currency || 'USD' },
          stagesSummary: publishedStages,
          approvedMediaUrls,
          messages,
          deliveryInfo: {
            location: selectedOrder.siteLocation,
            targetDate: linkedProject?.targetEndDate || 'À confirmer',
          },
          eligibleReviews,
        },
        selectedOrder.orderCode
      );

      setPubTitle('');
      setPubBody('');
      setPubPhotoUrl('');
      setPubPhotoTitle('');
      onNotify(`Portail client mis à jour pour ${selectedOrder.orderCode}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la publication vers le portail client.');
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
      onNotify('Visibilité client de l’étape mise à jour. Cliquez sur "Publier sur le portail" pour synchroniser.');
    } catch (err) {
      console.error(err);
      onNotify("Impossible de modifier la publication de l'étape.");
    }
  };

  return (
    <div className="space-y-6">
      <AlertBanner
        tone="info"
        title="Séparation des rôles : Commercial (vous) vs Opérations (Project Manager)"
        action={<StatusBadge tone="accent">Constats : Mar · Jeu · Sam</StatusBadge>}
      >
        Votre périmètre couvre l’accueil client, les constats terrain, le suivi financier, les codes d’accès secrets et la publication sur le portail client. La création de projets, la gestion des équipes/missions et la validation technique relèvent exclusivement du <strong>Project Manager</strong>.
      </AlertBanner>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-sky-300" />
            <span>Gestion des Commandes, Constats & Portail Client ({orders.length})</span>
          </h2>
          <p className="text-xs text-slate-400">
            Constats terrain planifiables uniquement le <strong>Mardi</strong>, <strong>Jeudi</strong> et <strong>Samedi</strong>.
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold border border-sky-400/40 flex items-center gap-2 cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Nouvelle Commande</span>
        </button>
      </div>

      {/* ONE-TIME PLAINTEXT TOKEN BANNER */}
      {issuedTokenBanner && (
        <div className="p-5 rounded-2xl bg-emerald-950/85 border border-emerald-400/50 space-y-3 text-xs shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="font-black text-emerald-200 flex items-center gap-2">
              <KeyRound className="w-4 h-4" />
              <span>Accès secret généré pour {issuedTokenBanner.orderCode} (affiché une seule fois)</span>
            </div>
            <button
              onClick={() => setIssuedTokenBanner(null)}
              className="text-emerald-300 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              Fermer
            </button>
          </div>
          <p className="text-emerald-100/90">
            Seule l’empreinte SHA-256 est stockée en base. Copiez ce code et ce lien pour les transmettre au client (WhatsApp / téléphone / email) :
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-950/90 border border-white/15 flex items-center justify-between gap-2">
              <span className="font-mono text-sky-200 truncate">{issuedTokenBanner.token}</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(issuedTokenBanner.token);
                  onNotify('Identifiant secret copié.');
                }}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 cursor-pointer flex-shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Code
              </button>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-950/90 border border-white/15 flex items-center justify-between gap-2">
              <span className="font-mono text-sky-200 truncate">{issuedTokenBanner.url}</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(issuedTokenBanner.url);
                  onNotify('Lien portail client copié.');
                }}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 cursor-pointer flex-shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Lien
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT: ORDERS LIST */}
        <div className="space-y-3">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Chargement des commandes...</div>
          ) : orders.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Aucune commande enregistrée. Créez la première demande reçue par WhatsApp ou téléphone.
            </div>
          ) : (
            orders.map((ord) => {
              const isSelected = selectedOrder?.id === ord.id;
              return (
                <button
                  key={ord.id}
                  onClick={() => setSelectedOrderId(ord.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-[#005EA6]/25 border-sky-400/70 shadow-lg'
                      : 'bg-slate-950/80 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-black text-sky-300">{ord.orderCode}</span>
                    <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold text-slate-200">
                      {ORDER_STATUS_LABELS[ord.status]}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white">{ord.clientName}</div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-3">
                    <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {ord.siteLocation}</span>
                    <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {ord.clientPhone}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* RIGHT: SELECTED ORDER DETAIL */}
        <div className="lg:col-span-2 space-y-5">
          {!selectedOrder ? (
            <div className="p-12 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Sélectionnez une commande pour gérer son constat, son lien secret et sa publication client.
            </div>
          ) : (
            <>
              {/* Header & Commercial status */}
              <div className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-sky-300 font-black">{selectedOrder.orderCode}</div>
                    <h3 className="text-lg font-black text-white">{selectedOrder.clientName}</h3>
                    <p className="text-xs text-slate-400">
                      {selectedOrder.serviceType} • {selectedOrder.siteLocation} • Reçue le {selectedOrder.receivedDate}
                    </p>
                  </div>
                  <select
                    value={selectedOrder.status}
                    onChange={(e) => handleStatusChange(selectedOrder, e.target.value as MusalaOrderStatus)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-xs font-bold text-white"
                  >
                    {Object.entries(ORDER_STATUS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                {selectedOrder.description && (
                  <p className="text-xs text-slate-300 bg-slate-900/70 p-3 rounded-xl border border-white/5">
                    {selectedOrder.description}
                  </p>
                )}
                {canFinancials ? (
                  <>
                    {(() => {
                      const paySummary = computeOrderPaymentSummary(
                        selectedOrder,
                        settings.defaultDepositPercent ?? 50
                      );
                      return (
                        <div className="p-3 rounded-xl bg-slate-900/60 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="text-slate-300">
                            Seuil D2 requis :{' '}
                            <strong className="text-sky-300">
                              {paySummary.requiredDepositPercent}%
                            </strong>
                            {paySummary.referenceAmount > 0 && (
                              <>
                                {' '}
                                ({paySummary.requiredDepositAmount} {paySummary.currency} sur{' '}
                                {paySummary.referenceAmount} {paySummary.currency})
                              </>
                            )}
                          </div>
                          <StatusBadge tone={paySummary.depositThresholdMet ? 'success' : 'warning'}>
                            Encaissé : {paySummary.recordedPaymentTotal} {paySummary.currency}
                            {paySummary.requiredDepositAmount > 0
                              ? ` / ${paySummary.requiredDepositAmount}`
                              : ''}
                          </StatusBadge>
                        </div>
                      );
                    })()}
                    <form onSubmit={handleSaveCommercialReadiness} className="space-y-3 pt-2 border-t border-white/10 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10">
                          <label className="text-slate-400 block text-[10px] uppercase mb-1">Réf. devis</label>
                          <input
                            type="text"
                            value={quoteRefDraft}
                            onChange={(e) => setQuoteRefDraft(e.target.value)}
                            placeholder="DEV-2026-..."
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white font-mono"
                          />
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10">
                          <label className="text-slate-400 block text-[10px] uppercase mb-1">Estimé ({selectedOrder.currency || 'USD'})</label>
                          <input
                            type="number"
                            min={0}
                            value={estimatedDraft}
                            onChange={(e) => setEstimatedDraft(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white font-bold"
                          />
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10">
                          <label className="text-slate-400 block text-[10px] uppercase mb-1">Devis accepté</label>
                          <input
                            type="number"
                            min={0}
                            value={acceptedDraft}
                            onChange={(e) => setAcceptedDraft(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white font-bold"
                          />
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-900/70 border border-white/10">
                          <label className="text-slate-400 block text-[10px] uppercase mb-1">Acompte versé</label>
                          <input
                            type="number"
                            min={0}
                            value={depositDraft}
                            onChange={(e) => setDepositDraft(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-white/15 text-white font-bold"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={constatValidatedDraft}
                              onChange={(e) => setConstatValidatedDraft(e.target.checked)}
                              className="accent-[#00D7FF]"
                            />
                            <span>Constat validé</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={quoteAcceptedDraft}
                              onChange={(e) => setQuoteAcceptedDraft(e.target.checked)}
                              className="accent-[#00D7FF]"
                            />
                            <span>Devis accepté</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={depositPaidDraft}
                              onChange={(e) => setDepositPaidDraft(e.target.checked)}
                              className="accent-[#00D7FF]"
                            />
                            <span>Acompte confirmé</span>
                          </label>
                          <span className="font-mono text-sky-300">
                            Projet : {selectedOrder.convertedProjectCode || 'Non convertie'}
                          </span>
                        </div>
                        <button
                          type="submit"
                          disabled={savingCommercial}
                          className="px-3.5 py-1.5 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingCommercial ? 'Enregistrement...' : 'Mettre à jour commercial'}
                        </button>
                      </div>
                    </form>

                    {/* Structured payment recording (Decision D2 / D3) */}
                    <form onSubmit={handleRecordPayment} className="space-y-2.5 pt-3 border-t border-white/10 text-xs">
                      <div className="font-bold text-emerald-300 flex items-center justify-between">
                        <span>Enregistrer un paiement / acompte client</span>
                        <span className="text-[10px] text-slate-400 font-normal">
                          {(selectedOrder.paymentHistory || []).length} encaissement(s) tracé(s)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input
                          type="number"
                          min={1}
                          step="any"
                          required
                          placeholder={`Montant (${selectedOrder.currency || 'USD'}) *`}
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                        />
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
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
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white font-mono"
                        />
                        <button
                          type="submit"
                          disabled={recordingPayment}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {recordingPayment ? 'Ajout...' : '+ Enregistrer paiement'}
                        </button>
                      </div>
                      {selectedOrder.paymentHistory && selectedOrder.paymentHistory.length > 0 && (
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {selectedOrder.paymentHistory.map((p) => (
                            <div key={p.id} className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-white/5 flex flex-wrap justify-between gap-2 text-[11px]">
                              <span className="text-slate-200">
                                <strong className="text-emerald-300">{p.amount} {p.currency}</strong> · {p.method || 'Paiement'}
                                {p.reference ? ` (${p.reference})` : ''}
                              </span>
                              <span className="text-slate-400">
                                {p.date} {p.recordedByName ? `· par ${p.recordedByName}` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </form>
                  </>
                ) : (
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> Données financières masquées (permission <code>orders.financials</code> requise).
                  </div>
                )}
              </div>

              {/* Site visit (Constat) proposal — Decision D1 (CM proposes date & brief -> PM assigns technician) */}
              <form onSubmit={handleScheduleConstat} className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-black text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-sky-300" />
                    <span>Proposer une visite de constat terrain (Mardi / Jeudi / Samedi)</span>
                  </div>
                  <StatusBadge tone="info">D1 : PM affecte le technicien</StatusBadge>
                </div>
                <p className="text-[11px] text-slate-400">
                  Le Responsable Client propose le créneau et le besoin technique ; le Project Manager sélectionne ensuite le technicien disponible (sans exposer au technicien les coordonnées client ni les montants).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={constatDate}
                    onChange={(e) => setConstatDate(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  >
                    {upcomingDates.map((d) => (
                      <option key={d.date} value={d.date}>
                        {d.dayLabel} {d.date}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={constatTime}
                    onChange={(e) => setConstatTime(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={constatNotes}
                    onChange={(e) => setConstatNotes(e.target.value)}
                    placeholder="Brief technique pour le constat (dimensions à relever, accès, contraintes...)"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-bold cursor-pointer"
                  >
                    Proposer au PM
                  </button>
                </div>

                {selectedOrderConstats.length > 0 && (
                  <div className="pt-3 space-y-2 border-t border-white/10">
                    <div className="text-[10px] font-bold uppercase text-sky-300">
                      Constats D1 suivis ({selectedOrderConstats.length}) :
                    </div>
                    {selectedOrderConstats.map((c) => (
                      <div key={c.id} className="p-3 rounded-xl bg-slate-900/80 border border-white/10 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-sky-300">
                            {c.constatCode} • {c.dayLabel} {c.proposedDate} ({c.timeSlot})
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
                          Technicien : <strong>{c.assignedWorkerName || 'En attente d’affectation par le PM'}</strong>
                        </div>
                        {c.measurements && (
                          <div className="text-[11px] text-slate-200 bg-slate-950/70 p-2 rounded-lg">
                            <strong>Mesures :</strong> {c.measurements}
                          </div>
                        )}
                        {c.observations && (
                          <div className="text-[11px] text-slate-300 bg-slate-950/70 p-2 rounded-lg">
                            <strong>Observations :</strong> {c.observations}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {selectedOrder.constatAppointments && selectedOrder.constatAppointments.length > 0 && (
                  <div className="pt-2 space-y-1.5 border-t border-white/10">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Historique des rendez-vous :</div>
                    {selectedOrder.constatAppointments.map((a) => (
                      <div key={a.id} className="p-2 rounded-lg bg-slate-900/70 flex flex-wrap justify-between gap-2 text-[11px]">
                        <span className="text-white font-semibold">
                          {a.dayLabel} {a.date} à {a.timeSlot} {a.workerName ? `• ${a.workerName}` : ''}
                        </span>
                        <span className="text-sky-300 font-bold uppercase">{a.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Secret Token Management */}
              {canManageAccess && (
                <div className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-sky-300" />
                      <span>Accès portail client (<code className="text-sky-300">/musala/client</code>)</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        selectedOrder.activeAccessTokenHash
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {selectedOrder.activeAccessTokenHash ? 'Accès actif' : 'Aucun accès actif'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-slate-400">Validité (jours) :</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={validityDays}
                      onChange={(e) => setValidityDays(Number(e.target.value) || 60)}
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleIssueToken(selectedOrder)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{selectedOrder.activeAccessTokenHash ? 'Renouveler le code secret' : 'Générer lien & code secret'}</span>
                    </button>
                    {selectedOrder.activeAccessTokenHash && (
                      <button
                        type="button"
                        onClick={() => handleRevokeToken(selectedOrder)}
                        className="px-3.5 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-600 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Révoquer</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Controlled Publication to Client Portal */}
              {canPublish && selectedOrder.activeAccessTokenHash && (
                <form onSubmit={handlePublishUpdate} className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-4 text-xs">
                  <div className="font-black text-white flex items-center gap-2">
                    <Eye className="w-4 h-4 text-sky-300" />
                    <span>Publication contrôlée vers le client (completed_internal ≠ published_to_client)</span>
                  </div>

                  {linkedProject && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-300">
                        Sélectionner les étapes autorisées à être visibles par le client :
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {linkedProject.stages.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => handleToggleStagePublished(st.id)}
                            className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                              st.publishedToClient
                                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                                : 'bg-slate-900/70 border-white/10 text-slate-300'
                            }`}
                          >
                            <div>
                              <div className="font-bold">{st.name}</div>
                              <div className="text-[10px] opacity-80">Interne : {st.status}</div>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase">
                              {st.publishedToClient ? 'Publiée ✓' : 'Interne'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={pubTitle}
                      onChange={(e) => setPubTitle(e.target.value)}
                      placeholder="Titre du message client (optionnel)"
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    />
                    <select
                      value={pubType}
                      onChange={(e) => setPubType(e.target.value as PublishedClientMessage['type'])}
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    >
                      <option value="update">Mise à jour d’avancement</option>
                      <option value="constat">Information constat</option>
                      <option value="planning">Changement de planning</option>
                      <option value="attention">Point nécessitant attention</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={pubBody}
                    onChange={(e) => setPubBody(e.target.value)}
                    placeholder="Commentaire destiné au client..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="url"
                      value={pubPhotoUrl}
                      onChange={(e) => setPubPhotoUrl(e.target.value)}
                      placeholder="URL photo autorisée (optionnel)"
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      value={pubPhotoTitle}
                      onChange={(e) => setPubPhotoTitle(e.target.value)}
                      placeholder="Légende de la photo"
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                    <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pubShowFinancials}
                        onChange={(e) => setPubShowFinancials(e.target.checked)}
                        className="accent-[#00D7FF]"
                      />
                      <span>Inclure les montants commerciaux autorisés</span>
                    </label>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Publier sur le portail client</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      {/* CREATE ORDER MODAL */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleCreateOrder} className="bg-slate-950 border border-white/20 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl text-white text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-black">Enregistrer une commande client</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Nom complet du client *"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              <input
                required
                placeholder="Téléphone / WhatsApp *"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              <input
                type="email"
                placeholder="Email (si disponible)"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              <input
                placeholder="Localisation du chantier *"
                value={siteLocation}
                onChange={(e) => setSiteLocation(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              <select
                value={preferredContact}
                onChange={(e) => setPreferredContact(e.target.value as PreferredContactChannel)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              >
                <option value="whatsapp">Contact préféré : WhatsApp</option>
                <option value="phone">Contact préféré : Téléphone</option>
                <option value="email">Contact préféré : Email</option>
                <option value="other">Autre canal</option>
              </select>
              <input
                placeholder="Type de service"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              <input
                placeholder="Catégorie (Salon, Cuisine...)"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
              />
              {canFinancials && (
                <input
                  type="number"
                  min={0}
                  placeholder="Montant estimé (USD)"
                  value={estimatedAmount}
                  onChange={(e) => setEstimatedAmount(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
                />
              )}
            </div>
            <textarea
              rows={3}
              placeholder="Description du besoin client..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white"
            />
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Créer la commande
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
