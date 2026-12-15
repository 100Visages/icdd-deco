import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Star,
  Truck,
  Wallet,
  ZoomIn,
} from 'lucide-react';
import { NavTab } from '../../types';
import { EligibleReviewTarget, MusalaClientView } from '../../types/musala';
import {
  isTrustedPortalBackendConfigured,
  lookupClientPortal,
  submitPortalReview,
} from '../../utils/clientPortalService';
import { ORDER_STATUS_LABELS } from '../../utils/musalaHelpers';
import {
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SectionCard,
  StatusBadge,
  StepFormWizard,
} from '../shared/ui';

interface ClientPortalViewProps {
  onNavigate: (tab: NavTab) => void;
}

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;

const REVIEW_STEPS = [
  { id: 'execution', label: 'Qualité & Délais' },
  { id: 'relation', label: 'Relation client' },
  { id: 'summary', label: 'Avis global' },
];

const StarRatingPicker: React.FC<{
  label: string;
  hint?: string;
  value: number;
  onChange: (value: number) => void;
}> = ({ label, hint, value, onChange }) => (
  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
    <div>
      <div className="text-xs font-bold text-white">{label}</div>
      {hint && <div className="text-[11px] text-slate-400 mt-0.5">{hint}</div>}
    </div>
    <div className="flex items-center gap-1" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            aria-label={`${star} sur 5`}
            aria-checked={star === value}
            role="radio"
            className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Star
              className={`w-5 h-5 transition-colors ${
                active ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
              }`}
            />
          </button>
        );
      })}
      <span className="font-mono text-xs font-bold text-amber-300 tabular-nums ml-1.5 w-8 text-right">
        {value}/5
      </span>
    </div>
  </div>
);

