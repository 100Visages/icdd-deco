import React, { useState } from 'react';
import {
  Archive,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { StaffMember } from '../../types';
import { MusalaWorker } from '../../types/musala';
import { uploadFileToSupabase } from '../../lib/supabase';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminStaffTabProps {
  staff: StaffMember[];
  musalaWorkers: MusalaWorker[];
  isUsingStaticFallback: boolean;
  loading: boolean;
  onSaveMember: (m: StaffMember) => Promise<string>;
  onDeleteMember: (id: string) => Promise<void>;
  onSeedInitial: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const EMPTY_MEMBER: StaffMember = {
  id: '',
  name: '',
  role: '',
  department: 'Direction & Design',
  badge: 'ICDD',
  badgeColor: 'sky',
  description: '',
  photoUrl: '',
  phone: '',
  email: '',
  order: 1,
  published: true,
  archived: false,
};

export const AdminStaffTab: React.FC<AdminStaffTabProps> = ({
  staff,
  musalaWorkers,
  isUsingStaticFallback,
  loading,
  onSaveMember,
  onDeleteMember,
  onSeedInitial,
  onNotify,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<StaffMember>(EMPTY_MEMBER);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<StaffMember | null>(null);

  const openCreate = () => {
    setForm({ ...EMPTY_MEMBER, order: staff.length + 1 });
    setShowForm(true);
  };

  const openEdit = (m: StaffMember) => {
    setForm({ ...m, published: m.published !== false, archived: Boolean(m.archived) });
    setShowForm(true);
  };

  /**
   * Controlled link to a musala_workers profile:
   * Copies ONLY public presentation fields (name, function, specialty, photo).
   * NEVER copies private HR fields (private phone, private email, address, evaluations).
   */
  const handleLinkMusalaWorker = (workerId: string) => {
    if (!workerId) {
      setForm((prev) => ({ ...prev, musalaWorkerId: '', musalaProfessionalId: '' }));
      return;
    }
    const w = musalaWorkers.find((x) => x.id === workerId);
    if (!w) return;
    setForm((prev) => ({
      ...prev,
      musalaWorkerId: w.id,
      musalaProfessionalId: w.professionalId,
      name: prev.name || w.fullName,
      role: prev.role || w.functionTitle,
      department: prev.department || w.specialty || 'Équipe Technique',
      photoUrl: prev.photoUrl || w.photoUrl,
    }));
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'avatars', 'staff');
      setForm((prev) => ({ ...prev, photoUrl: res.url }));
      onNotify(
        res.source === 'supabase'
          ? 'Photo téléversée sur Supabase.'
          : `Photo optimisée (${Math.round((res.byteSize || res.url.length) / 1024)} Ko) — aucun bucket Supabase actif.`,
        'success'
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur upload photo.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.role.trim()) return;
    setSaving(true);
    try {
      await onSaveMember({
        ...form,
        name: form.name.trim(),
        role: form.role.trim(),
        department: form.department.trim(),
        badge: form.badge.trim() || 'ICDD',
        description: form.description.trim(),
      });
      onNotify('Membre de l’équipe publique enregistré.', 'success');
      setShowForm(false);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedInitial();
      onNotify('Équipe initiale migrée vers Firestore.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur migration.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-sky-500/10 border border-sky-500/25 p-3.5 flex items-start gap-2.5 text-xs text-sky-100">
        <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <p>
          <strong>Séparation vie privée :</strong> l’équipe publique (<code>staff_members</code>) est distincte du personnel interne Musala (<code>musala_workers</code>). Lier un profil copie uniquement les informations publiques de présentation (jamais le téléphone privé, l’adresse ni les évaluations).
        </p>
      </div>

      {isUsingStaticFallback && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p>
              <strong>Équipe initiale (statique) affichée :</strong> migrez-la vers Firestore pour éviter la réapparition après suppression.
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
        <p className="text-xs text-slate-400">{staff.length} fiche(s) équipe publique</p>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Ajouter un membre public
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : staff.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-3">
          <p className="text-sm text-slate-400">Aucun membre public enregistré.</p>
          <button type="button" onClick={handleSeed} className="px-4 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-sky-300 font-semibold">
            Restaurer l’équipe initiale
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {staff.map((m) => (
            <div key={m.id} className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                {m.photoUrl ? (
                  <img src={m.photoUrl} alt={m.name} className="w-14 h-14 rounded-xl object-cover border border-white/10 shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-slate-800 flex items-center justify-center text-sm font-bold text-slate-300 shrink-0">
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                      {m.badge}
                    </span>
                    {m.musalaProfessionalId && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono inline-flex items-center gap-0.5">
                        <Link2 className="w-2.5 h-2.5" /> {m.musalaProfessionalId}
                      </span>
                    )}
                    {m.published === false && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">Masqué</span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-white truncate mt-1">{m.name}</h4>
                  <p className="text-xs text-sky-300">{m.role}</p>
                  <p className="text-[11px] text-slate-400">{m.department}</p>
                </div>
              </div>
              <p className="text-xs text-slate-400 line-clamp-2">{m.description}</p>
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <span className="text-[11px] text-slate-500">Ordre #{m.order ?? '—'}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSaveMember({ ...m, published: m.published === false })
                        .then(() => onNotify('Visibilité mise à jour.', 'success'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                    title={m.published === false ? 'Afficher' : 'Masquer'}
                  >
                    {m.published === false ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-amber-300" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(m)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-slate-200 hover:text-sky-300"
                    title="Modifier"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveMember({ ...m, archived: !m.archived, published: m.archived ? m.published : false })
                        .then(() => onNotify(m.archived ? 'Restauré.' : 'Archivé.', 'success'))
                    }
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300"
                    title="Archiver"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToDelete(m)}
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
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100">
            <div className="sticky top-0 px-6 py-4 bg-slate-900 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">{form.id ? 'Modifier le membre public' : 'Nouveau membre public'}</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {musalaWorkers.length > 0 && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3">
                  <label className="block text-xs font-semibold text-emerald-300 mb-1">
                    Lien contrôlé vers un travailleur Musala (optionnel)
                  </label>
                  <select
                    value={form.musalaWorkerId || ''}
                    onChange={(e) => handleLinkMusalaWorker(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                  >
                    <option value="">— Aucun lien —</option>
                    {musalaWorkers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.professionalId} · {w.fullName} ({w.functionTitle})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Préremplit uniquement nom, fonction, spécialité et photo. Aucune donnée privée RH n’est copiée.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Nom public *</label>
                  <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Rôle / Poste *</label>
                  <input type="text" required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Département</label>
                  <input type="text" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Badge</label>
                  <input type="text" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Contact public (optionnel)</label>
                  <input type="text" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Tél. pro uniquement" className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Ordre</label>
                  <input type="number" min={1} value={form.order ?? 1} onChange={(e) => setForm({ ...form, order: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Photo</label>
                <div className="flex gap-2">
                  <input type="text" value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                  <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Importer
                    <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Présentation publique</label>
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={form.published !== false} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                Affiché sur le site public (page Contact)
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
        title="Supprimer le membre public"
        itemName={toDelete?.name}
        message="Cette action supprime uniquement la fiche publique (staff_members). Le profil interne Musala éventuel n’est pas affecté."
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDeleteMember(toDelete.id);
            onNotify('Membre public supprimé.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
