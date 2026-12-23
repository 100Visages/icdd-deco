import React, { useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ShopCategory, ShopProduct } from '../../types';
import { uploadFileToSupabase } from '../../lib/supabase';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminProductsTabProps {
  products: ShopProduct[];
  isUsingStaticFallback: boolean;
  loading: boolean;
  onSaveProduct: (p: ShopProduct) => Promise<string>;
  onDeleteProduct: (id: string) => Promise<void>;
  onSeedInitial: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORIES: ShopProduct['category'][] = ['Peintures', 'Portes', 'Cuisines', 'Matériaux', 'Meubles', 'Tables'];

const EMPTY_PRODUCT: ShopProduct = {
  id: '',
  name: '',
  category: 'Peintures',
  shortDesc: '',
  description: '',
  priceDisplay: 'Sur devis',
  priceValue: 0,
  availability: 'Disponible',
  image: '',
  badge: '',
  specs: [],
  whatsappMessage: '',
  published: true,
  archived: false,
  displayOrder: 1,
};

export const AdminProductsTab: React.FC<AdminProductsTabProps> = ({
  products,
  isUsingStaticFallback,
  loading,
  onSaveProduct,
  onDeleteProduct,
  onSeedInitial,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<ShopCategory>('Tous');
  const [showArchived, setShowArchived] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ShopProduct>(EMPTY_PRODUCT);
  const [specsText, setSpecsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<ShopProduct | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (catFilter !== 'Tous' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.shortDesc.toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter, showArchived]);

  const openCreate = () => {
    setForm({ ...EMPTY_PRODUCT, displayOrder: products.length + 1 });
    setSpecsText('');
    setShowForm(true);
  };

  const openEdit = (p: ShopProduct) => {
    setForm({ ...p, published: p.published !== false, archived: Boolean(p.archived) });
    setSpecsText((p.specs || []).join('\n'));
    setShowForm(true);
  };

  const handleDuplicate = async (p: ShopProduct) => {
    try {
      await onSaveProduct({
        ...p,
        id: `p_${Date.now()}`,
        name: `${p.name} (Copie)`,
        published: false,
        archived: false,
      });
      onNotify('Produit dupliqué (en brouillon non publié).', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur duplication.', 'error');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'shop', 'products');
      setForm((prev) => ({ ...prev, image: res.url }));
      onNotify(
        res.source === 'supabase'
          ? 'Image téléversée sur Supabase.'
          : `Image optimisée (${Math.round((res.byteSize || res.url.length) / 1024)} Ko) — aucun bucket Supabase actif.`,
        'success'
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Échec du téléversement image.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const specs = specsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveProduct({
        ...form,
        name: form.name.trim(),
        shortDesc: form.shortDesc.trim(),
        description: form.description.trim() || form.shortDesc.trim(),
        whatsappMessage:
          form.whatsappMessage.trim() ||
          `Bonjour ICDD, je souhaite commander / obtenir des informations sur : ${form.name.trim()}.`,
        specs,
      });
      onNotify(form.id ? 'Produit mis à jour.' : 'Produit ajouté au catalogue.', 'success');
      setShowForm(false);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur sauvegarde produit.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedInitial();
      onNotify('Catalogue initial migré vers Firestore. Les suppressions seront désormais définitives.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur migration.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      {isUsingStaticFallback && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>
              <strong>Catalogue initial (statique) affiché :</strong> Firestore ne contient pas encore de produits migrés. Migrez-les vers Firestore pour pouvoir modifier ou supprimer définitivement chaque article sans qu’il ne réapparaisse.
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

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un produit..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder:text-slate-500"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as ShopCategory)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200"
          >
            <option value="Tous">Toutes catégories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 px-2">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Voir archivés
          </label>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Ajouter un produit
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-3">
          <p className="text-slate-400 text-sm">Aucun produit dans Firestore pour ce filtre.</p>
          {!isUsingStaticFallback && products.length === 0 && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-sky-300"
            >
              Restaurer le catalogue initial
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div key={p.id} className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col">
              <div className="relative h-40 bg-slate-800">
                {p.image && <img src={p.image} alt={p.name} className="w-full h-full object-cover" />}
                <div className="absolute top-2 left-2 flex gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-slate-950/80 text-[10px] font-semibold text-sky-300 border border-white/10">
                    {p.category}
                  </span>
                  {p.published === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/80 text-[10px] font-bold text-slate-950">
                      Masqué
                    </span>
                  )}
                  {p.archived && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-700 text-[10px] font-bold text-white">
                      Archivé
                    </span>
                  )}
                </div>
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-slate-950/85 text-xs font-extrabold text-white border border-white/10">
                  {p.priceDisplay}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-white line-clamp-1">{p.name}</h4>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{p.shortDesc}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <span className="text-[11px] text-slate-500">Ordre #{p.displayOrder ?? '—'}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSaveProduct({ ...p, published: p.published === false })
                          .then(() => onNotify(p.published === false ? 'Produit publié.' : 'Produit masqué.', 'success'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                      title={p.published === false ? 'Publier' : 'Masquer'}
                    >
                      {p.published === false ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-amber-300" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                      title="Dupliquer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                      title="Modifier"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveProduct({ ...p, archived: !p.archived, published: p.archived ? p.published : false })
                          .then(() => onNotify(p.archived ? 'Produit restauré.' : 'Produit archivé.', 'success'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300"
                      title={p.archived ? 'Restaurer' : 'Archiver'}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToDelete(p)}
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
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

      {showForm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 px-6 py-4 bg-slate-900 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">{form.id ? 'Modifier le produit' : 'Nouveau produit'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Nom du produit *</label>
                  <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Catégorie</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ShopProduct['category'] })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Disponibilité</label>
                  <select value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value as ShopProduct['availability'] })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                    <option value="Disponible">Disponible</option>
                    <option value="En stock à Kinshasa">En stock à Kinshasa</option>
                    <option value="Sur commande / Sur mesure">Sur commande / Sur mesure</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Prix affiché (ex: 120 $ / pot)</label>
                  <input type="text" value={form.priceDisplay} onChange={(e) => setForm({ ...form, priceDisplay: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Prix numérique ($)</label>
                  <input type="number" min={0} value={form.priceValue ?? 0} onChange={(e) => setForm({ ...form, priceValue: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Badge (optionnel)</label>
                  <input type="text" value={form.badge || ''} onChange={(e) => setForm({ ...form, badge: e.target.value })} placeholder="Best-seller, Nouveau..." className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Ordre d’affichage</label>
                  <input type="number" min={1} value={form.displayOrder ?? 1} onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Image (URL ou téléversement)</label>
                <div className="flex gap-2">
                  <input type="text" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Importer
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                  </label>
                </div>
                {form.image && <img src={form.image} alt="Aperçu" className="mt-2 h-28 rounded-xl object-cover border border-white/10" />}
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Résumé court *</label>
                <input type="text" required value={form.shortDesc} onChange={(e) => setForm({ ...form, shortDesc: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Description détaillée</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Caractéristiques (1 par ligne)</label>
                <textarea rows={3} value={specsText} onChange={(e) => setSpecsText(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={form.published !== false} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                Publié sur le site public (Boutique)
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
        title="Supprimer définitivement le produit"
        itemName={toDelete?.name}
        message={
          isUsingStaticFallback
            ? 'Attention : le catalogue n’est pas encore migré dans Firestore. Supprimer ce produit marquera le catalogue comme géré (vide si aucun autre document n’est enregistré). Préférez d’abord "Migrer vers Firestore" pour ne supprimer que cet article.'
            : 'Le produit sera définitivement retiré de Firestore et ne réapparaîtra pas.'
        }
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDeleteProduct(toDelete.id);
            onNotify('Produit supprimé.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
