import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Users,
  KeyRound,
  Activity,
  Star,
  BarChart3,
  Briefcase,
  ClipboardList,
  Search,
  CheckCircle2,
  Ban,
  EyeOff,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UserProfile, UserProfileStatus, UserRole } from '../../types';
import { MusalaPermission } from '../../types/musala';
import {
  useMusalaActivityLogs,
  useMusalaAssignments,
  useMusalaOrders,
  useMusalaPositionRequests,
  useMusalaProjects,
  useMusalaReports,
  useMusalaReviews,
  useMusalaTasks,
  useMusalaTeams,
  useMusalaUsers,
  useMusalaWorkers,
} from '../../utils/useMusala';
import { AdminWorkerProfilesTab } from './AdminWorkerProfilesTab';
import {
  ALL_MUSALA_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABELS,
} from '../../utils/musalaHelpers';
import { formatFirestoreDate } from '../../utils/csvExport';
import { EmptyState, PaginationBar, SearchFilterBar, StatusBadge } from '../shared/ui';

interface AdminWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({ onNotify }) => {
  const { user, isPrimaryOwner } = useAuth();
  const {
    users,
    userPermissions,
    loading: usersLoading,
    updateUserRoleAndStatus,
    syncStaffDirectoryFromUsers,
    saveUserPermissions,
  } = useMusalaUsers(true);
  const { orders } = useMusalaOrders(true);
  const { projects } = useMusalaProjects(true);
  const { workers, updateWorkerOfficialPosition } = useMusalaWorkers(true);
  const {
    requests: positionRequests,
    canReviewAll: canReviewPositions,
    reviewPositionRequest,
  } = useMusalaPositionRequests(true);
  const { teams } = useMusalaTeams(true);
  const { assignments } = useMusalaAssignments(true);
  const { tasks } = useMusalaTasks(true);
  const { reports } = useMusalaReports(true);
  const { reviews, moderateReview } = useMusalaReviews(true);
  const { logs, loading: logsLoading } = useMusalaActivityLogs(true);

