import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import {
  checkSupabaseStorageConnection,
  SUPABASE_URL,
  uploadFileToSupabase,
  uploadSignedFileToSupabase,
} from '../../lib/supabase';
import {
  isTrustedPortalBackendConfigured,
  requestSignedMediaReadUrl,
  requestSignedPrivateUploadUrl,
} from '../../utils/clientPortalService';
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
    storageBucket?: string;
    storagePath?: string;
    visibility: MusalaProjectMedia['visibility'];
  }) => Promise<string>;
  onDeleteMedia: (id: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const VISIBILITY_LABELS: Record<MusalaProjectMedia['visibility'], { label: string; color: string }> = {
  client_approved: { label: 'Approuvé client', color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  worker_authorized: { label: 'Équipe / Travailleurs', color: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  internal: { label: 'Interne ICDD', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  private: { label: 'Privé (bucket musala-private)', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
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
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [filterVis, setFilterVis] = useState<'all' | MusalaProjectMedia['visibility']>('all');
  const [toDelete, setToDelete] = useState<MusalaProjectMedia | null>(null);

  const privateBlocked = visibility === 'private' && !isTrustedPortalBackendConfigured;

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
      if (!isTrustedPortalBackendConfigured || !auth.currentUser) {
        onNotify(
          'Upload privé bloqué : aucun backend Cloud Functions n’est configuré pour générer des URLs signées sécurisées.',
          'error'
        );
        e.target.value = '';
        return;
      }
      setUploading(true);
      try {
        const idToken = await auth.currentUser.getIdToken();
        const signed = await requestSignedPrivateUploadUrl({
          projectId,
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          visibility,
          idToken,
        });
        const uploaded = await uploadSignedFileToSupabase({
          bucket: signed.bucket,
          objectPath: signed.objectPath,
          token: signed.token,
          file,
        });
        await onAddMedia({
          projectId,
          title: title.trim() || file.name,
          url: '',
          storageBucket: uploaded.bucket,
          storagePath: uploaded.objectPath,
          visibility: 'private',
        });
        setTitle('');
        onNotify('Document privé stocké de façon sécurisée (musala-private).', 'success');
      } catch (err: unknown) {
        onNotify(err instanceof Error ? err.message : 'Erreur lors du téléversement privé.', 'error');
      } finally {
        setUploading(false);
        e.target.value = '';
      }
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
        storageBucket: res.bucket,
        storagePath: res.objectPath,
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

  const handleOpenPrivateMedia = async (item: MusalaProjectMedia) => {
    if (!auth.currentUser || !isTrustedPortalBackendConfigured) {
      onNotify(
        'Lecture privée indisponible : déployez et configurez VITE_CLIENT_PORTAL_API_URL pour générer une URL signée temporaire.',
        'error'
      );
      return;
    }
    setOpeningId(item.id);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const { signedUrl } = await requestSignedMediaReadUrl({ mediaId: item.id, idToken });
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Impossible d’ouvrir le fichier privé.', 'error');
    } finally {
      setOpeningId(null);
    }
  };

  const visibleList = filterVis === 'all' ? media : media.filter((m) => m.visibility === filterVis);

  return (
    <div className="space-y-5">
      {/* Honest Security Warning for Private Media */}
      <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-amber-100">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-amber-300">
            {isTrustedPortalBackendConfigured
              ? 'Stockage privé actif via Cloud Functions (URLs signées 15 min)'
              : 'Limitation de sécurité transparente — Médias privés Supabase'}
          </p>
          <p className="leading-relaxed text-amber-100/90">
            {isTrustedPortalBackendConfigured ? (
              <>
                Les fichiers marqués <strong>Privé</strong> sont chiffrés en transit et déposés dans <code>musala-private</code> sans aucune URL publique. L’ouverture génère une URL signée valable 15 minutes après vérification de votre rôle.
              </>
            ) : (
              <>
                Aucun backend Cloud Functions n’est actuellement configuré (<code>VITE_CLIENT_PORTAL_API_URL</code> absent). Les fichiers publics envoyés vers Supabase Storage utilisent des <strong>URLs publiques</strong>. L’upload en visibilité <strong>Privé</strong> reste bloqué afin qu’aucun document confidentiel ne soit exposé publiquement par erreur.
              </>
            )}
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
        <h3 className="text-sm font-bold text-white">Ajouter un média / document</h3>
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
              <option value="private">
                {isTrustedPortalBackendConfigured
                  ? 'Privé (URL signée musala-private)'
                  : 'Privé (bloqué sans backend)'}
              </option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <label
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
              privateBlocked
                ? 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
                : 'bg-[#005EA6] hover:bg-[#0074cc] text-white cursor-pointer'
            }`}
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Téléversement en cours...' : 'Choisir et téléverser un fichier'}
            <input
              type="file"
              accept="image/*,.pdf,.doc,.docx"
              disabled={uploading || privateBlocked}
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
            const isPrivate = m.visibility === 'private' || !m.url;
            const isImg =
              !isPrivate &&
              (m.url.startsWith('data:image') || /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(m.url));
            return (
              <div key={m.id} className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col">
                <div className="h-36 bg-slate-800 flex items-center justify-center relative">
                  {isImg ? (
                    <img src={m.url} alt={m.title} className="w-full h-full object-cover" />
                  ) : isPrivate ? (
                    <div className="flex flex-col items-center gap-1.5 text-rose-300/90">
                      <Lock className="w-8 h-8" />
                      <span className="text-[10px] font-semibold">Stockage privé chiffré</span>
                    </div>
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
                    {isPrivate ? (
                      <button
                        type="button"
                        disabled={openingId === m.id}
                        onClick={() => handleOpenPrivateMedia(m)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 disabled:opacity-50"
                        title="Ouvrir via URL signée (15 min)"
                      >
                        {openingId === m.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                        title="Ouvrir"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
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
        message={
          isTrustedPortalBackendConfigured
            ? 'Supprime physiquement le fichier sur Supabase Storage et l’entrée Firestore dans musala_project_media.'
            : 'Supprime l’entrée Firestore dans musala_project_media. Note : la suppression physique du fichier Supabase nécessite le backend Cloud Functions déployé.'
        }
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
