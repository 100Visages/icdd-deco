import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Calendar,
  MapPin,
  Image as ImageIcon,
  FileText,
  MessageSquare,
  Star,
  Phone,
  AlertCircle,
  Loader2,
  ShieldCheck,
  LogOut,
  Truck,
  Wallet,
} from 'lucide-react';
import { NavTab } from '../../types';
import { EligibleReviewTarget, MusalaClientView } from '../../types/musala';
import {
  isTrustedPortalBackendConfigured,
  lookupClientPortal,
  submitPortalReview,
} from '../../utils/clientPortalService';
import { ORDER_STATUS_LABELS } from '../../utils/musalaHelpers';

interface ClientPortalViewProps {
  onNavigate: (tab: NavTab) => void;
}

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;

export const ClientPortalView: React.FC<ClientPortalViewProps> = ({ onNavigate }) => {
  const [orderCodeInput, setOrderCodeInput] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);

  const [portalView, setPortalView] = useState<MusalaClientView | null>(null);
  const [tokenHash, setTokenHash] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<string[]>([]);

  // Active AFTER_MISSION review modal state
  const [reviewTarget, setReviewTarget] = useState<EligibleReviewTarget | null>(null);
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

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalView || !tokenHash || !reviewTarget) return;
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
      setReviewSuccess(`Merci ! Votre évaluation pour ${reviewTarget.workerName} (${reviewTarget.missionCode}) a été enregistrée.`);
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
      <div className="w-full h-full pt-24 sm:pt-28 pb-12 px-4 flex items-center justify-center overflow-y-auto text-white">
        <div className="max-w-md w-full p-6 sm:p-8 rounded-3xl bg-slate-950/90 backdrop-blur-2xl border border-white/20 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-[#005EA6]/30 border border-sky-400/50 flex items-center justify-center mx-auto">
              <KeyRound className="w-7 h-7 text-sky-300" />
            </div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-sky-300">
              ICDD • Musala / Client
            </div>
            <h1 className="text-2xl font-black text-white">Suivi de votre commande</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Aucun compte requis. Saisissez l’identifiant de votre commande et le code d’accès secret transmis par votre responsable client ICDD.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-950/70 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmitLookup} className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-300 block mb-1.5">
                Numéro de commande (optionnel si lien direct)
              </label>
              <input
                type="text"
                value={orderCodeInput}
                onChange={(e) => setOrderCodeInput(e.target.value)}
                placeholder="ex. ICDD-C-2026-001"
                className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-white/20 text-white font-mono focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1.5">
                Identifiant d’accès secret *
              </label>
              <input
                type="password"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="MSL-XXXXXXX-XXXXXXX-..."
                className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-white/20 text-white font-mono focus:outline-none focus:border-sky-400"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] disabled:opacity-50 text-white font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-sky-200" />}
              <span>{loading ? 'Vérification...' : 'Accéder à ma commande'}</span>
            </button>
            {!isTrustedPortalBackendConfigured && (
              <div
                role="status"
                className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-100 leading-relaxed"
              >
                <strong className="text-amber-300 block mb-0.5">Mode transitoire (hors backend Cloud Functions)</strong>
                Le serveur de vérification HMAC et de limitation de requêtes n’est pas encore activé. Saisissez votre code manuellement sans le partager dans l’URL. Cette configuration n’est pas recommandée pour la production finale.
              </div>
            )}
          </form>

          <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
            <button
              onClick={() => onNavigate('accueil')}
              className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Retour accueil
            </button>
            <button
              onClick={() => onNavigate('musala')}
              className="text-sky-300 hover:text-sky-200 font-bold cursor-pointer"
            >
              Espace personnel ICDD →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED (BY SECRET TOKEN) SANITIZED CLIENT PORTAL
  // =========================================================================
  return (
    <div className="w-full h-full pt-24 sm:pt-28 pb-16 px-4 sm:px-6 overflow-y-auto text-white">
      <div className="max-w-4xl mx-auto space-y-6 text-xs">
        {/* Header */}
        <div className="p-6 rounded-3xl bg-slate-950/85 backdrop-blur-2xl border border-white/20 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono text-sky-300 font-black tracking-wider">
                {portalView.orderCode} {portalView.projectCode ? `• ${portalView.projectCode}` : ''}
              </div>
              <h1 className="text-2xl font-black text-white mt-1">{portalView.projectName}</h1>
              <p className="text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>Client : <strong className="text-white">{portalView.clientName}</strong></span>
                <span>•</span>
                <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-sky-300" /> {portalView.siteLocation}</span>
              </p>
            </div>
            <button
              onClick={handleDisconnect}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Fermer ma session
            </button>
          </div>

          {/* Progression */}
          <div className="space-y-2 pt-3 border-t border-white/10">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sky-200">
                Statut : {ORDER_STATUS_LABELS[portalView.orderStatus] || portalView.orderStatus}
              </span>
              <span className="font-black text-white text-sm">{portalView.progressPercentage}% réalisé</span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#005EA6] to-[#00D7FF] transition-all duration-500"
                style={{ width: `${portalView.progressPercentage}%` }}
              />
            </div>
          </div>
        </div>

        {reviewSuccess && (
          <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-400/40 text-emerald-200 font-bold flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            <span>{reviewSuccess}</span>
          </div>
        )}

        {/* Constat terrain & Informations commerciales autorisées */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {portalView.constatSummary && (
            <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
              <h2 className="font-black text-white flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-sky-300" /> Rendez-vous de constat
              </h2>
              <p className="text-slate-200 font-bold">
                {portalView.constatSummary.dayLabel} {portalView.constatSummary.date} à {portalView.constatSummary.timeSlot}
              </p>
              {portalView.constatSummary.workerName && (
                <p className="text-slate-400">Intervenant ICDD : <span className="text-white">{portalView.constatSummary.workerName}</span></p>
              )}
              <span className="inline-block px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 text-[10px] font-bold uppercase">
                {portalView.constatSummary.status}
              </span>
            </div>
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
              <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-black text-white flex items-center gap-2 text-sm">
                    <Wallet className="w-4 h-4 text-sky-300" /> Paiements & situation financière
                  </h2>
                  {fin.quoteReference && (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold">
                      Devis : {fin.quoteReference}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-slate-900/75 border border-white/10">
                    <div className="text-slate-400">Montant convenu</div>
                    <div className="font-bold text-white mt-0.5">
                      {fin.acceptedAmount != null ? `${total} ${currency}` : 'À confirmer'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/75 border border-white/10">
                    <div className="text-slate-400">Déjà payé</div>
                    <div className="font-bold text-emerald-300 mt-0.5">
                      {paid} {currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/75 border border-white/10">
                    <div className="text-slate-400">Reste à payer</div>
                    <div className="font-bold text-amber-300 mt-0.5">
                      {fin.acceptedAmount != null ? `${remaining} ${currency}` : '—'}
                    </div>
                  </div>
                </div>
                <p className="text-slate-300 text-[11px]">
                  Statut avance{fin.depositRequiredPercent != null ? ` (${fin.depositRequiredPercent}% requis)` : ''} :{' '}
                  <strong className={fin.depositPaid ? 'text-emerald-300' : 'text-amber-300'}>
                    {fin.depositPaid ? 'Acompte confirmé ✓' : 'En attente de règlement'}
                  </strong>
                </p>
                {Array.isArray(fin.paymentsSummary) && fin.paymentsSummary.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-white/10 max-h-32 overflow-y-auto text-[11px]">
                    <div className="text-[10px] uppercase font-bold text-slate-400">
                      Historique des paiements ({fin.paymentsSummary.length})
                    </div>
                    {fin.paymentsSummary.map((p, i) => (
                      <div key={i} className="flex justify-between gap-2 text-slate-300">
                        <span>
                          {p.date} · {p.method}
                          {p.reference ? ` (${p.reference})` : ''}
                        </span>
                        <span className="font-bold text-emerald-300">
                          {p.amount} {p.currency || currency}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Livraison & Prochaines étapes */}
        {(portalView.deliveryInfo || portalView.stagesSummary.length > 0) && (() => {
          const upcomingStages = portalView.stagesSummary.filter((s) => s.status !== 'completed');
          return (
            <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h2 className="font-black text-white text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-sky-300" /> Informations de livraison
                </h2>
                <p className="text-slate-300">
                  Lieu : <strong className="text-white">{portalView.deliveryInfo?.location || portalView.siteLocation}</strong>
                </p>
                <p className="text-slate-300">
                  Date cible : <strong className="text-sky-300">{portalView.deliveryInfo?.targetDate || 'À confirmer'}</strong>
                </p>
                {portalView.deliveryInfo?.notes && (
                  <p className="text-slate-300 bg-slate-900/75 p-2.5 rounded-xl border border-white/10 text-[11px]">
                    {portalView.deliveryInfo.notes}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <h2 className="font-black text-white text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-sky-300" /> Prochaines étapes
                </h2>
                {upcomingStages.length === 0 ? (
                  <p className="text-slate-300 text-[11px]">
                    {portalView.stagesSummary.length > 0
                      ? 'Toutes les étapes publiées sont terminées. Préparation de la livraison finale.'
                      : `Phase actuelle : ${portalView.activeStageName || ORDER_STATUS_LABELS[portalView.orderStatus] || portalView.orderStatus}`}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {upcomingStages.map((st) => (
                      <div key={st.id} className="p-2 rounded-lg bg-slate-900/75 border border-white/10 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-white">{st.order}. {st.name}</span>
                        <span className="text-sky-300 uppercase font-bold text-[10px]">
                          {st.status === 'in_progress' ? 'En cours' : 'À venir'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Étapes publiées uniquement */}
        <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
          <h2 className="font-black text-white text-sm">Étapes publiées</h2>
          {portalView.stagesSummary.length === 0 ? (
            <p className="text-slate-400">Les étapes techniques apparaîtront ici dès leur validation et publication par ICDD.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {portalView.stagesSummary.map((st) => {
                const isDone = st.status === 'completed';
                return (
                  <div
                    key={st.id}
                    className={`p-3.5 rounded-xl border space-y-1 ${
                      isDone
                        ? 'bg-emerald-950/30 border-emerald-500/30'
                        : 'bg-slate-900/75 border-sky-400/25'
                    }`}
                  >
                    <div className="font-bold text-white">{st.order}. {st.name}</div>
                    <div className={`text-[10px] uppercase font-bold ${isDone ? 'text-emerald-300' : 'text-sky-300'}`}>
                      {isDone ? 'Terminée ✓' : st.status === 'in_progress' ? 'En cours' : st.status}
                    </div>
                    {st.clientNote && <p className="text-slate-300 text-[11px]">{st.clientNote}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Communications ICDD */}
        <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
          <h2 className="font-black text-white text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-sky-300" /> Communications ICDD
          </h2>
          {portalView.messages.length === 0 ? (
            <p className="text-slate-400">Aucune communication publiée.</p>
          ) : (
            portalView.messages.map((m) => (
              <div key={m.id} className="p-3.5 rounded-xl bg-slate-900/75 border border-white/10 space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="font-bold text-white">{m.title}</span>
                  <span className="text-slate-400 text-[10px]">{m.date}</span>
                </div>
                <p className="text-slate-300">{m.body}</p>
              </div>
            ))
          )}
        </div>

        {/* Galerie photos autorisées */}
        {portalView.approvedMediaUrls.length > 0 && (
          <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
            <h2 className="font-black text-white text-sm flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-sky-300" /> Photos publiées ({portalView.approvedMediaUrls.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {portalView.approvedMediaUrls.map((media, idx) => (
                <div key={idx} className="rounded-xl overflow-hidden bg-slate-900 border border-white/10">
                  <img src={media.url} alt={media.title} className="w-full h-40 object-cover" referrerPolicy="no-referrer" />
                  <div className="p-2.5">
                    <div className="font-bold text-white text-[11px]">{media.title}</div>
                    <div className="text-slate-400 text-[10px]">{media.date}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Évaluations AFTER_MISSION */}
        <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
          <h2 className="font-black text-white text-sm flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-300" /> Évaluations des intervenants (après mission validée)
          </h2>
          {portalView.eligibleReviews.length === 0 ? (
            <p className="text-slate-400">
              Vous pourrez noter les travailleurs ayant réellement collaboré sur votre chantier dès qu’une mission sera terminée et validée.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {portalView.eligibleReviews.map((target) => {
                const key = `${target.missionId}_${target.workerId}`;
                const alreadyDone = submittedKeys.includes(key);
                return (
                  <div key={key} className="p-3.5 rounded-xl bg-slate-900/75 border border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono text-[10px] text-sky-300 font-bold">{target.missionCode}</div>
                      <div className="font-bold text-white">{target.workerName}</div>
                      <div className="text-slate-400 text-[11px]">{target.missionTitle}</div>
                    </div>
                    {alreadyDone ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">
                        Évalué ✓
                      </span>
                    ) : (
                      <button
                        onClick={() => setReviewTarget(target)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
                      >
                        Évaluer
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Assistance */}
        <div className="p-4 rounded-2xl bg-slate-950/75 border border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-300">
            <Phone className="w-4 h-4 text-sky-300" />
            <span>Une question sur votre chantier ? Contactez l’équipe ICDD.</span>
          </div>
          <button
            onClick={() => onNavigate('contact')}
            className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
          >
            Assistance ICDD
          </button>
        </div>
      </div>

      {/* AFTER_MISSION REVIEW MODAL */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleSubmitReview} className="bg-slate-950 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 text-xs shadow-2xl">
            <h3 className="text-base font-black text-white">
              Évaluer {reviewTarget.workerName} ({reviewTarget.missionCode})
            </h3>
            {(
              [
                ['overall', 'Note générale'],
                ['quality', 'Qualité du travail'],
                ['professionalism', 'Professionnalisme'],
                ['punctuality', 'Ponctualité'],
                ['communication', 'Communication'],
                ['compliance', 'Respect des consignes'],
              ] as const
            ).map(([field, label]) => (
              <div key={field} className="flex items-center justify-between gap-3">
                <span className="text-slate-200 font-semibold">{label}</span>
                <select
                  value={ratings[field]}
                  onChange={(e) => setRatings({ ...ratings, [field]: Number(e.target.value) })}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/20 text-amber-300 font-bold"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} / 5 ★</option>
                  ))}
                </select>
              </div>
            ))}
            <textarea
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Commentaire facultatif..."
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-white"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
              >
                {submittingReview ? 'Envoi...' : 'Envoyer mon avis'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