  const [tab, setTab] = useState<'overview' | 'users' | 'workers_profiles' | 'permissions' | 'reviews' | 'logs'>('overview');
  const pendingPositionRequests = useMemo(
    () => positionRequests.filter((r) => r.status === 'pending').length,
    [positionRequests]
  );
  const [search, setSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logPage, setLogPage] = useState(1);
  const LOG_PAGE_SIZE = 12;
  const [selectedUserUid, setSelectedUserUid] = useState<string>('');
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        (l.action || '').toLowerCase().includes(q) ||
        (l.actorName || '').toLowerCase().includes(q) ||
        (l.resourceType || '').toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q)
    );
  }, [logs, logSearch]);

  const safeLogPage = Math.min(logPage, Math.max(1, Math.ceil(filteredLogs.length / LOG_PAGE_SIZE)));
  const pagedLogs = useMemo(
    () => filteredLogs.slice((safeLogPage - 1) * LOG_PAGE_SIZE, safeLogPage * LOG_PAGE_SIZE),
    [filteredLogs, safeLogPage]
  );

  // Calculated real metrics (never artificial counters)
  const metrics = useMemo(() => {
    const activeProjects = projects.filter((p) => !['completed', 'archived'].includes(p.status)).length;
    const completedProjects = projects.filter((p) => p.status === 'completed').length;
    const delayedProjects = projects.filter((p) => p.status === 'delayed').length;
    const avgProgress = projects.length
      ? Math.round(projects.reduce((s, p) => s + (p.progressPercentage || 0), 0) / projects.length)
      : 0;
    const activeWorkers = workers.filter((w) => w.status === 'active').length;
    const pendingReports = reports.filter((r) => r.status === 'pending' || r.status === 'verified').length;
    const validatedReports = reports.filter((r) => r.status === 'approved').length;
    const visibleReviews = reviews.filter((r) => r.moderationStatus !== 'hidden');
    const avgRating = visibleReviews.length
      ? (visibleReviews.reduce((s, r) => s + (r.ratings?.overall || 0), 0) / visibleReviews.length).toFixed(1)
      : '—';
    const today = new Date().toISOString().split('T')[0];
    const overdueTasks = tasks.filter((t) => t.status !== 'approved' && t.dueDate && t.dueDate < today).length;
    return {
      totalProjects: projects.length,
      activeProjects,
      completedProjects,
      delayedProjects,
      avgProgress,
      totalOrders: orders.length,
      activeWorkers,
      teamsCount: teams.length,
      missionsInProgress: assignments.filter((a) => a.status === 'in_progress').length,
      missionsValidated: assignments.filter((a) => a.status === 'validated' || a.status === 'closed').length,
      overdueTasks,
      pendingReports,
      validatedReports,
      avgRating,
      reviewsCount: reviews.length,
    };
  }, [projects, orders, workers, teams, assignments, tasks, reports, reviews]);

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.role?.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  const selectedUser = users.find((u) => u.uid === selectedUserUid) || null;
  const selectedPermDoc = selectedUser ? userPermissions[selectedUser.uid] : undefined;

  const isEffectivePermission = (u: UserProfile, perm: MusalaPermission): boolean => {
    if (u.role === 'admin') return true;
    const doc = userPermissions[u.uid];
    if (doc?.revoked?.includes(perm)) return false;
    if (doc?.granted?.includes(perm)) return true;
    return (DEFAULT_ROLE_PERMISSIONS[u.role] || []).includes(perm);
  };

  const handleTogglePermission = async (u: UserProfile, perm: MusalaPermission) => {
    const defaults = new Set(DEFAULT_ROLE_PERMISSIONS[u.role] || []);
    const doc = userPermissions[u.uid];
    const granted = new Set<MusalaPermission>(doc?.granted || []);
    const revoked = new Set<MusalaPermission>(doc?.revoked || []);
    const currentlyEnabled = isEffectivePermission(u, perm);

    if (currentlyEnabled) {
      granted.delete(perm);
      if (defaults.has(perm)) revoked.add(perm);
    } else {
      revoked.delete(perm);
      if (!defaults.has(perm)) granted.add(perm);
    }

    try {
      setSavingUid(u.uid);
      await saveUserPermissions(u.uid, Array.from(granted), Array.from(revoked));
      onNotify(`Permission "${perm}" mise à jour pour ${u.displayName || u.email}.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la mise à jour de la permission.');
    } finally {
      setSavingUid(null);
    }
  };

  const handleUpdateUser = async (
    u: UserProfile,
    role: UserRole,
    status: UserProfileStatus,
    workerId: string | null
  ) => {
    if (u.role === 'admin') {
      onNotify("Les comptes administrateurs sont protégés et gérés dans /admins.");
      return;
    }
    try {
      setSavingUid(u.uid);
      await updateUserRoleAndStatus(u.uid, {
        displayName: u.displayName || '',
        role,
        status,
        workerId: workerId || null,
      });
      onNotify(`Compte ${u.email} mis à jour (${ROLE_LABELS[role]} • ${status}).`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur : impossible de modifier cet utilisateur (vérifiez firestore.rules).');
    } finally {
      setSavingUid(null);
    }
  };

  const permissionGroups = useMemo(() => {
    const groups: Record<string, typeof ALL_MUSALA_PERMISSIONS> = {};
    ALL_MUSALA_PERMISSIONS.forEach((p) => {
      if (!groups[p.group]) groups[p.group] = [];
      groups[p.group].push(p);
    });
    return Object.entries(groups);
  }, []);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
        {[
          { id: 'overview', label: 'Vue globale & KPIs', icon: BarChart3 },
          { id: 'users', label: `Utilisateurs & Rôles (${users.length})`, icon: Users },
          {
            id: 'workers_profiles',
            label: `Profils & Postes${pendingPositionRequests > 0 ? ` (${pendingPositionRequests} en attente)` : ` (${workers.length})`}`,
            icon: Briefcase,
          },
          { id: 'permissions', label: 'Matrice Permissions', icon: KeyRound },
          { id: 'reviews', label: `Évaluations (${reviews.length})`, icon: Star },
          { id: 'logs', label: `Journal d’audit (${logs.length})`, icon: Activity },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#005EA6] text-white border border-sky-400/50 shadow-md'
                  : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-white/10'
              }`}
            >
              <Icon className="w-4 h-4 text-sky-300" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW & KPIs */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Commandes totales', value: metrics.totalOrders, sub: 'Flux commercial', icon: ClipboardList },
              { label: 'Projets actifs', value: metrics.activeProjects, sub: `${metrics.completedProjects} terminés • ${metrics.delayedProjects} en retard`, icon: Briefcase },
              { label: 'Progression moyenne', value: `${metrics.avgProgress}%`, sub: `Sur ${metrics.totalProjects} projets`, icon: BarChart3 },
              { label: 'Travailleurs actifs', value: metrics.activeWorkers, sub: `${metrics.teamsCount} équipes (BOTH)`, icon: Users },
              { label: 'Missions en cours', value: metrics.missionsInProgress, sub: `${metrics.missionsValidated} validées`, icon: CheckCircle2 },
              { label: 'Tâches en retard', value: metrics.overdueTasks, sub: 'Échéance dépassée', icon: AlertTriangle },
              { label: 'Rapports en attente', value: metrics.pendingReports, sub: `${metrics.validatedReports} validés`, icon: Activity },
              { label: 'Note moyenne clients', value: metrics.avgRating, sub: `${metrics.reviewsCount} avis AFTER_MISSION`, icon: Star },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div key={kpi.label} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">{kpi.label}</span>
                    <Icon className="w-4 h-4 text-sky-300" />
                  </div>
                  <div className="text-2xl font-black text-white">{kpi.value}</div>
                  <div className="text-[11px] text-slate-400">{kpi.sub}</div>
                </div>
              );
            })}
          </div>

          <div className="p-5 rounded-2xl bg-slate-950/75 border border-white/15 space-y-2">
            <div className="flex items-center gap-2 text-sky-300 text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>Contrôle central du propriétaire</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tous les indicateurs ci-dessus sont calculés en direct à partir des collections Firestore vérifiées.
              Vous pouvez basculer vers les espaces <strong>Project Manager</strong>, <strong>Responsable Client</strong> ou <strong>Chef d’équipe</strong> depuis la barre de vue ci-dessus pour opérer directement.
            </p>
          </div>
        </div>
      )}

      {/* USERS & ROLES */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-black text-white">Comptes internes, rôles & statuts</h2>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await syncStaffDirectoryFromUsers(users);
                    onNotify(`Annuaire PM synchronisé (${users.length} comptes).`);
                  } catch (err) {
                    console.error(err);
                    onNotify('Erreur lors de la synchronisation de l’annuaire.');
                  }
                }}
                disabled={usersLoading || users.length === 0}
                className="px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Synchroniser annuaire PM
              </button>
              <div className="relative flex-1 sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher nom, email, rôle..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>
          </div>

          {usersLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">Chargement des utilisateurs...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Aucun utilisateur trouvé.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/15 bg-slate-950/80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/90 text-slate-300 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="p-3">Utilisateur</th>
                    <th className="p-3">Rôle</th>
                    <th className="p-3">Statut</th>
                    <th className="p-3">Fiche Travailleur liée</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredUsers.map((u) => {
                    const isProtectedAdmin = u.role === 'admin';
                    return (
                      <tr key={u.uid} className="hover:bg-white/5">
                        <td className="p-3">
                          <div className="font-bold text-white">{u.displayName || 'Sans nom'}</div>
                          <div className="text-[11px] text-slate-400">{u.email || u.uid}</div>
                        </td>
                        <td className="p-3">
                          <select
                            disabled={isProtectedAdmin || savingUid === u.uid}
                            value={u.role}
                            onChange={(e) =>
                              handleUpdateUser(u, e.target.value as UserRole, u.status, u.workerId)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white disabled:opacity-50"
                          >
                            <option value="client">Client</option>
                            <option value="worker">Travailleur (Worker)</option>
                            <option value="team_lead">Chef d’équipe (Team Lead)</option>
                            <option value="customer_manager">Responsable Client</option>
                            <option value="project_manager">Project Manager</option>
                            {(isPrimaryOwner || u.role === 'dg') && (
                              <option value="dg">Directeur Général (DG)</option>
                            )}
                            {isProtectedAdmin && <option value="admin">Administrateur (/admins)</option>}
                          </select>
                        </td>
                        <td className="p-3">
                          <select
                            disabled={isProtectedAdmin || savingUid === u.uid}
                            value={u.status}
                            onChange={(e) =>
                              handleUpdateUser(u, u.role, e.target.value as UserProfileStatus, u.workerId)
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-50 ${
                              u.status === 'active'
                                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                : u.status === 'suspended'
                                ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                : 'bg-slate-900 border-white/15 text-slate-300'
                            }`}
                          >
                            <option value="active">Actif</option>
                            <option value="inactive">Inactif</option>
                            <option value="suspended">Suspendu</option>
                          </select>
                        </td>
                        <td className="p-3">
                          <select
                            disabled={isProtectedAdmin || savingUid === u.uid}
                            value={u.workerId || ''}
                            onChange={(e) =>
                              handleUpdateUser(u, u.role, u.status, e.target.value || null)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white disabled:opacity-50"
                          >
                            <option value="">— Aucune —</option>
                            {workers.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.professionalId || w.id} • {w.fullName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => {
                              setSelectedUserUid(u.uid);
                              setTab('permissions');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-[11px] font-bold cursor-pointer"
                          >
                            Permissions
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* GRANULAR PERMISSIONS MATRIX */}
      {tab === 'permissions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white">Matrice de permissions granulaires</h2>
              <p className="text-xs text-slate-400">
                Principe du moindre privilège — surcharges enregistrées dans <code className="text-sky-300">/musala_user_permissions/&#123;uid&#125;</code> et journalisées.
              </p>
            </div>
            <select
              value={selectedUserUid}
              onChange={(e) => setSelectedUserUid(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-xs text-white"
            >
              <option value="">-- Sélectionner un employé --</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName || u.email} ({ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          </div>

          {!selectedUser ? (
            <div className="p-10 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Sélectionnez un utilisateur ci-dessus pour ajuster précisément ses permissions.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-black text-white">{selectedUser.displayName || selectedUser.email}</span>
                  <span className="text-slate-400 ml-2">• Rôle : {ROLE_LABELS[selectedUser.role]}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Surcharges : <span className="text-emerald-300 font-bold">+{selectedPermDoc?.granted?.length || 0}</span> /{' '}
                  <span className="text-rose-300 font-bold">-{selectedPermDoc?.revoked?.length || 0}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {permissionGroups.map(([group, perms]) => (
                  <div key={group} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-2.5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">{group}</h3>
                    {perms.map((p) => {
                      const enabled = isEffectivePermission(selectedUser, p.key);
                      const isDefault = (DEFAULT_ROLE_PERMISSIONS[selectedUser.role] || []).includes(p.key);
                      return (
                        <label
                          key={p.key}
                          className="flex items-start justify-between gap-2 text-xs p-2 rounded-xl bg-slate-900/60 hover:bg-slate-900 cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-white">{p.label}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {p.key} {isDefault && <span className="text-sky-400">(défaut rôle)</span>}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            disabled={selectedUser.role === 'admin' || savingUid === selectedUser.uid}
                            checked={enabled}
                            onChange={() => handleTogglePermission(selectedUser, p.key)}
                            className="mt-1 accent-[#00D7FF] w-4 h-4 cursor-pointer"
                          />
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* REVIEWS MODERATION */}
      {tab === 'reviews' && (
        <div className="space-y-4">
          <h2 className="text-base font-black text-white">Supervision & modération des évaluations (AFTER_MISSION)</h2>
          {reviews.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Aucune évaluation enregistrée pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] text-sky-300 mr-2">{rev.missionCode}</span>
                      <span className="font-bold text-white">{rev.workerName}</span>
                      <span className="text-slate-400 ml-1">({rev.workerProfessionalId})</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 font-black">
                      {rev.ratings?.overall}/5 ★
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Type : <strong>{rev.reviewType === 'client' ? 'Avis client' : 'Interne'}</strong> • Statut :{' '}
                    <strong className={rev.moderationStatus === 'hidden' ? 'text-rose-300' : 'text-emerald-300'}>
                      {rev.moderationStatus || 'visible'}
                    </strong>
                  </div>
                  {rev.comment && <p className="text-slate-200 italic">“{rev.comment}”</p>}
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    {rev.moderationStatus !== 'visible' && (
                      <button
                        onClick={() => moderateReview(rev.id, 'visible').then(() => onNotify('Avis rendu visible.'))}
                        className="px-3 py-1 rounded-lg bg-emerald-600/80 hover:bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Afficher
                      </button>
                    )}
                    {rev.moderationStatus !== 'hidden' && (
                      <button
                        onClick={() => moderateReview(rev.id, 'hidden', 'Modéré par administrateur').then(() => onNotify('Avis masqué.'))}
                        className="px-3 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" /> Masquer
                      </button>
                    )}
                    {rev.moderationStatus !== 'flagged' && (
                      <button
                        onClick={() => moderateReview(rev.id, 'flagged', 'À vérifier').then(() => onNotify('Avis signalé.'))}
                        className="px-3 py-1 rounded-lg bg-amber-600/70 hover:bg-amber-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" /> Signaler
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* IMMUTABLE ACTIVITY LOGS (SEARCHABLE & PAGINATED) */}
      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-black text-white">
              Journal d’activité immuable ({filteredLogs.length} / {logs.length} dernières actions)
            </h2>
            <StatusBadge tone="info" mono>limit(100) · lecture seule</StatusBadge>
          </div>
          <SearchFilterBar
            value={logSearch}
            onChange={(v) => {
              setLogSearch(v);
              setLogPage(1);
            }}
            placeholder="Filtrer par action, acteur, collection, détail..."
            ariaLabel="Filtrer les journaux d’audit"
          />
          {logsLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">Chargement des journaux...</div>
          ) : filteredLogs.length === 0 ? (
            <EmptyState title="Aucune entrée correspondante dans le journal d’audit" />
          ) : (
            <div className="space-y-2">
              {pagedLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-950/80 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge tone={log.result === 'error' ? 'danger' : 'info'} mono>
                        {log.action}
                      </StatusBadge>
                      <span className="font-bold text-white">{log.actorName}</span>
                      {log.actorRole && (
                        <StatusBadge tone="neutral" mono>{log.actorRole}</StatusBadge>
                      )}
                      <span className="text-slate-400 truncate">
                        → {log.resourceType}/{log.resourceId}
                      </span>
                    </div>
                    <p className="text-slate-300 text-[11px] leading-relaxed">{log.details}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {formatFirestoreDate(log.createdAt)}
                  </span>
                </div>
              ))}
              <PaginationBar
                page={safeLogPage}
                pageSize={LOG_PAGE_SIZE}
                totalItems={filteredLogs.length}
                onPageChange={setLogPage}
                label="entrées d’audit"
              />
            </div>
          )}
        </div>
      )}

      {/* PROFILS TRAVAILLEURS & DEMANDES DE POSTE */}
      {tab === 'workers_profiles' && (
        <AdminWorkerProfilesTab
          workers={workers}
          positionRequests={positionRequests}
          canManage={canReviewPositions}
          currentUid={user?.uid}
          isPrimaryOwner={isPrimaryOwner}
          onReviewRequest={reviewPositionRequest}
          onUpdateOfficialPosition={updateWorkerOfficialPosition}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
