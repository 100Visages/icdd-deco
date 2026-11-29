import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Project } from '../types';
import { RealisationPhotoItem } from '../data/projects';
import {
  X,
  ChevronLeft,
  ChevronRight,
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
  const [imageFit, setImageFit] = useState<'contain' | 'cover'>('contain');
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
    setImageFit('contain');
    setIsOrderSheetOpen(false);
    setConfirmedOrderRef(null);
    setOrderError(null);
  }, [project?.id, initialPhotoIndex, isGalleryMode]);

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

  const handleNext = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (totalMedia <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalMedia);
  };

  const handlePrev = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (totalMedia <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalMedia) % totalMedia);
  };

  const likeTargetId = activeEntry.photoItem ? activeEntry.photoItem.id : currentProject.id;
  const displayTitle =
    activeEntry.photoItem?.title || currentProject.title.split('–')[0].trim();
  const displayPrice =
    activeEntry.photoItem?.startingPrice ?? currentProject.startingPrice;
  const displayCategory =
    activeEntry.photoItem?.mainCategory || currentProject.mainCategory;
  const displayLocation =
    activeEntry.photoItem?.location || currentProject.location;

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
      className="fixed inset-0 z-[100] flex items-center justify-center lg:p-4 bg-[#060911]/95 backdrop-blur-2xl animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
    >
      {/* Conteneur galerie pur centré sur l'image */}
      <div
        className="relative w-full h-[100dvh] lg:h-[92dvh] lg:max-h-[920px] lg:max-w-[1440px] bg-[#060912] lg:rounded-2xl border-0 lg:border lg:border-white/15 shadow-[0_30px_90px_-15px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* EN-TÊTE MINIMALISTE */}
        <header className="shrink-0 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-white/10 bg-[#070B15]/90 backdrop-blur-md z-30">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-300 min-w-0">
            <span className="text-[#00D7FF] truncate">{displayCategory}</span>
            <span className="text-white/25 hidden sm:inline">·</span>
            <span className="text-slate-300 truncate hidden sm:inline">{displayLocation}</span>
            <span className="text-white/25">·</span>
            <span className="font-mono tabular-nums text-white/80 shrink-0">
              {formattedIndex} / {formattedTotal}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImageFit((prev) => (prev === 'contain' ? 'cover' : 'contain'))}
              className="hidden sm:flex h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-white/85 hover:text-white text-[11px] font-medium border border-white/15 items-center gap-1.5 transition-colors cursor-pointer"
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
              className="h-9 px-3 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              aria-label="Fermer"
              title="Fermer (Échap)"
            >
              <span className="hidden sm:inline">Fermer</span>
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* SCÈNE PHOTO PRINCIPALE (85-90% de l'espace) */}
        <div className="relative flex-1 min-h-0 bg-[#04070E] flex items-center justify-center overflow-hidden select-none">
          {/* Halo ambiant très léger */}
          <img
            src={activeEntry.src}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-15 pointer-events-none"
            referrerPolicy="no-referrer"
          />

          {/* Photographie qui respire */}
          <img
            key={activeEntry.src}
            src={activeEntry.src}
            alt={`${displayTitle} – ${displayLocation}`}
            className={`relative z-10 w-full h-full transition-all duration-300 ${
              imageFit === 'cover' ? 'object-cover' : 'object-contain p-3 sm:p-8 lg:p-10'
            }`}
            referrerPolicy="no-referrer"
          />

          {/* Flèches Précédent / Suivant */}
          {totalMedia > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Photo précédente"
                className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-lg"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Photo suivante"
                className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 backdrop-blur-md flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-lg"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* RAIL DE MINIATURES DISCRET */}
        {totalMedia > 1 && (
          <div className="shrink-0 border-t border-white/10 bg-[#070B15]/90 px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto custom-scrollbar">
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
                  className={`relative w-14 h-10 rounded-md overflow-hidden shrink-0 transition-all cursor-pointer border ${
                    isSelected
                      ? 'border-[#00D7FF] ring-2 ring-[#00D7FF]/40 opacity-100 scale-[1.03]'
                      : 'border-white/10 opacity-45 hover:opacity-85'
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
        )}

        {/* PIED DE PAGE ÉPURÉ : TITRE COURT + PRIX + LIKE + COMMANDE DIRECTE */}
        <footer className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-white/10 bg-[#070B15] flex flex-col sm:flex-row sm:items-center justify-between gap-3 z-30">
          {/* Titre exact de la photo + tarif indicatif */}
          <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
              {displayTitle}
            </h2>
            {typeof displayPrice === 'number' && displayPrice > 0 && (
              <span className="text-xs font-semibold text-[#00D7FF] tabular-nums shrink-0">
                Dès {displayPrice} $
              </span>
            )}
          </div>

          {/* Actions directes : Like, Favori, WhatsApp, Commander directement */}
          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleLike(likeTargetId)}
                aria-label={liked ? "Retirer le J'aime" : "J'aime cette réalisation"}
                title={liked ? "Retirer le J'aime" : "J'aime cette réalisation"}
                className={`h-10 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                  liked
                    ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                }`}
              >
                <Heart className={`w-4 h-4 ${liked ? 'fill-rose-400 text-rose-400' : 'text-rose-400'}`} />
                <span className="font-mono tabular-nums">{likesCount}</span>
              </button>

              <button
                type="button"
                onClick={() => toggleFavorite(currentProject)}
                aria-label={favorited ? 'Retirer des favoris' : 'Enregistrer dans mes favoris'}
                title={favorited ? 'Retirer des favoris' : 'Enregistrer dans mes favoris'}
                className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                  favorited
                    ? 'bg-[#005EA6]/25 border-[#00D7FF]/50 text-[#00D7FF]'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${favorited ? 'fill-[#00D7FF] text-[#00D7FF]' : ''}`} />
              </button>

              <button
                type="button"
                onClick={handleDirectWhatsApp}
                aria-label="Discuter sur WhatsApp"
                title="Discuter sur WhatsApp"
                className="h-10 w-10 sm:w-auto sm:px-3 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
              >
                <MessageCircle className="w-4 h-4" />
                <span className="hidden md:inline">WhatsApp</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenOrderSheet}
              className="h-10 px-4 sm:px-5 rounded-lg bg-[#005EA6] hover:bg-[#0070c7] text-white text-xs font-bold tracking-wide flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-md"
            >
              <ShoppingBag className="w-4 h-4 text-sky-200" />
              <span>Commander directement</span>
            </button>
          </div>
        </footer>

        {/* ================================================================= */}
        {/* FEUILLE LÉGÈRE DE COMMANDE DIRECTE                                */}
        {/* ================================================================= */}
        {isOrderSheetOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={handleCloseOrderSheet}
          >
            <div
              className="w-full max-w-md bg-[#0B1220] border border-white/15 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 text-white"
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
                    {typeof displayPrice === 'number' && displayPrice > 0 && (
                      <span className="text-xs font-semibold text-slate-300 tabular-nums">
                        Dès {displayPrice} $
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCloseOrderSheet}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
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
                      className="flex-1 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Confirmer sur WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseOrderSheet}
                      className="h-11 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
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
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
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
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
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
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 text-white border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D7FF]/50"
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
                    className="w-full h-11 rounded-xl bg-[#005EA6] hover:bg-[#0070c7] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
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
