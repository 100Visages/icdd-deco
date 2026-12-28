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
import { MEDIA_PRESETS, uploadDataUrlToSupabase } from '../../services/MediaService';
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
  onOpenModule?: (module: 'products' | 'services' | 'realisations' | 'staff' | 'documents') => void;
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
  { key: 'Meubles', label: 'Meubles & Dressings', defaultAddress: 'Gombe, Kinshasa' },
  { key: 'Appartements', label: 'Appartements & Villas', defaultAddress: 'Gombe, Kinshasa' },
];

const ALL_HOME_UNIVERSE_KEYS: HomepageDomainKey[] = [
  'Décoration',
  'Cuisines',
  'Staff',
  'Portes',
  'Chambres',
  'Bureaux',
  'Meubles',
  'Appartements',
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
  onOpenModule,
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
  const originalCoverImageRef = useRef<string>('');
  draftRef.current = draft;

  // Domain Showcase quick manager state
  const [selectedDomain, setSelectedDomain] = useState<HomepageDomainKey>('Décoration');
  const [showDomainForm, setShowDomainForm] = useState(false);
  const [domainForm, setDomainForm] = useState<Project>(createEmptyDomainItem('Décoration', realisations.length));
  const [domainSaving, setDomainSaving] = useState(false);
  const [domainUploading, setDomainUploading] = useState(false);
  const [domainGalleryUploading, setDomainGalleryUploading] = useState(false);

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

  const isDataImageUrl = (u: unknown): u is string =>
    typeof u === 'string' && u.trim().startsWith('data:');

  const findBase64Slots = (cfg: HomepageConfig): { key: string; label: string }[] => {
    const slots: { key: string; label: string }[] = [];
    if (isDataImageUrl(cfg.accueilBackgroundImage)) {
      slots.push({ key: 'accueilBackgroundImage', label: 'Fond général d’accueil' });
    }
    if (isDataImageUrl(cfg.mobileHeroMainImage)) {
      slots.push({ key: 'mobileHeroMainImage', label: 'Photo Hero Mobile' });
    }
    (cfg.heroSlides || []).forEach((s, idx) => {
      if (isDataImageUrl(s?.image)) {
        slots.push({ key: `heroSlides.${idx}`, label: `Diaporama Hero (Slide #${idx + 1})` });
      }
    });
    Object.entries(cfg.universeOverrides || {}).forEach(([k, v]) => {
      if (isDataImageUrl(v?.image)) {
        slots.push({ key: `universeOverrides.${k}`, label: `Carte domaine (${k})` });
      }
    });
    Object.entries(cfg.savoirFaireImages || {}).forEach(([k, v]) => {
      if (isDataImageUrl(v)) {
        slots.push({ key: `savoirFaireImages.${k}`, label: `Savoir-faire (${k})` });
      }
    });
    Object.entries(cfg.shopPreviewImages || {}).forEach(([k, v]) => {
      if (isDataImageUrl(v)) {
        slots.push({ key: `shopPreviewImages.${k}`, label: `Aperçu Shop (${k})` });
      }
    });
    return slots;
  };

  const base64Slots = useMemo(() => findBase64Slots(draft), [draft]);
  const [migratingBase64, setMigratingBase64] = useState(false);

  /**
   * Automatically transfers any legacy Base64 images in HomepageConfig to Supabase Storage (`icdd-storage/homepage`)
   * and returns the cleaned config with public Supabase URLs.
   */
  const migrateConfigBase64ToSupabase = async (
    input: HomepageConfig
  ): Promise<{ cleaned: HomepageConfig; migratedCount: number }> => {
    let migratedCount = 0;
    const next: HomepageConfig = {
      ...input,
      heroSlides: input.heroSlides ? input.heroSlides.map((s) => ({ ...s })) : undefined,
      universeOverrides: input.universeOverrides ? { ...input.universeOverrides } : undefined,
      savoirFaireImages: input.savoirFaireImages ? { ...input.savoirFaireImages } : undefined,
      shopPreviewImages: input.shopPreviewImages ? { ...input.shopPreviewImages } : undefined,
    };

    const uploadOne = async (dataUrl: string, baseName: string) => {
      const ref = await uploadDataUrlToSupabase({
        dataUrl,
        folder: 'homepage',
        baseName,
        preset: MEDIA_PRESETS.hero,
      });
      migratedCount += 1;
      return ref.url;
    };

    if (isDataImageUrl(next.accueilBackgroundImage)) {
      next.accueilBackgroundImage = await uploadOne(next.accueilBackgroundImage, 'accueil-bg');
    }
    if (isDataImageUrl(next.mobileHeroMainImage)) {
      next.mobileHeroMainImage = await uploadOne(next.mobileHeroMainImage, 'mobile-hero');
    }
    if (next.heroSlides) {
      for (let i = 0; i < next.heroSlides.length; i++) {
        if (isDataImageUrl(next.heroSlides[i]?.image)) {
          next.heroSlides[i].image = await uploadOne(next.heroSlides[i].image, `hero-slide-${i + 1}`);
        }
      }
    }
    if (next.universeOverrides) {
      for (const k of Object.keys(next.universeOverrides) as HomepageDomainKey[]) {
        const entry = next.universeOverrides[k];
        if (entry && isDataImageUrl(entry.image)) {
          next.universeOverrides[k] = {
            ...entry,
            image: await uploadOne(entry.image, `domaine-${k}`),
          };
        }
      }
    }
    if (next.savoirFaireImages) {
      for (const k of Object.keys(next.savoirFaireImages) as Array<keyof NonNullable<HomepageConfig['savoirFaireImages']>>) {
        const val = next.savoirFaireImages[k];
        if (isDataImageUrl(val)) {
          next.savoirFaireImages[k] = await uploadOne(val, `savoir-faire-${k}`);
        }
      }
    }
    if (next.shopPreviewImages) {
      for (const k of Object.keys(next.shopPreviewImages) as Array<keyof NonNullable<HomepageConfig['shopPreviewImages']>>) {
        const val = next.shopPreviewImages[k];
        if (isDataImageUrl(val)) {
          next.shopPreviewImages[k] = await uploadOne(val, `shop-preview-${k}`);
        }
      }
    }

    return { cleaned: next, migratedCount };
  };

  const handleMigrateBase64Now = async () => {
    setMigratingBase64(true);
    setSaveError(null);
    try {
      const { cleaned, migratedCount } = await migrateConfigBase64ToSupabase(draftRef.current);
      draftRef.current = cleaned;
      setDraft(cleaned);
      await onSaveConfig(cleaned);
      markDirty(false);
      onNotify(
        migratedCount > 0
          ? `${migratedCount} ancienne(s) image(s) transférée(s) vers Supabase Storage (icdd-storage).`
          : 'Toutes les images sont déjà hébergées sur Supabase Storage.',
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du transfert vers Supabase Storage.';
      setSaveError(msg);
      onNotify(msg, 'error');
    } finally {
      setMigratingBase64(false);
    }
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
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'homepage');
      const sizeKb = Math.round((res.byteSize || 0) / 1024);
      const updatedDraft = applyUrl(draftRef.current, res.url);
      // Automatically migrate any other legacy Base64 images so this save always succeeds
      const { cleaned: nextDraft, migratedCount } = await migrateConfigBase64ToSupabase(updatedDraft);
      draftRef.current = nextDraft;
      setDraft(nextDraft);

      await onSaveConfig(nextDraft);
      markDirty(false);
      const extraMsg =
        migratedCount > 0 ? ` (+ ${migratedCount} ancienne(s) image(s) transférée(s) sur Supabase)` : '';
      const msg = `Image téléversée sur Supabase (icdd-storage · ${sizeKb} Ko)${extraMsg}.`;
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
    setSaving(true);
    setSaveError(null);
    try {
      const { cleaned: currentDraft, migratedCount } = await migrateConfigBase64ToSupabase(draftRef.current);
      if (migratedCount > 0) {
        draftRef.current = currentDraft;
        setDraft(currentDraft);
      }
      const estimatedBytes = new Blob([JSON.stringify(currentDraft)]).size;
      if (estimatedBytes > 950 * 1024) {
        const msg = `Configuration trop lourde (${Math.round(estimatedBytes / 1024)} Ko > 950 Ko). Utilisez « Slides multi-pages » pour les slides supplémentaires.`;
        setSaveError(msg);
        onNotify(msg, 'error');
        return;
      }
      await onSaveConfig(currentDraft);
      markDirty(false);
      onNotify(
        migratedCount > 0
          ? `Configuration enregistrée (${migratedCount} ancienne(s) image(s) transférée(s) sur Supabase Storage).`
          : "Configuration de la page d'accueil enregistrée (images sur Supabase Storage).",
        'success'
      );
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

  // When no project is explicitly tagged "Meubles", detect existing furniture realizations so the admin can reclassify them in 1 click
  const suggestedMeublesProjects = useMemo(() => {
    if (selectedDomain !== 'Meubles' || domainProjects.length > 0) return [];
    return realisations.filter(
      (r) =>
        !r.archived &&
        r.mainCategory !== 'Meubles' &&
        /meuble|dressing|buffet|mobilier/i.test(`${r.title} ${(r.services || []).join(' ')}`)
    );
  }, [realisations, selectedDomain, domainProjects.length]);

  const domainPhotosCount = useMemo(
    () => buildRealisationPhotosFromProjects(domainProjects.filter((p) => p.published !== false)).length,
    [domainProjects]
  );

  const openNewDomainItem = () => {
    originalCoverImageRef.current = '';
    setUploadNotice(null);
    setDomainForm(createEmptyDomainItem(selectedDomain, realisations.length));
    setShowDomainForm(true);
  };

  const openEditDomainItem = (item: Project) => {
    originalCoverImageRef.current = item.coverImage || '';
    setUploadNotice(null);
    setDomainForm({
      ...item,
      galleryImages: Array.isArray(item.galleryImages) ? [...item.galleryImages] : [],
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
      const sizeKb = Math.round((res.byteSize || 0) / 1024);
      const msg = `Photo téléversée sur Supabase (${res.bucket} · ${sizeKb} Ko).`;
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

  const handleUploadDomainGalleryImage = async (file: File) => {
    setDomainGalleryUploading(true);
    setUploadNotice(null);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'realisations');
      setDomainForm((prev) => ({
        ...prev,
        galleryImages: Array.from(new Set([...(prev.galleryImages || []), res.url])),
      }));
      const sizeKb = Math.round((res.byteSize || 0) / 1024);
      const msg = `Photo ajoutée à la galerie (${res.bucket} · ${sizeKb} Ko).`;
      setUploadNotice({ key: 'domain-gallery', text: msg, tone: 'success' });
      onNotify(msg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur import photo galerie.';
      setUploadNotice({ key: 'domain-gallery', text: msg, tone: 'error' });
      onNotify(msg, 'error');
    } finally {
      setDomainGalleryUploading(false);
    }
  };

  const handleSubmitDomainItem = async (e: React.FormEvent) => {
    e.preventDefault();
    let nextCover = domainForm.coverImage.trim();
    if (!domainForm.title.trim() || !nextCover) {
      onNotify('Veuillez renseigner un titre et une image.', 'error');
      return;
    }
    setDomainSaving(true);
    try {
      if (nextCover.startsWith('data:')) {
        const ref = await uploadDataUrlToSupabase({
          dataUrl: nextCover,
          folder: 'realisations',
          baseName: `domaine-${domainForm.mainCategory}`,
          preset: MEDIA_PRESETS.catalog,
        });
        nextCover = ref.url;
      }
      const priceNum = Number(domainForm.startingPrice) || 350;
      const label =
        domainForm.priceEstimateLabel?.trim() || `Estimation devis : Dès ${priceNum} $`;
      const prevCover = originalCoverImageRef.current.trim();
      const rawGallery = (domainForm.galleryImages || []).filter(Boolean);
      const baseGallery: string[] = [];
      for (let i = 0; i < rawGallery.length; i++) {
        const g = rawGallery[i];
        if (g.startsWith('data:')) {
          const ref = await uploadDataUrlToSupabase({
            dataUrl: g,
            folder: 'realisations',
            baseName: `galerie-${domainForm.mainCategory}-${i + 1}`,
            preset: MEDIA_PRESETS.catalog,
          });
          baseGallery.push(ref.url);
        } else {
          baseGallery.push(g);
        }
      }
      // Sync galleryImages when coverImage was replaced so the old photo does not linger in DomainShowcaseView
      const syncedGallery =
        baseGallery.length === 0
          ? [nextCover]
          : prevCover && prevCover !== nextCover
          ? Array.from(new Set([nextCover, ...baseGallery.filter((url) => url !== prevCover)]))
          : Array.from(new Set([nextCover, ...baseGallery]));

      await onSaveRealisation({
        ...domainForm,
        title: domainForm.title.trim(),
        coverImage: nextCover,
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
        galleryImages: syncedGallery,
      });
      setShowDomainForm(false);
      onNotify(`Image enregistrée dans le domaine ${domainForm.mainCategory}.`, 'success');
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

  const addHeroSlideInline = () => {
    const currentSlides = draftRef.current.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;
    if (currentSlides.length >= 20) {
      onNotify('Limite de 20 slides Hero atteinte. Utilisez « Slides multi-pages » pour en ajouter davantage.', 'error');
      return;
    }
    commitDraft((prev) => {
      const list = prev.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides;
      const nextSlide: HomepageHeroSlide = {
        id: `hero_${Date.now()}`,
        title: 'Nouvelle réalisation ICDD',
        subtitle: 'Aménagement et décoration sur mesure à Kinshasa.',
        category: 'Déco Maison',
        location: 'Gombe, Kinshasa',
        image: DEFAULT_HOMEPAGE_CONFIG.accueilBackgroundImage,
      };
      return { ...prev, heroSlides: [...list, nextSlide] };
    });
    onNotify('Slide ajouté au diaporama Hero. Importez sa photo ou cliquez sur « Enregistrer ».', 'success');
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
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              Toutes les images sont stockées sur <strong>Supabase Storage (icdd-storage)</strong>. Les liens publics générés y sont centralisés.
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

          {base64Slots.length > 0 && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-100">
              <div className="space-y-1">
                <p className="font-bold text-white">
                  {base64Slots.length} ancienne(s) image(s) encore en Base64 détectée(s)
                </p>
                <p className="text-[11px] text-amber-100/90">
                  Emplacements : <strong>{base64Slots.map((s) => s.label).join(', ')}</strong>. Elles seront transférées automatiquement vers <strong>Supabase Storage (icdd-storage)</strong> dès que vous enregistrez ou cliquez sur le bouton ci-contre.
                </p>
              </div>
              <button
                type="button"
                onClick={handleMigrateBase64Now}
                disabled={migratingBase64 || saving}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                {migratingBase64 && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Transférer vers Supabase ({base64Slots.length})
              </button>
            </div>
          )}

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

          {/* Projet à la une (Mobile & Desktop) */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-white">Projet à la une sur la page d’accueil</h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Définit la réalisation mise en avant dans le bloc « Projet à la une » (mobile et desktop).
              </p>
            </div>
            <select
              value={draft.featuredProjectId || ''}
              onChange={(e) => commitDraft((p) => ({ ...p, featuredProjectId: e.target.value || undefined }))}
              className="w-full sm:w-80 px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="">Automatique (première réalisation publiée)</option>
              {realisations
                .filter((r) => !r.archived)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.mainCategory}] {r.title}
                  </option>
                ))}
            </select>
          </div>

          {/* Diaporama Hero */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">Diaporama Hero (Desktop & Séquence Mobile)</h4>
                <p className="text-xs text-slate-400">
                  Photos défilant automatiquement en haut de la page d’accueil ({slides.length} / 20 slide(s)).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addHeroSlideInline}
                  className="px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter un slide Hero
                </button>
                <button
                  type="button"
                  onClick={() => openCreateSlideForm('accueil_hero')}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Slides multi-pages
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {slides.map((slide, idx) => (
                <div key={slide.id || idx} className="rounded-xl bg-slate-950/80 border border-white/10 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-24 h-24 rounded-lg overflow-hidden bg-slate-900 border border-white/10 shrink-0">
                      <img
                        src={slide.image || DEFAULT_HOMEPAGE_CONFIG.accueilBackgroundImage}
                        alt={slide.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                        }}
                        className="w-full h-full object-cover"
                      />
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
          {/* 8 Univers Home */}
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">Cartes Domaines / Univers de la Home Page (8 domaines)</h4>
                <p className="text-xs text-slate-400">
                  Personnalisez l’image, le titre, la description, les détails et le tarif d’appel de chaque bloc domaine affiché sur l’accueil mobile et desktop.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {ALL_HOME_UNIVERSE_KEYS.map((key) => {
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
                    <div className="relative h-32 rounded-lg overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center">
                      {current.image ? (
                        <img
                          src={current.image}
                          alt={current.title || key}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-600" />
                      )}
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
                      <input
                        type="text"
                        value={current.shortDesc || ''}
                        onChange={(e) => setField('shortDesc', e.target.value)}
                        placeholder="Description courte affichée sur la carte"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-white"
                      />
                      <input
                        type="text"
                        value={current.craftDetails || ''}
                        onChange={(e) => setField('craftDetails', e.target.value)}
                        placeholder="Détails métiers (ex: Meuble TV · Dressing · Buffet)"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-[11px] text-white"
                      />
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
                    <div className="h-28 rounded-lg overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center">
                      {imgVal ? (
                        <img
                          src={imgVal}
                          alt={item.label}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-slate-600" />
                      )}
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
                    <div className="h-28 rounded-lg overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center">
                      {imgVal ? (
                        <img
                          src={imgVal}
                          alt={item.label}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-slate-600" />
                      )}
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

          {/* Raccourcis vers les autres gestionnaires d'images du site */}
          {onOpenModule && (
            <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                <p className="font-bold text-white">Où modifier les autres images du site ?</p>
                <p className="text-slate-400 mt-0.5">
                  Sur mobile, les sections Services et Shop utilisent directement les fiches publiées dans les onglets dédiés.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenModule('realisations')}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Réalisations
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModule('products')}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Produits (Shop)
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModule('services')}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Services
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModule('staff')}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Équipe publique
                </button>
              </div>
            </div>
          )}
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

          {/* Smart Meubles reclassification helper when none explicitly tagged */}
          {selectedDomain === 'Meubles' && domainProjects.length === 0 && suggestedMeublesProjects.length > 0 && (
            <div className="rounded-2xl bg-sky-500/10 border border-sky-400/30 p-4 space-y-3">
              <div className="text-xs text-sky-100">
                <p className="font-bold text-white">
                  {suggestedMeublesProjects.length} réalisation(s) de mobilier détectée(s) automatiquement
                </p>
                <p className="text-sky-200/80 mt-0.5">
                  Aucune fiche n’est encore explicitement classée dans <strong>Meubles</strong>. Le site public affiche temporairement ces réalisations par mots-clés. Vous pouvez les rattacher à <strong>Meubles</strong> en un clic ou ajouter une nouvelle photo dédiée.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {suggestedMeublesProjects.map((item) => (
                  <div key={item.id} className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 flex items-center gap-3">
                    {item.coverImage && (
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_17.jpg';
                        }}
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-slate-400 truncate">Actuel : {item.mainCategory}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveRealisation({ ...item, mainCategory: 'Meubles' })
                          .then(() => onNotify(`« ${item.title} » classée dans Meubles.`, 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#005EA6] hover:bg-[#0074cc] text-white text-[10px] font-bold shrink-0 cursor-pointer"
                    >
                      Classer
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Domain Items Grid */}
          {domainProjects.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/60 border border-dashed border-white/15 p-10 text-center space-y-3">
              <ImageIcon className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-200">
                Aucune image dédiée au domaine « {selectedDomain} » pour le moment.
              </p>
              <button
                type="button"
                onClick={openNewDomainItem}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter une image ({selectedDomain})
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {domainProjects.map((item) => (
                <div key={item.id} className="rounded-2xl bg-slate-900/85 border border-white/10 overflow-hidden flex flex-col">
                  <div className="relative h-44 bg-slate-950">
                    {item.coverImage && (
                      <img
                        src={item.coverImage}
                        alt={item.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                        }}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-950/85 text-sky-300 font-bold border border-white/10">
                        {item.priceEstimateLabel || (item.startingPrice ? `Dès ${item.startingPrice} $` : item.budgetRange)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(item.galleryImages?.length || 0) > 1 && (
                          <span className="px-2 py-0.5 rounded bg-slate-950/85 text-slate-200 font-mono text-[10px] border border-white/10">
                            {item.galleryImages?.length} photos
                          </span>
                        )}
                        {item.published === false && (
                          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px]">
                            Masquée
                          </span>
                        )}
                      </div>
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
                        title="Modifier titre, adresse, estimation et photos"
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
          )}
        </div>
      )}

      {/* Quick Domain Image Modal (top-aligned on mobile so keyboard never hides inputs) */}
      {showDomainForm && (
        <div className="fixed inset-0 z-[115] flex items-start sm:items-center justify-center p-3 pt-4 sm:p-4 overflow-y-auto bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[calc(var(--icdd-vvh,100dvh)-2rem)] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 z-10 px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-white/10 flex items-center justify-between">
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
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = '/realisations/icdd_realisation_19.jpg';
                    }}
                    className="mt-2 h-28 w-full rounded-xl object-cover border border-white/10"
                  />
                )}
              </div>

              {/* Photos secondaires de la galerie (affichées aussi en plein écran) */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-slate-300">
                    Galerie supplémentaire ({(domainForm.galleryImages || []).length})
                  </label>
                  <ImageUploadButton
                    uploading={domainGalleryUploading}
                    label="Ajouter une photo"
                    onFileSelected={handleUploadDomainGalleryImage}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  />
                </div>
                {uploadNotice?.key === 'domain-gallery' && (
                  <p className={`text-[11px] ${uploadNotice.tone === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                    {uploadNotice.text}
                  </p>
                )}
                {(domainForm.galleryImages || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(domainForm.galleryImages || []).map((url, gIdx) => (
                      <div key={`${url}-${gIdx}`} className="relative w-16 h-16 rounded-lg overflow-hidden border border-white/15 bg-slate-950">
                        <img src={url} alt={`Galerie ${gIdx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setDomainForm((prev) => ({
                              ...prev,
                              galleryImages: (prev.galleryImages || []).filter((_, i) => i !== gIdx),
                            }))
                          }
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-950/85 text-rose-300 hover:text-white flex items-center justify-center"
                          title="Retirer cette photo"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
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
