import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ServiceItem } from '../../types';
import { uploadFileToSupabase } from '../../lib/supabase';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminServicesTabProps {
  services: ServiceItem[];
  isUsingStaticFallback: boolean;
  rulesError: string | null;
  loading: boolean;
  onSaveService: (s: ServiceItem) => Promise<string>;
  onDeleteService: (id: string) => Promise<void>;
  onSeedInitial: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ICONS = ['Compass', 'Sparkles', 'Layers', 'Paintbrush', 'LayoutGrid', 'UserCheck'];

const EMPTY_SERVICE: ServiceItem = {
  id: '',
  title: '',
  tag: '',
  shortDesc: '',
  fullDesc: '',
  iconName: 'Sparkles',
  image: '',
  points: [],
  published: true,
  archived: false,
  displayOrder: 1,
};

export const AdminServicesTab: React.FC<AdminServicesTabProps> = ({
  services,
  isUsingStaticFallback,
  rulesError,
  loading,
  onSaveService,
  onDeleteService,
  onSeedInitial,
  onNotify,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ServiceItem>(EMPTY_SERVICE);
  const [pointsText, setPointsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<ServiceItem | null>(null);

  const openCreate = () => {
    setForm({ ...EMPTY_SERVICE, displayOrder: services.length + 1 });
    setPointsText('');
    setShowForm(true);
  };

  const openEdit = (s: ServiceItem) => {
    setForm({ ...s, published: s.published !== false, archived: Boolean(s.archived) });
    setPointsText((s.points || []).join('\n'));
    setShowForm(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', 'services');
      setForm((prev) => ({ ...prev, image: res.url }));
      onNotify(
        res.source === 'supabase'
          ? 'Image service téléversée sur Supabase.'
          : `Image optimisée (${Math.round((res.byteSize || res.url.length) / 1024)} Ko) — aucun bucket Supabase actif.`,
        'success'
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur upload image.', 'error');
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
      await onSaveService({
        ...form,
        title: form.title.trim(),
        tag: form.tag.trim() || 'Service ICDD',
        shortDesc: form.shortDesc.trim(),
        fullDesc: form.fullDesc.trim() || form.shortDesc.trim(),
        points: pointsText.split('\n').map((p) => p.trim()).filter(Boolean),
      });
      onNotify('Service enregistré dans Firestore.', 'success');
      setShowForm(false);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur sauvegarde (vérifiez le déploiement des règles Firestore).', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedInitial();
      onNotify('Services initiaux migrés vers Firestore.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur migration services.', 'error');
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
              <strong>Services initiaux (statiques) affichés :</strong> migrez-les vers la collection Firestore <code>icdd_services</code> pour les administrer en direct sur le site public.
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

      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">{services.length} service(s) configuré(s)</p>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Ajouter un service
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : services.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-3">
          <p className="text-sm text-slate-400">Aucun service dans Firestore.</p>
          <button type="button" onClick={handleSeed} className="px-4 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-sky-300 font-semibold">
            Restaurer les services initiaux
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {services.map((s) => (
            <div key={s.id} className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col sm:flex-row">
              {s.image && (
                <img src={s.image} alt={s.title} className="w-full sm:w-36 h-36 sm:h-auto object-cover shrink-0" />
              )}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      {s.tag}
                    </span>
                    {s.published === false && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Masqué</span>
                    )}
                    {s.archived && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-600/40 text-slate-300">Archivé</span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-white mt-1.5">{s.title}</h4>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{s.shortDesc}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{s.points?.length || 0} point(s) clé(s) · Ordre #{s.displayOrder ?? '—'}</p>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      onSaveService({ ...s, published: s.published === false })
                        .then(() => onNotify('Visibilité mise à jour.', 'success'))
                        .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                    title={s.published === false ? 'Publier' : 'Masquer'}
                  >
                    {s.published === false ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-amber-300" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                    title="Modifier"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveService({ ...s, archived: !s.archived, published: s.archived ? s.published : false })
                        .then(() => onNotify(s.archived ? 'Service restauré.' : 'Service archivé.', 'success'))
                        .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300"
                    title="Archiver / Restaurer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToDelete(s)}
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
              <h3 className="text-base font-bold text-white">{form.id ? 'Modifier le service' : 'Nouveau service'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Titre *</label>
                  <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Étiquette (Tag)</label>
                  <input type="text" value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} placeholder="Ex: Haute Précision" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Icône</label>
                  <select value={form.iconName} onChange={(e) => setForm({ ...form, iconName: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    {ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Ordre d’affichage</label>
                  <input type="number" min={1} value={form.displayOrder ?? 1} onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Image d’illustration</label>
                <div className="flex gap-2">
                  <input type="text" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" placeholder="https://..." />
                  <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Importer
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Description courte *</label>
                <input type="text" required value={form.shortDesc} onChange={(e) => setForm({ ...form, shortDesc: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Description complète</label>
                <textarea rows={3} value={form.fullDesc} onChange={(e) => setForm({ ...form, fullDesc: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Points inclus / livrables (1 par ligne)</label>
                <textarea rows={4} value={pointsText} onChange={(e) => setPointsText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={form.published !== false} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                Publié sur la page Services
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
        title="Supprimer le service"
        itemName={toDelete?.title}
        message="Cette action supprime définitivement le service dans Firestore."
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDeleteService(toDelete.id);
            onNotify('Service supprimé.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
