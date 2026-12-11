import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Save, Settings } from 'lucide-react';
import { MusalaSettings } from '../../types/musala';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminSettingsTabProps {
  settings: MusalaSettings;
  loading: boolean;
  rulesError: string | null;
  isPrimaryOwner?: boolean;
  onSave: (next: MusalaSettings) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ALL_DAYS: MusalaSettings['constatDays'] = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export const AdminSettingsTab: React.FC<AdminSettingsTabProps> = ({
  settings,
  loading,
  rulesError,
  isPrimaryOwner = true,
  onSave,
  onNotify,
}) => {
  const [form, setForm] = useState<MusalaSettings>(settings);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const toggleDay = (day: MusalaSettings['constatDays'][number]) => {
    if (!isPrimaryOwner) return;
    setForm((prev) => {
      const exists = prev.constatDays.includes(day);
      const next = exists ? prev.constatDays.filter((d) => d !== day) : [...prev.constatDays, day];
      return { ...prev, constatDays: next.length > 0 ? next : prev.constatDays };
    });
  };

  if (loading) {
    return (
      <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" /> Chargement des paramètres...
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-3xl">
      {!isPrimaryOwner && (
        <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-4 flex items-start gap-2.5 text-xs text-sky-100">
          <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>
            <strong>Lecture seule :</strong> seuls les appels du <strong>propriétaire principal</strong> sont autorisés côté serveur (<code>firestore.rules</code>) à modifier les paramètres organisationnels critiques.
          </span>
        </div>
      )}
      {rulesError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{rulesError}</span>
        </div>
      )}

      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
          <Settings className="w-5 h-5 text-sky-400" />
          <div>
            <h3 className="text-sm font-bold text-white">Paramètres généraux ICDD &amp; Musala</h3>
            <p className="text-xs text-slate-400">
              Chaque modification est confirmée et enregistrée dans le journal d’audit immuable (<code>musala_activity_logs</code>).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Nom de l’organisation</label>
            <input
              type="text"
              value={form.orgName}
              onChange={(e) => setForm({ ...form, orgName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Ville / Pays</label>
            <input
              type="text"
              value={form.orgCity}
              onChange={(e) => setForm({ ...form, orgCity: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Téléphone principal</label>
            <input
              type="text"
              value={form.orgPhone}
              onChange={(e) => setForm({ ...form, orgPhone: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Email de contact</label>
            <input
              type="email"
              value={form.orgEmail}
              onChange={(e) => setForm({ ...form, orgEmail: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-sky-400 uppercase tracking-wider">
            Jours autorisés pour les constats sur terrain
          </label>
          <div className="flex flex-wrap gap-2">
            {ALL_DAYS.map((day) => {
              const active = form.constatDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? 'bg-[#005EA6] text-white border-sky-400'
                      : 'bg-slate-950 text-slate-400 border-white/10 hover:text-white'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">Par défaut selon le cahier des charges v1.0 : Mardi, Jeudi, Samedi.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Validité par défaut des jetons portail client (jours)</label>
            <input
              type="number"
              min={7}
              max={365}
              value={form.defaultClientTokenDays}
              onChange={(e) => setForm({ ...form, defaultClientTokenDays: Math.max(7, Number(e.target.value) || 60) })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Règle de conversion commande → projet</label>
            <select
              value={form.orderToProjectRule}
              onChange={(e) => setForm({ ...form, orderToProjectRule: e.target.value as MusalaSettings['orderToProjectRule'] })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white"
            >
              <option value="manual_pm_only">Conversion manuelle par PM / Admin uniquement</option>
              <option value="deposit_required_manual">Acompte requis + conversion manuelle</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Seuil minimal d’acompte requis (%) — D2</label>
            <input
              type="number"
              min={0}
              max={100}
              step={5}
              disabled={!isPrimaryOwner}
              value={form.defaultDepositPercent ?? 50}
              onChange={(e) => {
                const raw = Number(e.target.value);
                const clamped = Number.isFinite(raw) ? Math.min(100, Math.max(0, Math.round(raw))) : 50;
                setForm({ ...form, defaultDepositPercent: clamped });
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white disabled:opacity-50"
            />
            <p className="text-[10px] text-slate-400 mt-1">Seuil initial ICDD : 50 % du devis accepté.</p>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-sky-400 uppercase tracking-wider">
            Préfixes d’identifiants métier
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {(
              [
                ['worker', 'Travailleur'],
                ['team', 'Équipe'],
                ['order', 'Commande'],
                ['project', 'Projet'],
                ['mission', 'Mission'],
                ['quote', 'Devis'],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <label className="block text-[11px] text-slate-400 mb-1">{label}</label>
                <input
                  type="text"
                  value={form.idPrefixes[k]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      idPrefixes: { ...form.idPrefixes, [k]: e.target.value.toUpperCase().slice(0, 12) },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs font-mono text-white"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={form.notificationsEnabled}
              onChange={(e) => setForm({ ...form, notificationsEnabled: e.target.checked })}
            />
            Activer les notifications internes Musala
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={form.autoPublishWarning}
              onChange={(e) => setForm({ ...form, autoPublishWarning: e.target.checked })}
            />
            Afficher un avertissement avant toute publication sur le portail client
          </label>
        </div>

        <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
          {!isPrimaryOwner ? (
            <p className="text-[11px] text-amber-300/90">
              Modification réservée au propriétaire principal (mode lecture seule).
            </p>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={!isPrimaryOwner}
            onClick={() => setConfirmOpen(true)}
            className="px-5 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 transition"
          >
            <Save className="w-4 h-4" />
            Enregistrer les paramètres
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmOpen}
        title="Enregistrer les paramètres sensibles"
        message="Ces paramètres seront appliqués à l’administration et au module Musala, et la modification sera tracée dans les logs d’audit."
        severity="warning"
        confirmLabel="Appliquer et journaliser"
        onConfirm={async () => {
          await onSave(form);
          onNotify('Paramètres enregistrés et journalisés.', 'success');
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
