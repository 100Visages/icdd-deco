import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Project } from '../types';
import { RealisationPhotoItem } from '../data/projects';
import {
  X,
  Bookmark,
  MessageCircle,
  Heart,
  Maximize2,
  Minimize2,
  ShoppingBag,
  CheckCircle2,
  Loader2,
  Send,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLikes } from '../utils/useLikes';
import { createDirectOrder } from '../utils/useAppData';
import {
  buildProjectWhatsAppMessage,
  buildRealisationPhotoWhatsAppMessage,
  buildDirectOrderWhatsAppMessage,
  openWhatsAppChat,
} from '../utils/whatsapp';

interface ProjectDetailModalProps {
  project: Project | null;
  photoItems?: RealisationPhotoItem[];
  initialPhotoIndex?: number;
  onClose: () => void;
  onRequestSimilar: (project: Project) => void;
}

export const ProjectDetailModal: React.FC<ProjectDetailModalProps> = ({
  project,
  photoItems,
  initialPhotoIndex = 0,
  onClose,
}) => {
  const { user, isFavorite, toggleFavorite } = useAuth();
  const { isLiked, getLikesCount, toggleLike } = useLikes();

  const isGalleryMode = Boolean(photoItems && photoItems.length > 0);

  const [activeIndex, setActiveIndex] = useState<number>(initialPhotoIndex);
  const [imageFit, setImageFit] = useState<'contain' | 'cover'>('cover');
  const [isOrderBtnCompact, setIsOrderBtnCompact] = useState(false);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // État du formulaire de Commande Directe
  const [isOrderSheetOpen, setIsOrderSheetOpen] = useState(false);
  const [clientName, setClientName] = useState(user?.displayName || '');
  const [clientPhone, setClientPhone] = useState('');
  const [commune, setCommune] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [confirmedOrderRef, setConfirmedOrderRef] = useState<string | null>(null);

  // Synchronise l'index initial à l'ouverture
  useEffect(() => {
    setActiveIndex(initialPhotoIndex);
    setImageFit('cover');
    setIsOrderSheetOpen(false);
    setConfirmedOrderRef(null);
    setOrderError(null);
  }, [project?.id, initialPhotoIndex, isGalleryMode]);

  // Rétrécit le bouton Commander après 1 seconde pour ne laisser que le prix
  useEffect(() => {
    setIsOrderBtnCompact(false);
    const timer = window.setTimeout(() => {
      setIsOrderBtnCompact(true);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [project?.id, activeIndex]);

  // Pré-remplir le nom si l'utilisateur est connecté
  useEffect(() => {
    if (user?.displayName && !clientName) {
      setClientName(user.displayName);
    }
  }, [user?.displayName, clientName]);

  // Liste unifiée des médias à afficher
  const mediaEntries = useMemo(() => {
    if (isGalleryMode && photoItems) {
      return photoItems.map((item) => ({
        src: item.image,
        photoItem: item,
        project: item.project,
      }));
    }
    if (!project) return [];
    const uniqueImgs: string[] = [];
    const seen = new Set<string>();
    [project.coverImage, ...(project.galleryImages || [])].forEach((img) => {
      if (img && !seen.has(img)) {
        seen.add(img);
        uniqueImgs.push(img);
      }
    });
    return uniqueImgs.map((src) => ({
      src,
      photoItem: undefined as RealisationPhotoItem | undefined,
      project,
    }));
  }, [isGalleryMode, photoItems, project]);

  const totalMedia = mediaEntries.length;
  const safeIndex = totalMedia > 0 ? Math.min(Math.max(activeIndex, 0), totalMedia - 1) : 0;
  const activeEntry = mediaEntries[safeIndex];
  const currentProject = activeEntry?.project || project;

  // Fait défiler la miniature active au centre du rail
  useEffect(() => {
    const activeThumb = thumbRefs.current[safeIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [safeIndex]);

  // Navigation clavier (Échap, Flèche gauche, Flèche droite)
  useEffect(() => {
    if (!currentProject) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isOrderSheetOpen) {
          setIsOrderSheetOpen(false);
          setConfirmedOrderRef(null);
          setOrderError(null);
        } else {
          onClose();
        }
        return;
      }

      if (isOrderSheetOpen) return;

      if (e.key === 'ArrowRight' && totalMedia > 1) {
        setActiveIndex((prev) => (prev + 1) % totalMedia);
      } else if (e.key === 'ArrowLeft' && totalMedia > 1) {
        setActiveIndex((prev) => (prev - 1 + totalMedia) % totalMedia);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentProject, totalMedia, onClose, isOrderSheetOpen]);

  if (!currentProject || !activeEntry) return null;

  const likeTargetId = activeEntry.photoItem ? activeEntry.photoItem.id : currentProject.id;
  const displayTitle =
    activeEntry.photoItem?.title || currentProject.title.split('–')[0].trim();
  const displayPrice =
    activeEntry.photoItem?.startingPrice ?? currentProject.startingPrice;
  const displayCategory =
    activeEntry.photoItem?.mainCategory || currentProject.mainCategory;
  const displayLocation =
    activeEntry.photoItem?.location || currentProject.location;

  const formattedPrice =
    typeof displayPrice === 'number' && displayPrice > 0
      ? `Dès ${displayPrice.toLocaleString('fr-FR')} $`
      : currentProject.budgetRange || 'Sur devis';

  const liked = isLiked(likeTargetId);
  const likesCount = getLikesCount(likeTargetId);
  const favorited = isFavorite(currentProject.id);

  const handleDirectWhatsApp = () => {
    if (activeEntry.photoItem) {
      const msg = buildRealisationPhotoWhatsAppMessage(activeEntry.photoItem);
      openWhatsAppChat(msg);
    } else {
      const msg = buildProjectWhatsAppMessage(currentProject, activeEntry.src);
      openWhatsAppChat(msg);
    }
  };

  const handleOpenOrderSheet = () => {
    setConfirmedOrderRef(null);
    setOrderError(null);
    setIsOrderSheetOpen(true);
  };

  const handleCloseOrderSheet = () => {
    setIsOrderSheetOpen(false);
    setOrderError(null);
  };

  const handleSubmitDirectOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError(null);

    const trimmedName = clientName.trim();
    const trimmedPhone = clientPhone.trim();
    const trimmedCommune = commune.trim();

    if (!trimmedName || !trimmedPhone || !trimmedCommune) {
      setOrderError('Merci de renseigner votre nom, numéro WhatsApp et commune.');
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const orderId = await createDirectOrder({
        userId: user?.uid || 'guest',
        itemId: likeTargetId,
        title: displayTitle,
        category: String(displayCategory),
        imageUrl: activeEntry.src,
        clientName: trimmedName,
        clientPhone: trimmedPhone,
        commune: trimmedCommune,
        notes: notes.trim() || undefined,
        estimatedPrice: typeof displayPrice === 'number' ? displayPrice : undefined,
      });
      setConfirmedOrderRef(orderId);
    } catch {
      setOrderError("Impossible d'enregistrer la commande pour le moment. Vous pouvez commander via WhatsApp.");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleConfirmOrderOnWhatsApp = () => {
    if (!confirmedOrderRef) return;
    const msg = buildDirectOrderWhatsAppMessage({
      orderRef: confirmedOrderRef,
      title: displayTitle,
      category: String(displayCategory),
      imageUrl: activeEntry.src,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      commune: commune.trim(),
      notes: notes.trim() || undefined,
      estimatedPrice: typeof displayPrice === 'number' ? displayPrice : undefined,
    });
    openWhatsAppChat(msg);
  };

  const formattedIndex = String(safeIndex + 1).padStart(2, '0');
  const formattedTotal = String(totalMedia).padStart(2, '0');

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#050811]/92 backdrop-blur-2xl animate-in fade-in duration-200 p-2.5 sm:p-5 lg:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
    >
      {/* Arrière-plan flouté atmosphérique global */}
      <img
        src={activeEntry.src}
        alt=""
        aria-hidden="true"
        className="fixed inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-25 pointer-events-none select-none"
        referrerPolicy="no-referrer"
      />

      {/* Conteneur principal centré : En-tête discret + Cadre Image Principal + Galerie miniatures floutée */}
      <div
        className="relative z-10 w-full h-full max-w-[1380px] flex flex-col gap-3 sm:gap-3.5 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* BARRE SUPÉRIEURE MINIMALISTE (GLASSMORPHISM) */}
        <header className="shrink-0 h-12 sm:h-13 px-3.5 sm:px-5 rounded-2xl bg-slate-950/45 backdrop-blur-xl border border-white/12 flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300 min-w-0">
            <span className="text-[#00D7FF] truncate">{displayCategory}</span>
            <span className="text-white/25 hidden sm:inline">·</span>
            <span className="text-slate-300 truncate hidden sm:inline">{displayLocation}</span>
            <span className="text-white/25">·</span>
            <span className="font-mono tabular-nums text-white/85 shrink-0">
              {formattedIndex} / {formattedTotal}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImageFit((prev) => (prev === 'contain' ? 'cover' : 'contain'))}
              className="hidden sm:flex min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-white/90 text-[11px] font-medium border border-white/12 items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title={imageFit === 'contain' ? 'Remplir le cadre' : 'Afficher la photo entière'}
            >
              {imageFit === 'contain' ? (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#00D7FF]" />
                  <span>Plein cadre</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#00D7FF]" />
                  <span>Vue complète</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
              aria-label="Fermer"
              title="Fermer (Échap)"
            >
              <span className="hidden sm:inline">Fermer</span>
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* CADRE PRINCIPAL DE L'IMAGE AVEC FLOU EN ARRIÈRE-PLAN ET SUPERPOSITIONS EN BAS */}
        <div className="relative flex-1 min-h-0 rounded-[24px] sm:rounded-[28px] overflow-hidden border border-white/15 bg-slate-950/55 shadow-[0_30px_90px_-15px_rgba(0,0,0,0.85)] flex items-center justify-center select-none">
          {/* Effet de flou en arrière-plan à l'intérieur du cadre pour faire ressortir la photo et les éléments */}
          <img
            src={activeEntry.src}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-115 blur-2xl opacity-55 saturate-125 pointer-events-none"
            referrerPolicy="no-referrer"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-slate-950/30 backdrop-blur-md pointer-events-none"
          />

          {/* Photographie principale occupant tout le cadre */}
          <div
            className={`relative z-10 w-full h-full flex items-center justify-center transition-all duration-300 ${
              imageFit === 'cover' ? 'p-0' : 'p-3 sm:p-6 lg:p-8 pb-24 sm:pb-24'
            }`}
          >
            <img
              key={activeEntry.src}
              src={activeEntry.src}
              alt={`${displayTitle} – ${displayLocation}`}
              className={`w-full h-full transition-all duration-300 ${
                imageFit === 'cover'
                  ? 'object-cover'
                  : 'object-contain rounded-xl sm:rounded-2xl drop-shadow-[0_22px_45px_rgba(0,0,0,0.65)]'
              }`}
              referrerPolicy="no-referrer"
            />
          </div>

          {/* Voile dégradé mesuré en bas pour garantir une lisibilité parfaite des éléments posés sur la photo */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-44 sm:h-48 z-20 bg-gradient-to-t from-[#040710]/92 via-[#040710]/50 to-transparent pointer-events-none"
          />

          {/* DISPOSITION SUR LA PHOTO (EN BAS) : GAUCHE (Like, WhatsApp, Enregistrer verticaux) | DROITE (Nom + Bouton Commander rétractable vers prix) */}
          <div className="absolute inset-x-0 bottom-0 z-30 p-3 sm:p-5 flex flex-row items-end justify-between gap-2.5 sm:gap-4">
            {/* EN BAS À GAUCHE : Like, WhatsApp, Enregistrer alignés verticalement, compacts et plus transparents */}
            <div className="inline-flex flex-col items-center gap-1 p-1 rounded-2xl bg-slate-950/28 backdrop-blur-xl border border-white/15 shadow-lg shrink-0">
              <button
                type="button"
                onClick={() => toggleLike(likeTargetId)}
                aria-label={liked ? "Retirer le J'aime" : "J'aime cette réalisation"}
                title={liked ? "Retirer le J'aime" : "J'aime cette réalisation"}
                className={`w-10 py-1.5 px-1 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer active:scale-95 shrink-0 ${
                  liked
                    ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                    : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/10 text-white'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 shrink-0 ${liked ? 'fill-rose-400 text-rose-400' : 'text-rose-400'}`} />
                <span className="font-mono text-[9px] leading-none tabular-nums">{likesCount}</span>
              </button>

              <button
                type="button"
                onClick={handleDirectWhatsApp}
                aria-label="Discuter sur WhatsApp"
                title="Discuter sur WhatsApp"
                className="w-10 h-10 rounded-xl bg-emerald-600/60 hover:bg-emerald-500/80 border border-emerald-400/30 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => toggleFavorite(currentProject)}
                aria-label={favorited ? 'Retirer des favoris' : 'Enregistrer'}
                title={favorited ? 'Enregistrer (ajouté)' : 'Enregistrer dans mes favoris'}
                className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0 ${
                  favorited
                    ? 'bg-[#005EA6]/35 border-[#00D7FF]/45 text-[#7BE3FF]'
                    : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/10 text-white'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 shrink-0 ${favorited ? 'fill-[#00D7FF] text-[#00D7FF]' : ''}`} />
              </button>
            </div>

            {/* EN BAS À DROITE : Nom de la réalisation juste au-dessus du bouton Commander qui rétrécit au prix seul après 1s */}
            <div className="flex flex-col items-end text-right min-w-0 flex-1 max-w-[65%] sm:max-w-[54%]">
              <div className="mb-1.5 px-2.5 py-1 rounded-xl bg-slate-950/28 backdrop-blur-xl border border-white/15 shadow-md max-w-full">
                <h2 className="text-xs sm:text-base font-bold text-white tracking-tight leading-snug truncate">
                  {displayTitle}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleOpenOrderSheet}
                aria-label={`Commander maintenant — ${formattedPrice}`}
                title={`Commander maintenant — ${formattedPrice}`}
                className={`min-h-[38px] sm:min-h-[40px] py-1.5 rounded-xl bg-[#005EA6]/75 hover:bg-[#0074cc]/90 backdrop-blur-xl border border-[#00D7FF]/35 text-white text-xs font-bold tracking-wide inline-flex items-center justify-center transition-all duration-500 ease-in-out cursor-pointer active:scale-[0.98] shadow-[0_10px_28px_-6px_rgba(0,94,166,0.55)] whitespace-nowrap overflow-hidden ${
                  isOrderBtnCompact ? 'px-3.5 gap-0' : 'px-3 sm:px-4 gap-2'
                }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 overflow-hidden transition-all duration-500 ease-in-out ${
                    isOrderBtnCompact ? 'max-w-0 opacity-0' : 'max-w-[200px] opacity-100'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-200 shrink-0" />
                  <span>Commander maintenant</span>
                </span>
                <span
                  className={`text-[#7BE3FF] font-extrabold tabular-nums transition-all duration-500 ease-in-out ${
                    isOrderBtnCompact ? 'pl-0 border-l-0' : 'pl-2 border-l border-white/25'
                  }`}
                >
                  {formattedPrice}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* GALERIE DES MINIATURES EN BAS : CONTENEUR ARRONDI GLASSMORPHISM ICDD */}
        <div className="shrink-0 flex justify-center">
          <div className="max-w-full rounded-[22px] bg-slate-950/25 backdrop-blur-xl border border-white/12 px-2.5 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.4)] flex items-center gap-2 overflow-x-auto custom-scrollbar">
            {mediaEntries.map((entry, idx) => {
              const isSelected = idx === safeIndex;
              const thumbAlt = entry.photoItem?.title || `Vue ${idx + 1}`;
              return (
                <button
                  key={`${entry.src}-${idx}`}
                  ref={(el) => {
                    thumbRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={thumbAlt}
                  className={`relative w-14 h-10 sm:w-16 sm:h-11 rounded-xl overflow-hidden shrink-0 transition-all cursor-pointer border ${
                    isSelected
                      ? 'border-[#00D7FF] ring-2 ring-[#00D7FF]/45 opacity-100 scale-[1.04]'
                      : 'border-white/15 opacity-55 hover:opacity-90'
                  }`}
                >
                  <img
                    src={entry.src}
                    alt={thumbAlt}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* ================================================================= */}
        {/* FEUILLE LÉGÈRE DE COMMANDE DIRECTE                                */}
        {/* ================================================================= */}
        {isOrderSheetOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            onClick={handleCloseOrderSheet}
          >
            <div
              className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto custom-scrollbar bg-slate-950/92 backdrop-blur-2xl border border-white/15 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              {/* En-tête fiche commande */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={activeEntry.src}
                    alt={displayTitle}
                    className="w-14 h-14 rounded-xl object-cover border border-white/15 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#00D7FF] block">
                      {displayCategory}
                    </span>
                    <h3 className="text-sm font-bold text-white truncate">{displayTitle}</h3>
                    <span className="text-xs font-semibold text-slate-300 tabular-nums">
                      {formattedPrice}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCloseOrderSheet}
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="Fermer la commande"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {confirmedOrderRef ? (
                <div className="space-y-4 pt-2">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                    <p className="text-sm font-bold text-white">Commande enregistrée</p>
                    <p className="text-xs text-slate-300">
                      Référence : <span className="font-mono text-[#00D7FF]">{confirmedOrderRef}</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      Notre équipe vous contacte rapidement au {clientPhone}.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmOrderOnWhatsApp}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Confirmer sur WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseOrderSheet}
                      className="min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitDirectOrder} className="space-y-3 text-xs">
                  {orderError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                      {orderError}
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Nom complet *
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        placeholder="Votre nom"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Téléphone / WhatsApp *
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        placeholder="Ex : +243 89..."
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Commune / Quartier *
                    </label>
                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        placeholder="Ex : Gombe, Ngaliema, Limete..."
                        value={commune}
                        onChange={(e) => setCommune(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Précision rapide (optionnel)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Dimensions souhaitées ou disponibilité..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingOrder}
                    className="w-full min-h-[44px] rounded-xl bg-[#005EA6] hover:bg-[#0070c7] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    {isSubmittingOrder ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Envoi en cours...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Valider la commande directe</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
