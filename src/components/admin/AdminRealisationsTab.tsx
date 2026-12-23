import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DecorOffer, Project } from '../../types';
import { uploadFileToSupabase } from '../../lib/supabase';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminRealisationsTabProps {
  realisations: Project[];
  isUsingStaticFallback: boolean;
  rulesError: string | null;
  loading: boolean;
  onSave: (p: Project) => Promise<string>;
  onDelete: (id: string) => Promise<void>;
  onSeedInitial: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const MAIN_CATS: Project['mainCategory'][] = ['Appartements', 'Chambres', 'Bureaux', 'Cuisines', 'Portes', 'Décoration', 'Staff'];
const OFFERS: DecorOffer[] = ['Décoration simple', 'Décoration classique', 'Décoration luxueuse', 'Décoration Gold', 'Décoration Top Modèle'];

function makeEmptyProject(order: number): Project {
  return {
    id: '',
    title: '',
    subtitle: '',
    location: 'Kinshasa',
    area: 30,
    year: new Date().getFullYear(),
    mainCategory: 'Appartements',
    category: 'Décoration classique',
    style: 'Moderne & Épuré',
    budgetRange: '350 $ - 500 $',
    startingPrice: 350,
    description: '',
    fullDescription: '',
    coverImage: '',
    galleryImages: [],
    services: ['Décoration'],
    specs: { duration: '2 semaines', wallSurface: '30 m²', finishType: 'Velours satiné', materials: ['Staff', 'Peinture'], lighting: 'LED indirect' },
    features: [],
    featured: false,
    published: true,
    archived: false,
    displayOrder: order,
    beforeAfter: [],
  };
}

export const AdminRealisationsTab: React.FC<AdminRealisationsTabProps> = ({
  realisations,
  isUsingStaticFallback,
  rulesError,
  loading,
  onSave,
  onDelete,
  onSeedInitial,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'Tous' | Project['mainCategory']>('Tous');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Project>(makeEmptyProject(1));
  const [galleryText, setGalleryText] = useState('');
  const [beforeUrl, setBeforeUrl] = useState('');
  const [afterUrl, setAfterUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return realisations.filter((r) => {
      if (catFilter !== 'Tous' && r.mainCategory !== catFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.mainCategory.toLowerCase().includes(q)
      );
    });
  }, [realisations, search, catFilter]);

  const openCreate = () => {
    setForm(makeEmptyProject(realisations.length + 1));
    setGalleryText('');
    setBeforeUrl('');
    setAfterUrl('');
    setShowForm(true);
  };

  const openEdit = (p: Project) => {
    setForm({ ...p, published: p.published !== false, archived: Boolean(p.archived) });
    setGalleryText((p.galleryImages || []).join('\n'));
    setBeforeUrl(p.beforeAfter?.[0]?.beforeUrl || '');
    setAfterUrl(p.beforeAfter?.[0]?.afterUrl || '');
    setShowForm(true);
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'realisations');
      setForm((prev) => ({ ...prev, coverImage: res.url }));
      onNotify(
        res.source === 'supabase'
          ? 'Image de couverture téléversée sur Supabase.'
          : `Image optimisée (${Math.round((res.byteSize || res.url.length) / 1024)} Ko) — aucun bucket Supabase actif.`,
        'success'
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur upload.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const gallery = galleryText.split('\n').map((u) => u.trim()).filter(Boolean);
      const beforeAfter = beforeUrl.trim() && afterUrl.trim()
        ? [{ beforeUrl: beforeUrl.trim(), afterUrl: afterUrl.trim(), label: 'Avant / Après' }]
        : [];
      await onSave({
        ...form,
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || `${form.mainCategory} — ${form.location}`,
        description: form.description.trim(),
        fullDescription: form.fullDescription.trim() || form.description.trim(),
        galleryImages: gallery.length > 0 ? gallery : form.coverImage ? [form.coverImage] : [],
        beforeAfter,
      });
      onNotify('Réalisation enregistrée dans Firestore.', 'success');
      setShowForm(false);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur sauvegarde réalisation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedInitial();
      onNotify('Réalisations initiales migrées vers Firestore.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur migration.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      {rulesError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{rulesError}</span>
        </div>
      )}

      {isUsingStaticFallback && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>
              <strong>Réalisations initiales (statiques) affichées :</strong> migrez-les vers <code>icdd_realisations</code> pour gérer la publication, la galerie et les avant/après en direct.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {seeding && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Migrer vers Firestore
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher titre, commune..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as typeof catFilter)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200"
          >
            <option value="Tous">Toutes catégories</option>
            {MAIN_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Ajouter une réalisation
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((r) => (
            <div key={r.id} className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col">
              <div className="relative h-40 bg-slate-800">
                {r.coverImage && <img src={r.coverImage} alt={r.title} className="w-full h-full object-cover" />}
                <div className="absolute top-2 left-2 flex gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-slate-950/80 text-[10px] font-semibold text-sky-300 border border-white/10">
                    {r.mainCategory}
                  </span>
                  {r.published === false && (
                    <span className="px-2 py-0.5 rounded bg-amber-500 text-[10px] font-bold text-slate-950">Masquée</span>
                  )}
                  {r.archived && (
                    <span className="px-2 py-0.5 rounded bg-slate-700 text-[10px] font-bold text-white">Archivée</span>
                  )}
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-white line-clamp-1">{r.title}</h4>
                  <p className="text-xs text-slate-400 inline-flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3" /> {r.location} · {r.area} m² · {r.year}
                  </p>
                  <p className="text-[11px] text-sky-300 font-semibold mt-1">
                    {r.priceEstimateLabel || (r.startingPrice ? `Estimation devis : Dès ${r.startingPrice} $` : r.budgetRange)}
                  </p>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{r.description}</p>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      onSave({ ...r, published: r.published === false })
                        .then(() => onNotify('Publication mise à jour.', 'success'))
                        .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                    title={r.published === false ? 'Publier' : 'Dépublier'}
                  >
                    {r.published === false ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-amber-300" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                    title="Modifier"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSave({ ...r, archived: !r.archived, published: r.archived ? r.published : false })
                        .then(() => onNotify(r.archived ? 'Restaurée.' : 'Archivée.', 'success'))
                        .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300"
                    title="Archiver"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToDelete(r)}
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

      {showForm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 px-6 py-4 bg-slate-900 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">{form.id ? 'Modifier la réalisation' : 'Nouvelle réalisation'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Titre *</label>
                  <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Catégorie principale</label>
                  <select value={form.mainCategory} onChange={(e) => setForm({ ...form, mainCategory: e.target.value as Project['mainCategory'] })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    {MAIN_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Gamme / Offre</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as DecorOffer })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    {OFFERS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Localisation / Adresse</label>
                  <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Ex: Gombe, Kinshasa" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Surface (m²)</label>
                    <input type="number" min={1} value={form.area} onChange={(e) => setForm({ ...form, area: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Année</label>
                    <input type="number" min={2020} max={2035} value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Estimation prix devis ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.startingPrice}
                    onChange={(e) => setForm({ ...form, startingPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Libellé estimation devis (affiché sur l’image)</label>
                  <input
                    type="text"
                    value={form.priceEstimateLabel || ''}
                    onChange={(e) => setForm({ ...form, priceEstimateLabel: e.target.value })}
                    placeholder="Ex: Dès 750 $ ou 600 $ - 900 $"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Photo de couverture</label>
                <div className="flex gap-2">
                  <input type="text" value={form.coverImage} onChange={(e) => setForm({ ...form, coverImage: e.target.value })} className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Importer
                    <input type="file" accept="image/*" onChange={handleUploadCover} className="hidden" />
                  </label>
                </div>
                {form.coverImage && <img src={form.coverImage} alt="Couverture" className="mt-2 h-28 rounded-xl object-cover border border-white/10" />}
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Galerie d’images (1 URL par ligne)</label>
                <textarea rows={2} value={galleryText} onChange={(e) => setGalleryText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Photo AVANT (optionnel)</label>
                  <input type="text" value={beforeUrl} onChange={(e) => setBeforeUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Photo APRÈS (optionnel)</label>
                  <input type="text" value={afterUrl} onChange={(e) => setAfterUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Description</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={form.published !== false} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                Publiée sur le site public
              </label>

              <div className="pt-4 border-t border-white/10 flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300">Annuler</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50">
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(toDelete)}
        title="Supprimer la réalisation"
        itemName={toDelete?.title}
        message="Cette action supprime définitivement cette réalisation dans Firestore."
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDelete(toDelete.id);
            onNotify('Réalisation supprimée.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
