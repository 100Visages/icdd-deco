import React, { useState } from 'react';
import { Crown, Loader2, Lock, Plus, ShieldCheck, ShieldOff, UserCheck } from 'lucide-react';
import { PRIMARY_OWNER_UID } from '../../context/AuthContext';
import { SecondaryAdminDoc } from '../../types/musala';
import { ConfirmModal } from '../shared/ConfirmModal';

interface SecondaryAdminsPanelProps {
  isPrimaryOwner: boolean;
  ownerAdminDocExists: boolean | null;
  admins: SecondaryAdminDoc[];
  loading: boolean;
  error: string | null;
  onUpsertAdmin: (params: { uid: string; email?: string; displayName?: string; role?: 'admin' | 'dg'; active: boolean }) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const SecondaryAdminsPanel: React.FC<SecondaryAdminsPanelProps> = ({
  isPrimaryOwner,
  ownerAdminDocExists,
  admins,
  loading,
  error,
  onUpsertAdmin,
  onNotify,
}) => {
  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'dg'>('admin');
  const [adding, setAdding] = useState(false);

  const [pendingToggle, setPendingToggle] = useState<SecondaryAdminDoc | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUid.trim()) return;
    setAdding(true);
    try {
      await onUpsertAdmin({
        uid: newUid.trim(),
        email: newEmail.trim(),
        displayName: newName.trim(),
        role: newRole,
        active: true,
      });
      setNewUid('');
      setNewEmail('');
      setNewName('');
      setNewRole('admin');
      onNotify('Administrateur secondaire ajouté et activé.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’ajout.', 'error');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-5">
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Gouvernance &amp; Administrateurs secondaires</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Autorité vérifiée exclusivement par <strong>UID Firebase</strong> côté serveur (<code>firestore.rules</code>), jamais par adresse email.
            </p>
          </div>
        </div>
      </div>

      {/* Protected Primary Owner Card */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold uppercase">
              Propriétaire principal · Protégé
            </span>
            {ownerAdminDocExists === true && (
              <span className="text-[10px] font-semibold text-emerald-300">Document /admins présent</span>
            )}
            {ownerAdminDocExists === false && (
              <span className="text-[10px] font-semibold text-amber-300">Document /admins à créer via Console Firebase</span>
            )}
          </div>
          <p className="text-sm font-bold text-white">charlysalamau@gmail.com</p>
          <p className="text-xs font-mono text-amber-200">UID : {PRIMARY_OWNER_UID}</p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/60 border border-amber-500/30 text-xs text-amber-200 shrink-0">
          <Lock className="w-3.5 h-3.5" /> Verrouillé (non rétrogradable)
        </div>
      </div>

      {!isPrimaryOwner ? (
        <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 text-xs text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          Vous êtes connecté en tant qu’administrateur secondaire. Seul le propriétaire principal peut ajouter, suspendre ou réactiver des administrateurs secondaires.
        </div>
      ) : (
        <>
          <form onSubmit={handleAdd} className="rounded-xl bg-slate-950/60 border border-white/10 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Ajouter / promouvoir un administrateur secondaire par UID
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={newUid}
                onChange={(e) => setNewUid(e.target.value)}
                placeholder="UID Firebase *"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs font-mono text-white"
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email (indicatif)"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nom complet (indicatif)"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'admin' | 'dg')}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white"
              >
                <option value="admin">Admin technique (sans dérogation D2)</option>
                <option value="dg">Directeur Général · DG (avec D2)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={adding}
              className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Nommer administrateur secondaire
            </button>
          </form>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">{error}</div>
          )}

          {loading ? (
            <div className="py-6 flex justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Chargement des administrateurs...
            </div>
          ) : (
            <div className="space-y-2">
              {admins
                .filter((a) => a.uid !== PRIMARY_OWNER_UID)
                .map((a) => (
                  <div
                    key={a.uid}
                    className="rounded-xl bg-slate-950/60 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white">{a.displayName || a.email || 'Admin secondaire'}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            a.role === 'dg'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'bg-slate-800 text-slate-300 border-white/15'
                          }`}
                        >
                          {a.role === 'dg' ? 'DG (Autorité D2)' : 'Admin technique'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            a.active
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {a.active ? 'Actif' : 'Suspendu'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">UID : {a.uid}</p>
                      {a.email && <p className="text-[11px] text-slate-400">{a.email}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingToggle(a)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 ${
                        a.active
                          ? 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/30 text-rose-300'
                          : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                      }`}
                    >
                      {a.active ? (
                        <>
                          <ShieldOff className="w-3.5 h-3.5" /> Suspendre
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" /> Réactiver
                        </>
                      )}
                    </button>
                  </div>
                ))}
              {admins.filter((a) => a.uid !== PRIMARY_OWNER_UID).length === 0 && (
                <p className="text-xs text-slate-400 py-3 text-center">
                  <ShieldCheck className="w-4 h-4 inline mr-1 text-sky-400" />
                  Aucun administrateur secondaire enregistré.
                </p>
              )}
            </div>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(pendingToggle)}
        title={pendingToggle?.active ? 'Suspendre cet administrateur' : 'Réactiver cet administrateur'}
        itemName={pendingToggle ? `${pendingToggle.email || pendingToggle.uid}` : undefined}
        message={
          pendingToggle?.active
            ? 'Cet utilisateur perdra immédiatement l’accès administrateur (active: false). L’action est réversible et journalisée.'
            : 'Cet utilisateur retrouvera l’accès administrateur secondaire (active: true).'
        }
        severity={pendingToggle?.active ? 'warning' : 'info'}
        confirmLabel={pendingToggle?.active ? 'Suspendre' : 'Réactiver'}
        onConfirm={async () => {
          if (!pendingToggle) return;
          await onUpsertAdmin({
            uid: pendingToggle.uid,
            email: pendingToggle.email,
            displayName: pendingToggle.displayName,
            role: pendingToggle.role === 'dg' ? 'dg' : 'admin',
            active: !pendingToggle.active,
          });
          onNotify(
            pendingToggle.active ? 'Administrateur secondaire suspendu.' : 'Administrateur secondaire réactivé.',
            'success'
          );
        }}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
};
