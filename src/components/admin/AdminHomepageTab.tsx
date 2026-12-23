import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Home,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DecorOffer,
  HomepageConfig,
  HomepageDomainKey,
  HomepageHeroSlide,
  Project,
  SiteSlide,
  SiteSlidePlacement,
} from '../../types';
import { uploadFileToSupabase } from '../../lib/supabase';
import { DEFAULT_HOMEPAGE_CONFIG } from '../../utils/useAppData';
import { buildRealisationPhotosFromProjects } from '../../data/projects';
import { AdminSlidesManager } from './AdminSlidesManager';
import { ImageUploadButton } from './ImageUploadButton';

interface AdminHomepageTabProps {
  config: ReturnType<typeof import('../../utils/useAppData').mergeHomepageConfig>;
  loading: boolean;
  rulesError: string | null;
  isUsingDefault: boolean;
  realisations: Project[];
  realisationsStatic: boolean;
  onSaveConfig: (next: HomepageConfig) => Promise<void>;
  onResetConfig: () => Promise<void>;
  onSaveRealisation: (p: Project) => Promise<string>;
  onDeleteRealisation: (id: string) => Promise<void>;
  onSeedRealisations: () => Promise<void>;
  siteSlides: SiteSlide[];
  siteSlidesLoading: boolean;
  siteSlidesError: string | null;
  onSaveSiteSlide: (slide: Omit<SiteSlide, 'updatedAt' | 'updatedBy'>) => Promise<string>;
  onDeleteSiteSlide: (slideId: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type SubTab = 'hero' | 'slides' | 'sections' | 'domains';

const DOMAIN_OPTIONS: { key: HomepageDomainKey; label: string; defaultAddress: string }[] = [
  { key: 'Décoration', label: 'Décoration Salons', defaultAddress: 'Gombe, Kinshasa' },
  { key: 'Bureaux', label: 'Décoration Bureau', defaultAddress: 'Gombe, Kinshasa' },
  { key: 'Cuisines', label: 'Cuisines sur Mesure', defaultAddress: 'Gombe, Kinshasa' },
  { key: 'Staff', label: 'Staff & Faux-Plafonds', defaultAddress: 'Limete, Kinshasa' },
  { key: 'Portes', label: 'Portes & Menuiserie', defaultAddress: 'Macampagne, Kinshasa' },
  { key: 'Chambres', label: 'Chambres & Suites', defaultAddress: 'Ngaliema, Kinshasa' },
  { key: 'Appartements', label: 'Appartements & Villas', defaultAddress: 'Gombe, Kinshasa' },
];

function createEmptyDomainItem(domain: HomepageDomainKey, count: number): Project {
  const dom = DOMAIN_OPTIONS.find((d) => d.key === domain);
  return {
    id: '',
    title: '',
    subtitle: `${dom?.label || domain} — Finition ICDD`,
    location: dom?.defaultAddress || 'Gombe, Kinshasa',
    area: 35,
    year: new Date().getFullYear(),
    mainCategory: domain,
    category: 'Décoration classique' as DecorOffer,
    style: 'Moderne & Épuré',
    budgetRange: '350 $ - 500 $',
    startingPrice: 450,
    priceEstimateLabel: 'Estimation devis : Dès 450 $',
    description: '',
    fullDescription: '',
    coverImage: '',
    galleryImages: [],
    services: [domain],
    specs: {
      duration: '2 semaines',
      wallSurface: '35 m²',
      finishType: 'Finitions ICDD',
      materials: ['Matériaux sélectionnés'],
      lighting: 'Éclairage indirect LED',
    },
    features: [],
    featured: true,
    published: true,
    archived: false,
    displayOrder: count + 1,
    beforeAfter: [],
  };
}

export const AdminHomepageTab: React.FC<AdminHomepageTabProps> = ({
  config,
  loading,
  rulesError,
  isUsingDefault,
  realisations,
  realisationsStatic,
  onSaveConfig,
  onResetConfig,
  onSaveRealisation,
  onDeleteRealisation,
  onSeedRealisations,
  siteSlides,
  siteSlidesLoading,
  siteSlidesError,
  onSaveSiteSlide,
  onDeleteSiteSlide,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('hero');
  const [draft, setDraft] = useState<HomepageConfig>(config);
  const [isDirty, setIsDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{ key: string; text: string; tone: 'success' | 'error' } | null>(null);
  const [autoCreateSignal, setAutoCreateSignal] = useState<{ placement: SiteSlidePlacement; nonce: number } | null>(null);
  const [seedingRealisations, setSeedingRealisations] = useState(false);

  const isDirtyRef = useRef(false);
  const draftRef = useRef<HomepageConfig>(config);
  draftRef.current = draft;

  // Domain Showcase quick manager state
  const [selectedDomain, setSelectedDomain] = useState<HomepageDomainKey>('Décoration');
  const [showDomainForm, setShowDomainForm] = useState(false);
  const [domainForm, setDomainForm] = useState<Project>(createEmptyDomainItem('Décoration', realisations.length));
  const [domainSaving, setDomainSaving] = useState(false);
  const [domainUploading, setDomainUploading] = useState(false);

  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraft(config);
      draftRef.current = config;
    }
  }, [config]);

  const markDirty = (dirty: boolean) => {
    isDirtyRef.current = dirty;
    setIsDirty(dirty);
  };

  const commitDraft = (updater: (prev: HomepageConfig) => HomepageConfig) => {
    const next = updater(draftRef.current);
    draftRef.current = next;
    markDirty(true);
    setSaveError(null);
    setDraft(next);
    return next;
  };

  const discardDraft = () => {
    markDirty(false);
    setSaveError(null);
    setUploadNotice(null);
    draftRef.current = config;
    setDraft(config);
  };

  const estimatedDocBytes = useMemo(() => {
    try {
      return new Blob([JSON.stringify(draft)]).size;
    } catch {
      return 0;
    }
  }, [draft]);

  const openCreateSlideForm = (placement: SiteSlidePlacement = 'accueil_hero') => {
    setSubTab('slides');
    setAutoCreateSignal({ placement, nonce: Date.now() });
  };

  const uploadAndSet = async (
    key: string,
    file: File,
    applyUrl: (prev: HomepageConfig, url: string) => HomepageConfig
  ) => {
    setUploadingKey(key);
    setUploadNotice(null);
    setSaveError(null);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'homepage', undefined, {
        maxFallbackDim: 960,
        maxFallbackBytes: 75 * 1024,
      });
      const sizeKb = Math.round((res.byteSize || res.url.length) / 1024);
      const nextDraft = applyUrl(draftRef.current, res.url);
      draftRef.current = nextDraft;
      setDraft(nextDraft);

      const nextBytes = new Blob([JSON.stringify(nextDraft)]).size;
      if (nextBytes > 950 * 1024) {
        markDirty(true);
        const msg = `Image compressée (${sizeKb} Ko), mais le bloc Accueil atteint ${Math.round(nextBytes / 1024)} Ko / 950 Ko max Firestore. Utilisez « Slides multi-pages » pour ajouter d’autres images sans limite.`;
        setUploadNotice({ key, text: msg, tone: 'error' });
        setSaveError(msg);
        onNotify(msg, 'error');
        return;
      }

      // Immediately persist explicit uploaded photo to Firestore so it is never lost on refresh
      await onSaveConfig(nextDraft);
      markDirty(false);
      const msg =
        res.source === 'supabase'
          ? `Image téléversée sur Supabase et enregistrée en direct (${Math.round(nextBytes / 1024)} Ko / 950 Ko).`
          : `Image compressée en JPEG (${sizeKb} Ko) et enregistrée dans Firestore (${Math.round(nextBytes / 1024)} Ko / 950 Ko).`;
      setUploadNotice({ key, text: msg, tone: 'success' });
      onNotify(msg, 'success');
    } catch (err: unknown) {
      markDirty(true);
      const msg = err instanceof Error ? err.message : 'Erreur import / sauvegarde image.';
      setUploadNotice({ key, text: msg, tone: 'error' });
      setSaveError(msg);
      onNotify(msg, 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSaveDraft = async () => {
    const currentDraft = draftRef.current;
    const estimatedBytes = new Blob([JSON.stringify(currentDraft)]).size;
    if (estimatedBytes > 950 * 1024) {
      const msg = `Configuration trop lourde (${Math.round(estimatedBytes / 1024)} Ko > 950 Ko) pour un seul document Firestore. Utilisez « Slides multi-pages » pour les slides supplémentaires.`;
      setSaveError(msg);
      onNotify(msg, 'error');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveConfig(currentDraft);
      markDirty(false);
      onNotify("Configuration de la page d'accueil enregistrée dans Firestore.", 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.';
      setSaveError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onResetConfig();
      markDirty(false);
      draftRef.current = DEFAULT_HOMEPAGE_CONFIG;
      setDraft(DEFAULT_HOMEPAGE_CONFIG);
      onNotify('Images par défaut restaurées.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur réinitialisation.';
      setSaveError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const domainProjects = useMemo(
    () => realisations.filter((r) => !r.archived && r.mainCategory === selectedDomain),
    [realisations, selectedDomain]
  );

  const domainPhotosCount = useMemo(
    () => buildRealisationPhotosFromProjects(domainProjects.filter((p) => p.published !== false)).length,
    [domainProjects]
  );

  const openNewDomainItem = () => {
    setDomainForm(createEmptyDomainItem(selectedDomain, realisations.length));
    setShowDomainForm(true);
  };

  const openEditDomainItem = (item: Project) => {
    setDomainForm({
      ...item,
      priceEstimateLabel:
        item.priceEstimateLabel ||
        (item.startingPrice ? `Estimation devis : Dès ${item.startingPrice} $` : item.budgetRange),
      published: item.published !== false,
    });
    setShowDomainForm(true);
  };

  const handleUploadDomainImage = async (file: File) => {
    setDomainUploading(true);
    setUploadNotice(null);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'realisations');
      setDomainForm((prev) => ({ ...prev, coverImage: res.url }));
      const sizeKb = Math.round((res.byteSize || res.url.length) / 1024);
      const msg =
        res.source === 'supabase'
          ? 'Photo téléversée sur Supabase.'
          : `Photo compressée en JPEG (${sizeKb} Ko).`;
      setUploadNotice({ key: 'domain-modal', text: msg, tone: 'success' });
      onNotify(msg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur import photo.';
      setUploadNotice({ key: 'domain-modal', text: msg, tone: 'error' });
      onNotify(msg, 'error');
    } finally {
      setDomainUploading(false);
    }
  };

  const handleSubmitDomainItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainForm.title.trim() || !domainForm.coverImage.trim()) {
      onNotify('Veuillez renseigner un titre et une image.', 'error');
      return;
    }
    setDomainSaving(true);
    try {
      const priceNum = Number(domainForm.startingPrice) || 350;
      const label =
        domainForm.priceEstimateLabel?.trim() || `Estimation devis : Dès ${priceNum} $`;
      await onSaveRealisation({
        ...domainForm,
        title: domainForm.title.trim(),
        location: domainForm.location.trim() || 'Gombe, Kinshasa',
        startingPrice: priceNum,
        priceEstimateLabel: label,
        subtitle: domainForm.subtitle?.trim() || `${domainForm.mainCategory} · ${domainForm.location || 'Kinshasa'}`,
        description:
          domainForm.description?.trim() ||
          `Réalisation ${domainForm.mainCategory} exécutée par ICDD à ${domainForm.location || 'Kinshasa'}.`,
        fullDescription:
          domainForm.fullDescription?.trim() ||
          domainForm.description?.trim() ||
          `Réalisation ${domainForm.mainCategory} exécutée par ICDD à ${domainForm.location || 'Kinshasa'}.`,
        galleryImages:
          domainForm.galleryImages && domainForm.galleryImages.length > 0
            ? domainForm.galleryImages
            : [domainForm.coverImage.trim()],
      });
      setShowDomainForm(false);
      onNotify('Image de domaine ajoutée et publiée dans la page dédiée.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur sauvegarde.', 'error');
    } finally {
      setDomainSaving(false);
    }
  };

  const slides = draft.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;

  const updateSlide = (idx: number, patch: Partial<HomepageHeroSlide>) => {
    commitDraft((prev) => {
      const currentSlides = prev.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;
      const next = [...currentSlides];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, heroSlides: next };
    });
  };

  const removeSlide = (idx: number) => {
    commitDraft((prev) => {
      const currentSlides = prev.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;
      if (currentSlides.length <= 1) return prev;
      return {
        ...prev,
        heroSlides: currentSlides.filter((_, i) => i !== idx),
      };
    });
  };

  return (
    <div className="space-y-5">
      {rulesError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{rulesError}</span>
        </div>
      )}

      {/* Top Action Header */}
      <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Home className="w-4 h-4 text-[#00D7FF]" />
            <h3 className="text-sm sm:text-base font-extrabold text-white">
              Gérance complète de la Page d’Accueil & des Domaines
            </h3>
            {isUsingDefault && (
              <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-300">
                Configuration par défaut active
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Modifiez toutes les photos de la page d’accueil (Hero, Univers, Savoir-Faire, Shop) et gérez les photos plein écran (2 blocs) de chaque domaine avec titre, adresse et estimation de devis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openCreateSlideForm('accueil_hero')}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Créer un slide
          </button>
          {subTab !== 'domains' && subTab !== 'slides' && (
            <>
              <button
                type="button"
                onClick={handleReset}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Réinitialiser
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving || loading}
                className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Enregistrer la Home Page
              </button>
            </>
          )}
        </div>
      </div>

      {/* Persistence info & live error/unsaved banner */}
      {subTab !== 'domains' && subTab !== 'slides' && (
        <div className="space-y-2">
          <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-100">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              Les photos importées ici sont <strong>sauvegardées automatiquement dans Firestore</strong> en temps réel (elles ne modifient pas les fichiers du code source).
            </span>
            <span
              className={`font-mono font-bold px-2 py-0.5 rounded border ${
                estimatedDocBytes > 750 * 1024
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-slate-950/60 border-white/10 text-sky-200'
              }`}
            >
              {Math.round(estimatedDocBytes / 1024)} Ko / 950 Ko
            </span>
          </div>

          {saveError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-100">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {isDirty && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
              <span className="font-semibold">
                Modifications texte/URL non enregistrées.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={discardDraft}
                  disabled={saving}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={saving}
                  className="px-3.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                  Enregistrer
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'hero' as SubTab, label: 'Hero & Arrière-plan', icon: ImageIcon },
          { id: 'slides' as SubTab, label: `Slides multi-pages (${siteSlides.length})`, icon: Plus },
          { id: 'sections' as SubTab, label: 'Univers, Savoir-Faire & Shop', icon: Layers },
          { id: 'domains' as SubTab, label: 'Images Domaines (Plein écran 2 blocs)', icon: Sparkles },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 border transition cursor-pointer ${
                active
                  ? 'bg-[#005EA6] text-white border-sky-400/50 shadow-md'
                  : 'bg-slate-900/80 text-slate-300 border-white/10 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: HERO & ARRIÈRE-PLAN */}
      {subTab === 'hero' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Fond général */}
            <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Fond général de la page d’accueil</h4>
                <span className="text-[10px] text-slate-400">Desktop & Ambiance</span>
              </div>
              <div className="relative h-44 rounded-xl overflow-hidden bg-slate-950 border border-white/10">
                <img
                  src={draft.accueilBackgroundImage || DEFAULT_HOMEPAGE_CONFIG.accueilBackgroundImage}
                  alt="Fond accueil"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.accueilBackgroundImage || ''}
                  onChange={(e) => commitDraft((p) => ({ ...p, accueilBackgroundImage: e.target.value }))}
                  placeholder="URL de l'image de fond"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                />
                <ImageUploadButton
                  uploading={uploadingKey === 'bg'}
                  onFileSelected={(f) =>
                    uploadAndSet('bg', f, (p, url) => ({ ...p, accueilBackgroundImage: url }))
                  }
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                />
              </div>
              {uploadNotice?.key === 'bg' && (
                <p className={`text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {uploadNotice.text}
                </p>
              )}
            </div>

            {/* Hero mobile principal */}
            <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Photo Hero Mobile principale (8s)</h4>
                <span className="text-[10px] text-slate-400">Plein écran mobile</span>
              </div>
              <div className="relative h-44 rounded-xl overflow-hidden bg-slate-950 border border-white/10">
                <img
                  src={draft.mobileHeroMainImage || DEFAULT_HOMEPAGE_CONFIG.mobileHeroMainImage}
                  alt="Hero mobile principal"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.mobileHeroMainImage || ''}
                  onChange={(e) => commitDraft((p) => ({ ...p, mobileHeroMainImage: e.target.value }))}
                  placeholder="URL photo principale mobile"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                />
                <ImageUploadButton
                  uploading={uploadingKey === 'mobileHero'}
                  onFileSelected={(f) =>
                    uploadAndSet('mobileHero', f, (p, url) => ({ ...p, mobileHeroMainImage: url }))
                  }
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                />
              </div>
              {uploadNotice?.key === 'mobileHero' && (
                <p className={`text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {uploadNotice.text}
                </p>
              )}
            </div>
          </div>

          {/* Diaporama Hero */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">Diaporama Hero (Desktop & Séquence Mobile)</h4>
                <p className="text-xs text-slate-400">
                  Photos défilant automatiquement en haut de la page d’accueil ({slides.length} slide(s)).
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateSlideForm('accueil_hero')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Ajouter un slide
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {slides.map((slide, idx) => (
                <div key={slide.id || idx} className="rounded-xl bg-slate-950/80 border border-white/10 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-24 h-24 rounded-lg overflow-hidden bg-slate-900 border border-white/10 shrink-0">
                      <img src={slide.image} alt={slide.title} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-sky-300">Slide #{idx + 1}</span>
                        {slides.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSlide(idx)}
                            className="p-1 rounded bg-rose-500/10 text-rose-300 hover:bg-rose-500/25"
                            title="Supprimer ce slide"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={slide.title}
                        onChange={(e) => updateSlide(idx, { title: e.target.value })}
                        placeholder="Titre du slide"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={slide.category}
                          onChange={(e) => updateSlide(idx, { category: e.target.value })}
                          placeholder="Catégorie"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={slide.location}
                          onChange={(e) => updateSlide(idx, { location: e.target.value })}
                          placeholder="Adresse"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={slide.image}
                      onChange={(e) => updateSlide(idx, { image: e.target.value })}
                      placeholder="URL image"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                    />
                    <ImageUploadButton
                      uploading={uploadingKey === `slide-${idx}`}
                      onFileSelected={(f) =>
                        uploadAndSet(`slide-${idx}`, f, (prev, url) => {
                          const currentSlides = prev.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;
                          const next = [...currentSlides];
                          next[idx] = { ...next[idx], image: url };
                          return { ...prev, heroSlides: next };
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                    />
                  </div>
                  {uploadNotice?.key === `slide-${idx}` && (
                    <p className={`text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {uploadNotice.text}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB: SLIDES MULTI-PAGES */}
      {subTab === 'slides' && (
        <AdminSlidesManager
          slides={siteSlides}
          loading={siteSlidesLoading}
          rulesError={siteSlidesError}
          realisations={realisations}
          autoCreateSignal={autoCreateSignal}
          onSaveSlide={onSaveSiteSlide}
          onDeleteSlide={onDeleteSiteSlide}
          onNotify={onNotify}
        />
      )}

      {/* SUBTAB 2: UNIVERS, SAVOIR-FAIRE & SHOP */}
      {subTab === 'sections' && (
        <div className="space-y-6">
          {/* 6 Univers Home */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-white">Cartes Domaines / Univers de la Home Page</h4>
              <p className="text-xs text-slate-400">
                Personnalisez l’image, le titre et le tarif d’appel de chaque bloc domaine affiché sur l’accueil mobile et desktop.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {(['Décoration', 'Cuisines', 'Staff', 'Portes', 'Chambres', 'Bureaux'] as HomepageDomainKey[]).map((key) => {
                const current = {
                  ...(DEFAULT_HOMEPAGE_CONFIG.universeOverrides[key] || {}),
                  ...(draft.universeOverrides?.[key] || {}),
                };
                const setField = (field: string, value: string) => {
                  commitDraft((prev) => ({
                    ...prev,
                    universeOverrides: {
                      ...(prev.universeOverrides || {}),
                      [key]: {
                        ...(prev.universeOverrides?.[key] || DEFAULT_HOMEPAGE_CONFIG.universeOverrides[key]),
                        [field]: value,
                      },
                    },
                  }));
                };
                return (
                  <div key={key} className="rounded-xl bg-slate-950/80 border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#00D7FF]">{key}</span>
                      <span className="text-[10px] text-slate-400">{current.startingLabel}</span>
                    </div>
                    <div className="relative h-32 rounded-lg overflow-hidden bg-slate-900 border border-white/10">
                      <img src={current.image || ''} alt={current.title || key} className="w-full h-full object-cover" />
                    </div>
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={current.title || ''}
                        onChange={(e) => setField('title', e.target.value)}
                        placeholder="Titre du bloc"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={current.kicker || ''}
                          onChange={(e) => setField('kicker', e.target.value)}
                          placeholder="Sous-titre / badge"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={current.startingLabel || ''}
                          onChange={(e) => setField('startingLabel', e.target.value)}
                          placeholder="Prix (ex: Dès 350 $)"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={current.image || ''}
                          onChange={(e) => setField('image', e.target.value)}
                          placeholder="URL image"
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                        />
                        <ImageUploadButton
                          uploading={uploadingKey === `univ-${key}`}
                          onFileSelected={(f) =>
                            uploadAndSet(`univ-${key}`, f, (prev, url) => ({
                              ...prev,
                              universeOverrides: {
                                ...(prev.universeOverrides || {}),
                                [key]: {
                                  ...(prev.universeOverrides?.[key] || DEFAULT_HOMEPAGE_CONFIG.universeOverrides[key]),
                                  image: url,
                                },
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                        />
                      </div>
                      {uploadNotice?.key === `univ-${key}` && (
                        <p className={`text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                          {uploadNotice.text}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 Savoir-Faire Images */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <h4 className="text-sm font-bold text-white">Images Section « Découvrez notre savoir-faire » (Desktop)</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {([
                { key: 'salon', label: 'Salon Contemporain' },
                { key: 'cuisine', label: 'Cuisine & Îlot' },
                { key: 'staff', label: 'Staff & Plafonds' },
                { key: 'portes', label: 'Portes & Menuiserie' },
              ] as const).map((item) => {
                const imgVal =
                  draft.savoirFaireImages?.[item.key] ||
                  DEFAULT_HOMEPAGE_CONFIG.savoirFaireImages[item.key] ||
                  '';
                return (
                  <div key={item.key} className="rounded-xl bg-slate-950/80 border border-white/10 p-3 space-y-2">
                    <span className="text-xs font-bold text-white block">{item.label}</span>
                    <div className="h-28 rounded-lg overflow-hidden bg-slate-900 border border-white/10">
                      <img src={imgVal} alt={item.label} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={imgVal}
                        onChange={(e) =>
                          commitDraft((p) => ({
                            ...p,
                            savoirFaireImages: { ...(p.savoirFaireImages || {}), [item.key]: e.target.value },
                          }))
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-white"
                      />
                      <ImageUploadButton
                        uploading={uploadingKey === `sf-${item.key}`}
                        label="Importer"
                        onFileSelected={(f) =>
                          uploadAndSet(`sf-${item.key}`, f, (p, url) => ({
                            ...p,
                            savoirFaireImages: { ...(p.savoirFaireImages || {}), [item.key]: url },
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      />
                    </div>
                    {uploadNotice?.key === `sf-${item.key}` && (
                      <p className={`text-[10px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                        {uploadNotice.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 Shop Preview Images */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <h4 className="text-sm font-bold text-white">Vignettes Aperçu Shop (Desktop)</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {([
                { key: 'peintures', label: 'Peintures' },
                { key: 'portes', label: 'Portes' },
                { key: 'cuisines', label: 'Cuisines' },
                { key: 'staff', label: 'Staff & Corniches' },
              ] as const).map((item) => {
                const imgVal =
                  draft.shopPreviewImages?.[item.key] ||
                  DEFAULT_HOMEPAGE_CONFIG.shopPreviewImages[item.key] ||
                  '';
                return (
                  <div key={item.key} className="rounded-xl bg-slate-950/80 border border-white/10 p-3 space-y-2">
                    <span className="text-xs font-bold text-white block">{item.label}</span>
                    <div className="h-28 rounded-lg overflow-hidden bg-slate-900 border border-white/10">
                      <img src={imgVal} alt={item.label} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={imgVal}
                        onChange={(e) =>
                          commitDraft((p) => ({
                            ...p,
                            shopPreviewImages: { ...(p.shopPreviewImages || {}), [item.key]: e.target.value },
                          }))
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-white"
                      />
                      <ImageUploadButton
                        uploading={uploadingKey === `shop-${item.key}`}
                        label="Importer"
                        onFileSelected={(f) =>
                          uploadAndSet(`shop-${item.key}`, f, (p, url) => ({
                            ...p,
                            shopPreviewImages: { ...(p.shopPreviewImages || {}), [item.key]: url },
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      />
                    </div>
                    {uploadNotice?.key === `shop-${item.key}` && (
                      <p className={`text-[10px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                        {uploadNotice.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: IMAGES DES DOMAINES (PAGES PLEIN ÉCRAN 2 BLOCS) */}
      {subTab === 'domains' && (
        <div className="space-y-4">
          {realisationsStatic && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-100">
                <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>
                  <strong>Mode initial statique :</strong> migrez les réalisations vers <code>icdd_realisations</code> pour modifier les titres, adresses et estimations de prix de toutes les images existantes.
                </p>
              </div>
              <button
                type="button"
                disabled={seedingRealisations}
                onClick={async () => {
                  setSeedingRealisations(true);
                  try {
                    await onSeedRealisations();
                    onNotify('Réalisations migrées vers Firestore.', 'success');
                  } catch (err: unknown) {
                    onNotify(err instanceof Error ? err.message : 'Erreur migration.', 'error');
                  } finally {
                    setSeedingRealisations(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {seedingRealisations && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Migrer vers Firestore
              </button>
            </div>
          )}

          {/* Domain Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900/80 border border-white/10 p-4">
            <div className="flex flex-wrap gap-1.5">
              {DOMAIN_OPTIONS.map((dom) => {
                const active = selectedDomain === dom.key;
                return (
                  <button
                    key={dom.key}
                    type="button"
                    onClick={() => setSelectedDomain(dom.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#005EA6] text-white border border-sky-400/50'
                        : 'bg-slate-950/70 text-slate-300 border border-white/10 hover:text-white'
                    }`}
                  >
                    {dom.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-300 font-mono">
                {domainPhotosCount} image(s) en plein écran
              </span>
              <button
                type="button"
                onClick={openNewDomainItem}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Ajouter une image ({selectedDomain})
              </button>
            </div>
          </div>

          {/* Domain Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {domainProjects.map((item) => (
              <div key={item.id} className="rounded-2xl bg-slate-900/85 border border-white/10 overflow-hidden flex flex-col">
                <div className="relative h-44 bg-slate-950">
                  {item.coverImage && (
                    <img src={item.coverImage} alt={item.title} className="w-full h-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-slate-950/85 text-sky-300 font-bold border border-white/10">
                      {item.priceEstimateLabel || (item.startingPrice ? `Dès ${item.startingPrice} $` : item.budgetRange)}
                    </span>
                    {item.published === false && (
                      <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px]">
                        Masquée
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h5 className="text-sm font-bold text-white line-clamp-1">{item.title}</h5>
                    <p className="text-xs text-slate-300 inline-flex items-center gap-1 mt-1">
                      <MapPin className="w-3.5 h-3.5 text-[#00D7FF]" />
                      {item.location}
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        onSaveRealisation({ ...item, published: item.published === false })
                          .then(() => onNotify('Visibilité mise à jour.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10"
                      title={item.published === false ? 'Publier' : 'Masquer'}
                    >
                      {item.published === false ? (
                        <Eye className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-amber-300" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditDomainItem(item)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                      title="Modifier titre, adresse, estimation et photo"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteRealisation(item.id)
                          .then(() => onNotify('Image supprimée.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Domain Image Modal */}
      {showDomainForm && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden text-slate-100">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">
                {domainForm.id ? 'Modifier image du domaine' : `Nouvelle image — ${domainForm.mainCategory}`}
              </h4>
              <button type="button" onClick={() => setShowDomainForm(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitDomainItem} className="p-5 space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Domaine associé *</label>
                <select
                  value={domainForm.mainCategory}
                  onChange={(e) =>
                    setDomainForm({ ...domainForm, mainCategory: e.target.value as HomepageDomainKey })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                >
                  {DOMAIN_OPTIONS.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Titre affiché sur l’image *</label>
                <input
                  type="text"
                  required
                  value={domainForm.title}
                  onChange={(e) => setDomainForm({ ...domainForm, title: e.target.value })}
                  placeholder="Ex: Salon Royal Stuc & Marbre"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Adresse *</label>
                  <input
                    type="text"
                    required
                    value={domainForm.location}
                    onChange={(e) => setDomainForm({ ...domainForm, location: e.target.value })}
                    placeholder="Gombe, Kinshasa"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Montant estimation devis ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={domainForm.startingPrice}
                    onChange={(e) => setDomainForm({ ...domainForm, startingPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Texte d’estimation de prix par rapport au devis
                </label>
                <input
                  type="text"
                  value={domainForm.priceEstimateLabel || ''}
                  onChange={(e) => setDomainForm({ ...domainForm, priceEstimateLabel: e.target.value })}
                  placeholder="Ex: Estimation devis : Dès 750 $ (ou 600 $ - 900 $)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Photo *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={domainForm.coverImage}
                    onChange={(e) => setDomainForm({ ...domainForm, coverImage: e.target.value })}
                    placeholder="https://... ou importer"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                  />
                  <ImageUploadButton
                    uploading={domainUploading}
                    onFileSelected={handleUploadDomainImage}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  />
                </div>
                {uploadNotice?.key === 'domain-modal' && (
                  <p className={`mt-1 text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                    {uploadNotice.text}
                  </p>
                )}
                {domainForm.coverImage && (
                  <img
                    src={domainForm.coverImage}
                    alt="Aperçu"
                    className="mt-2 h-28 w-full rounded-xl object-cover border border-white/10"
                  />
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={domainForm.published !== false}
                  onChange={(e) => setDomainForm({ ...domainForm, published: e.target.checked })}
                />
                Publier immédiatement sur la page du domaine
              </label>

              <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDomainForm(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={domainSaving}
                  className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {domainSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Publier dans le domaine
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
