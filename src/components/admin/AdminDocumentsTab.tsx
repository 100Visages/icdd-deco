import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { checkSupabaseStorageConnection, SUPABASE_URL, uploadFileToSupabase } from '../../lib/supabase';
import { MusalaProject, MusalaProjectMedia } from '../../types/musala';
import { ConfirmModal } from '../shared/ConfirmModal';

interface AdminDocumentsTabProps {
  media: MusalaProjectMedia[];
  projects: MusalaProject[];
  loading: boolean;
  onAddMedia: (params: {
    projectId: string;
    title: string;
    url: string;
    visibility: MusalaProjectMedia['visibility'];
  }) => Promise<string>;
  onDeleteMedia: (id: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const VISIBILITY_LABELS: Record<MusalaProjectMedia['visibility'], { label: string; color: string }> = {
  client_approved: { label: 'Approuvé client', color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  worker_authorized: { label: 'Équipe / Travailleurs', color: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  internal: { label: 'Interne ICDD', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  private: { label: 'Privé (backend requis)', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
};

export const AdminDocumentsTab: React.FC<AdminDocumentsTabProps> = ({
  media,
  projects,
  loading,
  onAddMedia,
  onDeleteMedia,
  onNotify,
}) => {
  const [conn, setConn] = useState<{ connected: boolean; buckets: string[]; message: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('general');
  const [visibility, setVisibility] = useState<MusalaProjectMedia['visibility']>('internal');
  const [uploading, setUploading] = useState(false);
  const [filterVis, setFilterVis] = useState<'all' | MusalaProjectMedia['visibility']>('all');
  const [toDelete, setToDelete] = useState<MusalaProjectMedia | null>(null);

  const runCheck = async () => {
    setChecking(true);
    const res = await checkSupabaseStorageConnection();
    setConn(res);
    setChecking(false);
  };

  useEffect(() => {
    runCheck();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (visibility === 'private') {
      onNotify(
        'Upload privé bloqué : aucun backend / Edge Function n’est configuré pour générer des URLs signées sécurisées.',
        'error'
      );
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const res = await uploadFileToSupabase(file, 'icdd-storage', `musala/${projectId}`);
      if (res.source === 'fallback') {
        onNotify(
          'Bucket Supabase indisponible : évitez le stockage Base64 pour les gros fichiers. Vérifiez les buckets publics Supabase.',
          'error'
        );
      }
      await onAddMedia({
        projectId,
        title: title.trim() || file.name,
        url: res.url,
        visibility,
      });
      setTitle('');
      onNotify('Média enregistré dans Firestore.', 'success');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors du téléversement.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const visibleList = filterVis === 'all' ? media : media.filter((m) => m.visibility === filterVis);

  return (
    <div className="space-y-5">
      {/* Honest Security Warning for Private Media */}
      <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-amber-100">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-amber-300">Limitation de sécurité transparente — Médias privés Supabase</p>
          <p className="leading-relaxed text-amber-100/90">
            L’application actuelle est une SPA sans backend serveur ni Edge Function (seule la clé publique Supabase <code>publishable</code> est présente). Les fichiers envoyés vers Supabase Storage utilisent des <strong>URLs publiques</strong>. Ne téléversez pas de pièces confidentielles RH, pièces d’identité ou contrats sensibles tant qu’une Edge Function vérifiant le JWT Firebase et délivrant des <strong>URLs signées temporaires</strong> n’est pas déployée.
          </p>
        </div>
      </div>

      {/* Supabase Connection Status */}
      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-white flex items-center gap-2">
              Supabase Storage
              {conn?.connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connecté
                </span>
              ) : conn ? (
                <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Hors ligne
                </span>
              ) : null}
            </p>
            <p className="text-slate-400 mt-0.5">{SUPABASE_URL}</p>
            {conn && <p className="text-slate-300 mt-0.5">{conn.message}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={runCheck}
          disabled={checking}
          className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          Tester la connexion
        </button>
      </div>

      {/* Upload Box */}
      <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">Ajouter un média / document publiable</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Titre du document</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Photo fin de chantier salon"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Projet associé</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
            >
              <option value="general">Général ICDD</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode ? `${p.projectCode} — ` : ''}{p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Classification visibilité</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as MusalaProjectMedia['visibility'])}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
            >
              <option value="internal">Interne ICDD</option>
              <option value="worker_authorized">Équipe / Travailleurs</option>
              <option value="client_approved">Approuvé client</option>
              <option value="private">Privé (bloqué sans backend)</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <label
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
              visibility === 'private'
                ? 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
                : 'bg-[#005EA6] hover:bg-[#0074cc] text-white cursor-pointer'
            }`}
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Téléversement en cours...' : 'Choisir et téléverser un fichier'}
            <input
              type="file"
              accept="image/*,.pdf,.doc,.docx"
              disabled={uploading || visibility === 'private'}
              onChange={handleUpload}
              className="hidden"
            />
          </label>
          <select
            value={filterVis}
            onChange={(e) => setFilterVis(e.target.value as typeof filterVis)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200"
          >
            <option value="all">Tous les médias ({media.length})</option>
            {Object.entries(VISIBILITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Media Registry */}
      {loading ? (
        <div className="py-10 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : visibleList.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center text-slate-400 text-sm">
          Aucun document enregistré dans <code>musala_project_media</code>.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleList.map((m) => {
            const vis = VISIBILITY_LABELS[m.visibility] || VISIBILITY_LABELS.internal;
            const isImg = m.url.startsWith('data:image') || /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(m.url);
            return (
              <div key={m.id} className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col">
                <div className="h-36 bg-slate-800 flex items-center justify-center relative">
                  {isImg ? (
                    <img src={m.url} alt={m.title} className="w-full h-full object-cover" />
                  ) : (
                    <FileText className="w-10 h-10 text-slate-500" />
                  )}
                  <span className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-semibold border ${vis.color}`}>
                    {vis.label}
                  </span>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{m.title}</p>
                    <p className="text-[10px] text-slate-400 truncate">Projet : {m.projectId}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                      title="Ouvrir"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setToDelete(m)}
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
                      title="Supprimer référence"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(toDelete)}
        title="Supprimer la référence média"
        itemName={toDelete?.title}
        message="Supprime l’entrée Firestore dans musala_project_media. Note : la suppression physique du fichier dans un bucket privé Supabase nécessite un backend autorisé."
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDeleteMedia(toDelete.id);
            onNotify('Référence média supprimée.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
