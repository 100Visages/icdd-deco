import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { NavTab, Project, SiteSlide, SiteSlidePlacement } from '../../types';
import {
  checkSupabaseStorageConnection,
  resetSupabaseBucketCache,
  uploadFileToSupabase,
} from '../../lib/supabase';
import { MEDIA_PRESETS, uploadDataUrlToSupabase } from '../../services/MediaService';
import { ImageUploadButton } from './ImageUploadButton';

export const SLIDE_PLACEMENT_OPTIONS: Array<{
  value: SiteSlidePlacement;
  label: string;
  hint: string;
}> = [
  { value: 'accueil_hero', label: 'Accueil — Hero (haut)', hint: 'Intégré au diaporama principal tout en haut' },
  { value: 'accueil_middle', label: 'Accueil — Milieu de page', hint: 'Bandeau carrousel au centre de l’accueil' },
  { value: 'accueil_bottom', label: 'Accueil — Bas de page', hint: 'Bandeau carrousel avant la section contact' },
  { value: 'realisations', label: 'Page Réalisations', hint: 'Affiché en haut du portfolio' },
  { value: 'services', label: 'Page Services', hint: 'Affiché en haut des services' },
  { value: 'shop', label: 'Page Boutique (Shop)', hint: 'Affiché en haut de la boutique' },
  { value: 'contact', label: 'Page Contact', hint: 'Affiché sur la page contact' },
  { value: 'all_pages', label: 'Toutes les pages publiques', hint: 'Bannière partagée sur toutes les pages' },
];

const CTA_TARGET_OPTIONS: Array<{ value: NavTab; label: string }> = [
  { value: 'realisations', label: 'Réalisations' },
  { value: 'services', label: 'Services' },
  { value: 'shop', label: 'Boutique' },
  { value: 'contact', label: 'Contact' },
  { value: 'accueil', label: 'Accueil' },
  { value: 'musala_client', label: 'Suivi Client Musala' },
];