export const ClientPortalView: React.FC<ClientPortalViewProps> = ({ onNavigate }) => {
  const [orderCodeInput, setOrderCodeInput] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);

  const [portalView, setPortalView] = useState<MusalaClientView | null>(null);
  const [tokenHash, setTokenHash] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<string[]>([]);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; title: string; date: string } | null>(null);

  // Active AFTER_MISSION 3-step review modal state
  const [reviewTarget, setReviewTarget] = useState<EligibleReviewTarget | null>(null);
  const [reviewStep, setReviewStep] = useState(0);
  const [ratings, setRatings] = useState({
    overall: 5,
    quality: 5,
    professionalism: 5,
    punctuality: 5,
    communication: 5,
    compliance: 5,
  });
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // Legacy URL support: if ?token= is opened, strip it immediately from browser history/URL bar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlOrder = params.get('order') || '';
    const urlToken = params.get('token') || '';
    if (urlOrder) setOrderCodeInput(urlOrder);
    if (urlToken) {
      const cleanUrl = urlOrder
        ? `/musala/client?order=${encodeURIComponent(urlOrder)}`
        : '/musala/client';
      window.history.replaceState(null, '', cleanUrl);
      setTokenInput(urlToken);
      performLookup(urlToken, urlOrder);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const performLookup = async (secret: string, orderCode?: string) => {
    if (Date.now() < lockedUntil) {
      const secs = Math.ceil((lockedUntil - Date.now()) / 1000);
      setError(`Trop de tentatives. Veuillez patienter ${secs} seconde(s).`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await lookupClientPortal(secret, orderCode);
      setPortalView(res.view);
      setTokenHash(res.tokenHash);
      setSubmittedKeys(res.view.submittedReviewKeys || []);
      setAttempts(0);
    } catch (err) {
      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      if (nextAttempts >= MAX_ATTEMPTS) {
        setLockedUntil(Date.now() + COOLDOWN_MS);
        setError('Trop de tentatives infructueuses. Accès temporairement bloqué pendant 60 secondes.');
      } else {
        setError(err instanceof Error ? err.message : 'Accès impossible.');
      }
      setPortalView(null);
      setTokenHash(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(tokenInput, orderCodeInput);
  };

  const handleDisconnect = () => {
    setPortalView(null);
    setTokenHash(null);
    setTokenInput('');
    setError(null);
    if (window.location.search) {
      window.history.replaceState(null, '', '/musala/client');
    }
  };

  const openReviewModal = (target: EligibleReviewTarget) => {
    setRatings({
      overall: 5,
      quality: 5,
      professionalism: 5,
      punctuality: 5,
      communication: 5,
      compliance: 5,
    });
    setReviewComment('');
    setReviewStep(0);
    setReviewTarget(target);
  };

  const handleSubmitReview = async () => {
    if (!portalView || !tokenHash || !reviewTarget || submittingReview) return;
    setSubmittingReview(true);
    try {
      await submitPortalReview({
        secretToken: tokenInput,
        tokenHash,
        orderId: portalView.orderId,
        orderCode: portalView.orderCode,
        projectId: portalView.projectId || portalView.orderId,
        missionId: reviewTarget.missionId,
        missionCode: reviewTarget.missionCode,
        workerId: reviewTarget.workerId,
        workerProfessionalId: reviewTarget.workerProfessionalId,
        workerName: reviewTarget.workerName,
        reviewerName: portalView.clientName,
        ratings,
        comment: reviewComment,
      });
      const key = `${reviewTarget.missionId}_${reviewTarget.workerId}`;
      setSubmittedKeys((prev) => [...prev, key]);
      setReviewSuccess(
        `Merci ! Votre évaluation pour ${reviewTarget.workerName} (${reviewTarget.missionCode}) a été enregistrée.`
      );
      setReviewTarget(null);
      setReviewComment('');
    } catch (err) {
      console.error(err);
      setError("Cette évaluation a déjà été soumise ou votre accès ne permet plus l'envoi.");
    } finally {
      setSubmittingReview(false);
    }
  };

  // =========================================================================
  // ACCESS GATE (NO TRADITIONAL ACCOUNT REQUIRED)
  // =========================================================================
  if (!portalView) {
    return (
      <div className="w-full h-full pt-24 sm:pt-28 pb-24 px-4 flex items-center justify-center overflow-y-auto text-white">
        <div className="max-w-md w-full p-6 sm:p-8 rounded-[28px] bg-slate-950/85 backdrop-blur-2xl border border-white/12 shadow-[0_24px_70px_rgba(0,0,0,0.55)] space-y-6">
          <div className="text-center space-y-2.5">
            <div className="w-13 h-13 rounded-2xl bg-[#005EA6]/25 border border-[#00D7FF]/40 flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6 text-[#00D7FF]" />
            </div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#00D7FF]">
              01 · Portail Client ICDD
            </div>
            <h1 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-white">
              Suivi de votre chantier
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Aucun compte requis. Saisissez votre numéro de commande et le code d’accès secret transmis par ICDD.
            </p>
          </div>

          {error && (
            <AlertBanner tone="danger">
              <span>{error}</span>
            </AlertBanner>
          )}

          <form onSubmit={handleSubmitLookup} className="space-y-4 text-xs">
            <div>
              <label className={ICDD_LABEL_CLASS}>
                Numéro de commande (optionnel avec lien direct)
              </label>
              <input
                type="text"
                value={orderCodeInput}
                onChange={(e) => setOrderCodeInput(e.target.value)}
                placeholder="ex. ICDD-C-2026-001"
                className={`${ICDD_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={ICDD_LABEL_CLASS}>
                Code d’accès secret *
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="MSL-XXXXXXX-XXXXXXX-..."
                  className={`${ICDD_INPUT_CLASS} font-mono pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label={showSecret ? 'Masquer le code' : 'Afficher le code'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] py-3 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-50 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-[0_12px_28px_rgba(0,94,166,0.38)] transition-colors"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#00D7FF]" />
              )}
              <span>{loading ? 'Vérification...' : 'Voir mon chantier'}</span>
            </button>

            {!isTrustedPortalBackendConfigured && (
              <AlertBanner tone="warning" title="Mode local / transitoire">
                Saisissez votre code manuellement sans le partager dans l’URL.
              </AlertBanner>
            )}
          </form>

          <div className="flex items-center justify-between pt-3.5 border-t border-white/10 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="text-slate-400 hover:text-white inline-flex items-center gap-1.5 cursor-pointer py-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Accueil
            </button>
            <button
              type="button"
              onClick={() => onNavigate('musala')}
              className="text-[#00D7FF] hover:text-white font-bold cursor-pointer py-1"
            >
              Espace équipe ICDD →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED (BY SECRET TOKEN) SANITIZED CLIENT PORTAL
  // =========================================================================
  const statusLabel = ORDER_STATUS_LABELS[portalView.orderStatus] || portalView.orderStatus;

  return (
    <div className="w-full h-full pt-24 sm:pt-28 pb-24 sm:pb-16 px-3.5 sm:px-6 overflow-y-auto text-white custom-scrollbar">
      <div className="max-w-4xl mx-auto space-y-6 text-xs">
        {/* Architectural Hero Header */}
        <header className="p-5 sm:p-7 rounded-[28px] bg-slate-950/84 backdrop-blur-2xl border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.45)] space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#00D7FF]">
                {portalView.orderCode}
                {portalView.projectCode ? ` · ${portalView.projectCode}` : ''}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
                {portalView.projectName}
              </h1>
              <p className="text-slate-300 flex items-center gap-2 flex-wrap text-xs">
                <span>
                  Client : <strong className="text-white">{portalView.clientName}</strong>
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#00D7FF]" /> {portalView.siteLocation}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Quitter
            </button>
          </div>

          {/* 3-metric hairline summary strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
            <div className="p-3.5 sm:px-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Statut actuel</div>
              <div className="text-xs font-bold text-white mt-1">{statusLabel}</div>
            </div>
            <div className="p-3.5 sm:px-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Avancement global</div>
              <div className="font-display text-lg font-extrabold text-[#00D7FF] mt-0.5 tabular-nums">
                {portalView.progressPercentage}%
              </div>
            </div>
            <div className="p-3.5 sm:px-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Livraison cible</div>
              <div className="text-xs font-bold text-slate-200 mt-1">
                {portalView.deliveryInfo?.targetDate || 'À confirmer'}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#005EA6] to-[#00D7FF] transition-all duration-500"
                style={{ width: `${portalView.progressPercentage}%` }}
              />
            </div>
          </div>
        </header>

        {reviewSuccess && (
          <AlertBanner tone="success">{reviewSuccess}</AlertBanner>
        )}

        {/* Constat terrain & Informations financières */}
        {(portalView.constatSummary || portalView.authorizedFinancials?.showToClient) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {portalView.constatSummary && (
              <SectionCard
                kicker="02 · Visite technique"
                title="Rendez-vous de constat"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-bold text-white text-sm">
                      <Calendar className="w-4 h-4 text-[#00D7FF]" />
                      {portalView.constatSummary.dayLabel} {portalView.constatSummary.date} à {portalView.constatSummary.timeSlot}
                    </span>
                    <StatusBadge tone="info">{portalView.constatSummary.status}</StatusBadge>
                  </div>
                  {portalView.constatSummary.workerName && (
                    <p className="text-slate-400">
                      Intervenant ICDD : <strong className="text-slate-200">{portalView.constatSummary.workerName}</strong>
                    </p>
                  )}
                </div>
              </SectionCard>
            )}

            {portalView.authorizedFinancials?.showToClient && (() => {
              const fin = portalView.authorizedFinancials!;
              const currency = fin.currency || 'USD';
              const total = fin.acceptedAmount ?? 0;
              const paid = fin.depositAmount ?? 0;
              const remaining =
                fin.remainingAmount != null
                  ? fin.remainingAmount
                  : total > 0
                    ? Math.max(0, total - paid)
                    : 0;
              return (
                <SectionCard
                  kicker="03 · Situation financière"
                  title="Paiements & acompte"
                  action={
                    fin.quoteReference ? (
                      <StatusBadge tone="info" mono>Devis : {fin.quoteReference}</StatusBadge>
                    ) : undefined
                  }
                >
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
                      <div className="p-3">
                        <div className="text-[10px] text-slate-400 uppercase font-mono">Convenu</div>
                        <div className="font-bold text-white mt-1 tabular-nums">
                          {fin.acceptedAmount != null ? `${total} ${currency}` : 'À confirmer'}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="text-[10px] text-slate-400 uppercase font-mono">Payé</div>
                        <div className="font-bold text-emerald-300 mt-1 tabular-nums">
                          {paid} {currency}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="text-[10px] text-slate-400 uppercase font-mono">Reste</div>
                        <div className="font-bold text-amber-300 mt-1 tabular-nums">
                          {fin.acceptedAmount != null ? `${remaining} ${currency}` : '—'}
                        </div>
                      </div>
                    </div>

                    <p className="text-slate-300 text-[11px] flex items-center gap-2">
                      <Wallet className="w-3.5 h-3.5 text-[#00D7FF] shrink-0" />
                      <span>
                        Avance{fin.depositRequiredPercent != null ? ` (${fin.depositRequiredPercent}% requis)` : ''} :{' '}
                        <strong className={fin.depositPaid ? 'text-emerald-300' : 'text-amber-300'}>
                          {fin.depositPaid ? 'Acompte confirmé ✓' : 'En attente de règlement'}
                        </strong>
                      </span>
                    </p>

                    {Array.isArray(fin.paymentsSummary) && fin.paymentsSummary.length > 0 && (
                      <div className="space-y-1.5 pt-3 border-t border-white/10 max-h-36 overflow-y-auto text-[11px]">
                        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                          Historique des règlements ({fin.paymentsSummary.length})
                        </div>
                        {fin.paymentsSummary.map((p, i) => (
                          <div key={i} className="flex justify-between gap-2 py-1 text-slate-300">
                            <span>
                              {p.date} · {p.method}
                              {p.reference ? ` (${p.reference})` : ''}
                            </span>
                            <span className="font-mono font-bold text-emerald-300 tabular-nums shrink-0">
                              {p.amount} {p.currency || currency}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </SectionCard>
              );
            })()}
          </div>
        )}

        {/* Livraison & Prochaines étapes */}
        {(portalView.deliveryInfo || portalView.stagesSummary.length > 0) && (() => {
          const upcomingStages = portalView.stagesSummary.filter((s) => s.status !== 'completed');
          return (
            <SectionCard
              kicker="04 · Planning"
              title="Livraison & prochaines étapes"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <div className="font-bold text-white flex items-center gap-2 text-xs">
                    <Truck className="w-4 h-4 text-[#00D7FF]" /> Lieu et date cible
                  </div>
                  <p className="text-slate-300">
                    Lieu : <strong className="text-white">{portalView.deliveryInfo?.location || portalView.siteLocation}</strong>
                  </p>
                  <p className="text-slate-300">
                    Date cible : <strong className="text-[#00D7FF]">{portalView.deliveryInfo?.targetDate || 'À confirmer'}</strong>
                  </p>
                  {portalView.deliveryInfo?.notes && (
                    <p className="text-slate-300 bg-white/[0.03] p-3 rounded-2xl border border-white/10 text-[11px] leading-relaxed">
                      {portalView.deliveryInfo.notes}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="font-bold text-white flex items-center gap-2 text-xs">
                    <FileText className="w-4 h-4 text-[#00D7FF]" /> À venir
                  </div>
                  {upcomingStages.length === 0 ? (
                    <p className="text-slate-300 text-xs leading-relaxed">
                      {portalView.stagesSummary.length > 0
                        ? 'Toutes les étapes publiées sont terminées. Préparation de la livraison finale.'
                        : `Phase actuelle : ${portalView.activeStageName || statusLabel}`}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10">
                      {upcomingStages.map((st) => (
                        <div key={st.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white">
                            <span className="font-mono text-[#00D7FF] mr-1.5">0{st.order}</span>
                            {st.name}
                          </span>
                          <StatusBadge tone={st.status === 'in_progress' ? 'accent' : 'neutral'}>
                            {st.status === 'in_progress' ? 'En cours' : 'À venir'}
                          </StatusBadge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>
          );
        })()}

        {/* Étapes publiées */}
        <SectionCard
          kicker="05 · Suivi du chantier"
          title="Étapes publiées"
          subtitle="Progression validée par votre responsable de projet ICDD."
        >
          {portalView.stagesSummary.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="Aucune étape publiée pour l’instant"
              description="Les étapes techniques apparaîtront ici dès leur validation et publication par ICDD."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {portalView.stagesSummary.map((st) => {
                const isDone = st.status === 'completed';
                return (
                  <div
                    key={st.id}
                    className={`p-4 rounded-2xl border space-y-2 ${
                      isDone
                        ? 'bg-emerald-950/25 border-emerald-400/30'
                        : 'bg-white/[0.03] border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                        Étape 0{st.order}
                      </span>
                      <StatusBadge tone={isDone ? 'success' : st.status === 'in_progress' ? 'info' : 'neutral'}>
                        {isDone ? 'Terminée' : st.status === 'in_progress' ? 'En cours' : st.status}
                      </StatusBadge>
                    </div>
                    <div className="font-display font-bold text-white text-sm">{st.name}</div>
                    {st.clientNote && <p className="text-slate-300 text-[11px] leading-relaxed">{st.clientNote}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* Communications ICDD */}
        <SectionCard
          kicker="06 · Nouvelles du chantier"
          title="Communications ICDD"
        >
          {portalView.messages.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="w-5 h-5" />}
              title="Aucune communication publiée"
            />
          ) : (
            <div className="divide-y divide-white/10">
              {portalView.messages.map((m) => (
                <div key={m.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white text-sm">{m.title}</span>
                    <span className="font-mono text-slate-400 text-[11px]">{m.date}</span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">{m.body}</p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* Galerie photos autorisées */}
        {portalView.approvedMediaUrls.length > 0 && (
          <SectionCard
            kicker="07 · Galerie chantier"
            title={`Photos publiées (${portalView.approvedMediaUrls.length})`}
            subtitle="Touchez une photo pour l’afficher en grand format."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {portalView.approvedMediaUrls.map((media, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPreviewMedia(media)}
                  className="text-left rounded-[20px] overflow-hidden bg-slate-900 border border-white/12 hover:border-[#00D7FF]/45 transition-all group cursor-pointer"
                >
                  <div className="relative h-44 overflow-hidden">
                    <img
                      src={media.url}
                      alt={media.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-slate-950/65 backdrop-blur-md flex items-center justify-center text-white opacity-80 group-hover:opacity-100">
                      <ZoomIn className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="p-3">
                    <div className="font-bold text-white text-xs truncate">{media.title}</div>
                    <div className="font-mono text-slate-400 text-[10px] mt-0.5">{media.date}</div>
                  </div>
                </button>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Évaluations AFTER_MISSION */}
        <SectionCard
          kicker="08 · Votre avis compte"
          title="Évaluer les intervenants"
          subtitle="Disponible dès qu’une mission sur votre chantier est validée."
        >
          {portalView.eligibleReviews.length === 0 ? (
            <EmptyState
              icon={<Star className="w-5 h-5" />}
              title="Aucune mission terminée à évaluer pour le moment"
              description="Vous pourrez noter les artisans ayant travaillé sur votre chantier dès qu’une étape sera clôturée."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {portalView.eligibleReviews.map((target) => {
                const key = `${target.missionId}_${target.workerId}`;
                const alreadyDone = submittedKeys.includes(key);
                return (
                  <div
                    key={key}
                    className="p-4 rounded-2xl bg-white/[0.03] border border-white/12 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] text-[#00D7FF] font-bold">
                        {target.missionCode}
                      </div>
                      <div className="font-display font-bold text-white text-sm truncate mt-0.5">
                        {target.workerName}
                      </div>
                      <div className="text-slate-400 text-[11px] truncate">{target.missionTitle}</div>
                    </div>
                    {alreadyDone ? (
                      <StatusBadge tone="success">Évalué ✓</StatusBadge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openReviewModal(target)}
                        className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer shrink-0 inline-flex items-center gap-1.5"
                      >
                        <Star className="w-3.5 h-3.5 fill-slate-950" />
                        <span>Noter</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* Assistance */}
        <div className="p-4 sm:p-5 rounded-[22px] bg-slate-950/75 border border-white/12 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-slate-300">
            <Phone className="w-4 h-4 text-[#00D7FF] shrink-0" />
            <span>Une question sur votre chantier ? Notre équipe vous répond rapidement.</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] text-white font-bold cursor-pointer"
          >
            Contacter ICDD
          </button>
        </div>
      </div>

      {/* Lightbox photo preview */}
      {previewMedia && (
        <ModalShell
          kicker="Photo du chantier"
          title={previewMedia.title}
          subtitle={previewMedia.date}
          onClose={() => setPreviewMedia(null)}
          maxWidth="3xl"
        >
          <div className="rounded-2xl overflow-hidden bg-slate-900 border border-white/10">
            <img
              src={previewMedia.url}
              alt={previewMedia.title}
              className="w-full max-h-[70vh] object-contain mx-auto"
              referrerPolicy="no-referrer"
            />
          </div>
        </ModalShell>
      )}

      {/* AFTER_MISSION 3-Step Review Modal */}
      {reviewTarget && (
        <ModalShell
          kicker={`Mission ${reviewTarget.missionCode}`}
          title={`Évaluer ${reviewTarget.workerName}`}
          subtitle="Avis rapide en 3 étapes"
          onClose={() => !submittingReview && setReviewTarget(null)}
          maxWidth="lg"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitReview();
            }}
          >
            <StepFormWizard
              steps={REVIEW_STEPS}
              currentStep={reviewStep}
              onStepChange={setReviewStep}
              submitting={submittingReview}
              submitLabel="Envoyer mon avis"
              onSubmit={handleSubmitReview}
              onCancel={() => setReviewTarget(null)}
            >
              {reviewStep === 0 && (
                <div className="space-y-3">
                  <StarRatingPicker
                    label="Qualité du travail"
                    hint="Finitions, propreté et soin apporté"
                    value={ratings.quality}
                    onChange={(v) => setRatings({ ...ratings, quality: v })}
                  />
                  <StarRatingPicker
                    label="Ponctualité & délais"
                    hint="Respect des horaires et du calendrier"
                    value={ratings.punctuality}
                    onChange={(v) => setRatings({ ...ratings, punctuality: v })}
                  />
                  <StarRatingPicker
                    label="Respect des consignes"
                    hint="Conformité avec votre demande"
                    value={ratings.compliance}
                    onChange={(v) => setRatings({ ...ratings, compliance: v })}
                  />
                </div>
              )}

              {reviewStep === 1 && (
                <div className="space-y-3">
                  <StarRatingPicker
                    label="Professionnalisme"
                    hint="Tenue, sérieux et comportement sur site"
                    value={ratings.professionalism}
                    onChange={(v) => setRatings({ ...ratings, professionalism: v })}
                  />
                  <StarRatingPicker
                    label="Communication"
                    hint="Clarté des échanges et écoute"
                    value={ratings.communication}
                    onChange={(v) => setRatings({ ...ratings, communication: v })}
                  />
                </div>
              )}

              {reviewStep === 2 && (
                <div className="space-y-4">
                  <StarRatingPicker
                    label="Note globale"
                    hint="Votre satisfaction générale sur cette intervention"
                    value={ratings.overall}
                    onChange={(v) => setRatings({ ...ratings, overall: v })}
                  />
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Commentaire (facultatif)</label>
                    <textarea
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Partagez votre ressenti en quelques mots..."
                      className={ICDD_TEXTAREA_CLASS}
                    />
                  </div>
                </div>
              )}
            </StepFormWizard>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
