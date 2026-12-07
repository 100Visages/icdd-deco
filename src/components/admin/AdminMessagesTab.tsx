import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Download, Loader2, Mail, MailOpen, Phone, Search, Trash2 } from 'lucide-react';
import { ClientMessage } from '../../types';
import { ConfirmModal } from '../shared/ConfirmModal';
import { exportRowsToCsv, formatFirestoreDate } from '../../utils/csvExport';

interface AdminMessagesTabProps {
  messages: ClientMessage[];
  loading: boolean;
  onUpdateStatus: (id: string, status: 'unread' | 'read' | 'archived') => Promise<void>;
  onDeleteMessage: (id: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const AdminMessagesTab: React.FC<AdminMessagesTabProps> = ({
  messages,
  loading,
  onUpdateStatus,
  onDeleteMessage,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'active' | 'unread' | 'read' | 'archived' | 'all'>('active');
  const [toDelete, setToDelete] = useState<ClientMessage | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (filter === 'active' && m.status === 'archived') return false;
      if (!['active', 'all'].includes(filter) && m.status !== filter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.subject.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q)
      );
    });
  }, [messages, search, filter]);

  const handleExport = () => {
    exportRowsToCsv(
      `icdd_messages_${new Date().toISOString().slice(0, 10)}`,
      ['Date', 'Nom', 'Email', 'Téléphone', 'Sujet', 'Message', 'Statut'],
      filtered.map((m) => [formatFirestoreDate(m.createdAt), m.name, m.email, m.phone || '', m.subject, m.message, m.status])
    );
    onNotify('Export CSV des messages généré.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher nom, email, sujet..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder:text-slate-500"
            />
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-200"
          >
            <option value="active">Actifs</option>
            <option value="unread">Non lus</option>
            <option value="read">Lus</option>
            <option value="archived">Archivés</option>
            <option value="all">Tous ({messages.length})</option>
          </select>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center text-slate-400 text-sm">
          Aucun message trouvé.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl p-4 sm:p-5 border transition ${
                m.status === 'unread'
                  ? 'bg-sky-950/30 border-sky-500/35'
                  : 'bg-slate-900/80 border-white/10'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {m.status === 'unread' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> Non lu
                      </span>
                    ) : m.status === 'archived' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-500/20 text-slate-300 border border-slate-500/30">
                        Archivé
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Lu
                      </span>
                    )}
                    <span className="text-xs font-bold text-white">{m.subject}</span>
                    <span className="text-[11px] text-slate-500">{formatFirestoreDate(m.createdAt)}</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    <span className="font-semibold text-white">{m.name}</span> · {m.email}
                    {m.phone && (
                      <span className="ml-2 inline-flex items-center gap-1 text-slate-400">
                        <Phone className="w-3 h-3" /> {m.phone}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-slate-200 mt-2 whitespace-pre-wrap leading-relaxed">{m.message}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStatus(m.id, m.status === 'unread' ? 'read' : 'unread')
                        .then(() => onNotify('Statut mis à jour.', 'success'))
                        .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-slate-200 inline-flex items-center gap-1"
                  >
                    <MailOpen className="w-3.5 h-3.5" />
                    {m.status === 'unread' ? 'Marquer lu' : 'Non lu'}
                  </button>
                  {m.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStatus(m.id, 'archived')
                          .then(() => onNotify('Message archivé.', 'success'))
                          .catch((err) => onNotify(err?.message || 'Erreur.', 'error'))
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300"
                      title="Archiver"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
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

      <ConfirmModal
        isOpen={Boolean(toDelete)}
        title="Supprimer le message"
        itemName={toDelete ? `${toDelete.name} — ${toDelete.subject}` : undefined}
        message="Cette action supprime définitivement le message de contact dans Firestore."
        severity="danger"
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (toDelete) {
            await onDeleteMessage(toDelete.id);
            onNotify('Message supprimé.', 'success');
          }
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