interface AdminSlidesManagerProps {
  slides: SiteSlide[];
  loading: boolean;
  rulesError: string | null;
  realisations: Project[];
  autoCreateSignal?: { placement: SiteSlidePlacement; nonce: number } | null;
  onSaveSlide: (slide: Omit<SiteSlide, 'updatedAt' | 'updatedBy'>) => Promise<string>;
  onDeleteSlide: (slideId: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type SlideDraft = Omit<SiteSlide, 'updatedAt' | 'updatedBy'>;

function makeEmptySlide(count: number, defaultPlacement: SiteSlidePlacement): SlideDraft {
  return {
    id: '',
    title: '',
    subtitle: '',
    category: 'ICDD • Mise en avant',
    location: 'Gombe, Kinshasa',
    image: '',
    placement: defaultPlacement,
    ctaLabel: '',
    ctaTarget: 'realisations',
    projectId: '',
    displayOrder: count + 1,
    published: true,
  };
}

export const AdminSlidesManager: React.FC<AdminSlidesManagerProps> = ({
  slides,
  loading,
  rulesError,
  realisations,
  autoCreateSignal,
  onSaveSlide,
  onDeleteSlide,
  onNotify,
}) => {
  const [placementFilter, setPlacementFilter] = useState<'all' | SiteSlidePlacement>('all');
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<SlideDraft>(() => makeEmptySlide(0, 'accueil_middle'));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMeta, setUploadMeta] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [storageStatus, setStorageStatus] = useState<{
    checked: boolean;
    hasUploadableBucket: boolean;
    message: string;
  }>({ checked: false, hasUploadableBucket: false, message: 'Vérification du stockage…' });

  const formCardRef = useRef<HTMLDivElement | null>(null);

  const refreshStorageStatus = async (forceReset = false) => {
    if (forceReset) resetSupabaseBucketCache();
    setStorageStatus({ checked: false, hasUploadableBucket: false, message: 'Vérification du stockage…' });
    const res = await checkSupabaseStorageConnection();
    setStorageStatus({
      checked: true,
      hasUploadableBucket: res.hasUploadableBucket,
      message: res.message,
    });
  };

  useEffect(() => {
    refreshStorageStatus(false);
  }, []);

  const scrollToForm = () => {
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openCreate = (forcedPlacement?: SiteSlidePlacement) => {
    const defPlacement: SiteSlidePlacement =
      forcedPlacement || (placementFilter === 'all' ? 'accueil_middle' : placementFilter);
    setDraft(makeEmptySlide(slides.length, defPlacement));
    setUploadMeta(null);
    setFormError(null);
    setPreviewError(false);
    setShowForm(true);
    scrollToForm();
  };

  useEffect(() => {
    if (autoCreateSignal?.nonce) {
      openCreate(autoCreateSignal.placement);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCreateSignal?.nonce]);

  const openEdit = (s: SiteSlide) => {
    setDraft({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle || '',
      category: s.category || '',
      location: s.location || '',
      image: s.image || '',
      placement: s.placement,
      ctaLabel: s.ctaLabel || '',
      ctaTarget: s.ctaTarget || 'realisations',
      projectId: s.projectId || '',
      displayOrder: s.displayOrder ?? 1,
      published: s.published !== false,
    });
    setUploadMeta(null);
    setFormError(null);
    setPreviewError(false);
    setShowForm(true);
    scrollToForm();
  };

  const filteredSlides = useMemo(() => {
    return slides
      .filter((s) => placementFilter === 'all' || s.placement === placementFilter)
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [slides, placementFilter]);

  const handleFileSelected = async (file: File) => {
    setUploading(true);
    setPreviewError(false);
    setFormError(null);
    setUploadMeta(null);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'slides');
      setDraft((prev) => ({ ...prev, image: res.url }));
      const sizeKb = Math.round((res.byteSize || 0) / 1024);
      const msg = `Image envoyée sur Supabase (${res.bucket} · ${sizeKb} Ko) — prête à publier.`;
      setUploadMeta({ text: msg, tone: 'success' });
      onNotify(msg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur import image.';
      setUploadMeta({ text: msg, tone: 'error' });
      onNotify(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!draft.title.trim()) {
      setFormError('Le titre du slide est obligatoire.');
      return;
    }
    if (!draft.image.trim()) {
      setFormError('Importez une image depuis votre appareil ou renseignez une URL valide.');
      return;
    }
    setSaving(true);
    try {
      let nextImage = draft.image.trim();
      let migrated = false;
      if (nextImage.startsWith('data:')) {
        const ref = await uploadDataUrlToSupabase({
          dataUrl: nextImage,
          folder: 'slides',
          baseName: `slide-${draft.placement}`,
          preset: MEDIA_PRESETS.slide,
        });
        nextImage = ref.url;
        migrated = true;
      } else if (nextImage.length > 250000) {
        setFormError('URL image invalide ou trop longue. Cliquez sur « Importer une image » pour l’envoyer sur Supabase Storage.');
        return;
      }
      await onSaveSlide({ ...draft, image: nextImage });
      setShowForm(false);
      setUploadMeta(null);
      onNotify(
        migrated
          ? 'Slide transféré vers Supabase Storage (icdd-storage) et publié.'
          : draft.id
          ? 'Slide mis à jour et publié.'
          : 'Nouveau slide créé et publié.',
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur sauvegarde slide.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const moveOrder = async (slide: SiteSlide, delta: number) => {
    const nextOrder = Math.max(0, (slide.displayOrder ?? 1) + delta);
    try {
      await onSaveSlide({
        ...slide,
        displayOrder: nextOrder,
      });
      onNotify('Ordre du slide mis à jour.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Impossible de déplacer ce slide.', 'error');
    }
  };

  const placementLabel = (value: SiteSlidePlacement) =>
    SLIDE_PLACEMENT_OPTIONS.find((o) => o.value === value)?.label || value;

  return (
    <div className="space-y-4">
      {rulesError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{rulesError}</span>
        </div>
      )}

      {/* Storage diagnostic bar */}
      <div
        className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
          !storageStatus.checked
            ? 'bg-slate-900/70 border-white/10 text-slate-300'
            : storageStatus.hasUploadableBucket
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
            : 'bg-sky-500/10 border-sky-500/30 text-sky-100'
        }`}
      >
        <div className="flex items-start gap-2">
          {storageStatus.hasUploadableBucket ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Layers className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          )}
          <span>
            <strong>Stockage images :</strong> {storageStatus.message}
          </span>
        </div>
        <button
          type="button"
          onClick={() => refreshStorageStatus(true)}
          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          Revérifier
        </button>
      </div>

      {/* Header + Create Button */}
      <div className="rounded-2xl bg-slate-900/85 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#00D7FF]" />
            Slides personnalisés multi-pages ({slides.length})
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Créez et placez un slide n’importe où : haut, milieu ou bas de l’Accueil, Réalisations, Services, Boutique, Contact ou toutes les pages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreate()}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-lg"
        >
          <Plus className="w-4 h-4" />
          Créer un slide
        </button>
      </div>

      {/* INLINE Create / Edit Form (always visible, never clipped by overflow/iframe/z-index) */}
      {showForm && (
        <div
          ref={formCardRef}
          className="rounded-2xl bg-slate-900 border-2 border-sky-400/50 shadow-2xl overflow-hidden text-slate-100"
        >
          <div className="px-5 py-3.5 bg-slate-950/70 border-b border-white/10 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-extrabold text-white">
                {draft.id ? 'Modifier le slide' : 'Nouveau slide personnalisé'}
              </h4>
              <p className="text-[11px] text-slate-400">
                Choisissez l’emplacement, importez votre photo puis cliquez sur « Publier le slide ».
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Fermer le formulaire"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {formError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Emplacement du slide *
                </label>
                <select
                  value={draft.placement}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, placement: e.target.value as SiteSlidePlacement }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                >
                  {SLIDE_PLACEMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.hint}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Titre *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex: Offre spéciale Rénovation Salon"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Image du slide *
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={draft.image}
                  onChange={(e) => {
                    setPreviewError(false);
                    setUploadMeta(null);
                    setDraft((p) => ({ ...p, image: e.target.value }));
                  }}
                  placeholder="Collez une URL https://... ou cliquez sur « Importer une image »"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
                <ImageUploadButton
                  onFileSelected={handleFileSelected}
                  uploading={uploading}
                  label="Importer une image"
                />
              </div>
              {uploadMeta && (
                <p
                  className={`text-[11px] mt-1.5 font-medium ${
                    uploadMeta.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {uploadMeta.text}
                </p>
              )}
              {draft.image && (
                <div className="mt-2.5 relative h-40 rounded-xl overflow-hidden bg-slate-950 border border-white/10">
                  {previewError ? (
                    <div className="h-full flex items-center justify-center text-xs text-rose-300 px-4 text-center">
                      Aperçu impossible — vérifiez l’URL ou importez une photo JPG / PNG / WEBP depuis votre appareil.
                    </div>
                  ) : (
                    <img
                      src={draft.image}
                      alt="Aperçu du slide"
                      onError={() => setPreviewError(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Sous-titre</label>
              <textarea
                rows={2}
                maxLength={300}
                value={draft.subtitle}
                onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                placeholder="Texte court affiché sous le titre..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Badge / Catégorie</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.category}
                  onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                  placeholder="Ex: Nouveauté"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Lieu / Adresse</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.location}
                  onChange={(e) => setDraft((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Gombe, Kinshasa"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Bouton (optionnel)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.ctaLabel || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, ctaLabel: e.target.value }))}
                  placeholder="Ex: Découvrir"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Page cible du bouton
                </label>
                <select
                  value={draft.ctaTarget || 'realisations'}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, ctaTarget: e.target.value as NavTab }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                >
                  {CTA_TARGET_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-slate-300 shrink-0">Ordre :</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={draft.displayOrder}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, displayOrder: Number(e.target.value) || 0 }))
                  }
                  className="w-24 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer ml-2">
                  <input
                    type="checkbox"
                    checked={draft.published !== false}
                    onChange={(e) => setDraft((p) => ({ ...p, published: e.target.checked }))}
                  />
                  Publié
                </label>
              </div>

              {draft.placement === 'accueil_hero' && realisations.length > 0 && (
                <div>
                  <select
                    value={draft.projectId || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, projectId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                  >
                    <option value="">Réalisation liée (optionnel)</option>
                    {realisations.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/10 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {draft.id ? 'Enregistrer les modifications' : 'Publier le slide'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Placement filter pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setPlacementFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
            placementFilter === 'all'
              ? 'bg-[#005EA6] text-white border-sky-400/50'
              : 'bg-slate-950/70 text-slate-300 border-white/10 hover:text-white'
          }`}
        >
          Tous ({slides.length})
        </button>
        {SLIDE_PLACEMENT_OPTIONS.map((opt) => {
          const count = slides.filter((s) => s.placement === opt.value).length;
          const active = placementFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPlacementFilter(opt.value)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                active
                  ? 'bg-[#005EA6] text-white border-sky-400/50'
                  : 'bg-slate-950/70 text-slate-300 border-white/10 hover:text-white'
              }`}
            >
              {opt.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Slides Grid */}
      {loading ? (
        <div className="py-12 flex items-center justify-center text-slate-400 text-xs gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Chargement des slides...
        </div>
      ) : filteredSlides.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-dashed border-white/15 p-10 text-center space-y-3">
          <ImageIcon className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-200">
            Aucun slide personnalisé pour cet emplacement.
          </p>
          <button
            type="button"
            onClick={() => openCreate()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Créer mon premier slide
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSlides.map((slide) => (
            <div
              key={slide.id}
              className="rounded-2xl bg-slate-900/85 border border-white/10 overflow-hidden flex flex-col"
            >
              <div className="relative h-44 bg-slate-950">
                <img
                  src={slide.image}
                  alt={slide.title}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                  }}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-slate-950/85 border border-sky-400/35 text-[10px] font-bold text-[#00D7FF]">
                    {placementLabel(slide.placement)}
                  </span>
                  {slide.published === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 font-bold text-[10px]">
                      Masqué
                    </span>
                  )}
                </div>
                <div className="absolute bottom-2.5 left-3 right-3 text-[11px] text-slate-200 flex items-center justify-between gap-2">
                  <span className="font-mono text-sky-300">Ordre #{slide.displayOrder}</span>
                  {slide.image?.startsWith('data:') && (
                    <button
                      type="button"
                      onClick={() => {
                        uploadDataUrlToSupabase({
                          dataUrl: slide.image,
                          folder: 'slides',
                          baseName: `slide-${slide.id}`,
                          preset: MEDIA_PRESETS.slide,
                        })
                          .then((ref) => onSaveSlide({ ...slide, image: ref.url }))
                          .then(() => onNotify('Slide transféré vers Supabase Storage (icdd-storage).', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur transfert Supabase.', 'error'));
                      }}
                      className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                    >
                      Transférer sur Supabase ({Math.round(slide.image.length / 1024)} Ko)
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <h5 className="text-sm font-bold text-white line-clamp-1">{slide.title}</h5>
                  {slide.subtitle && (
                    <p className="text-xs text-slate-400 line-clamp-2">{slide.subtitle}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-300">
                    {slide.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#00D7FF]" />
                        {slide.location}
                      </span>
                    )}
                    {slide.ctaLabel && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-200 text-[10px]">
                        Bouton: {slide.ctaLabel}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveOrder(slide, -1)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 cursor-pointer"
                      title="Monter"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveOrder(slide, 1)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 cursor-pointer"
                      title="Descendre"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onSaveSlide({ ...slide, published: slide.published === false })
                          .then(() => onNotify('Visibilité du slide mise à jour.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 cursor-pointer"
                      title={slide.published === false ? 'Publier' : 'Masquer'}
                    >
                      {slide.published === false ? (
                        <Eye className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-amber-300" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(slide)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300 cursor-pointer"
                      title="Modifier"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteSlide(slide.id)
                          .then(() => onNotify('Slide supprimé.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
