import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Wrench,
  Plus,
  Edit3,
  Archive,
  Sparkles,
} from 'lucide-react';
import { PRIMARY_OWNER_UID, useAuth } from '../../context/AuthContext';
import { UserProfile, UserProfileStatus, UserRole } from '../../types';
import { MusalaPermission, MusalaStaffDirectoryEntry, MusalaTrade, SkillLevel } from '../../types/musala';
import {
  useMusalaActivityLogs,
  useMusalaAssignments,
  useMusalaOrders,
  useMusalaPositionRequests,
  useMusalaProjects,
  useMusalaReports,
  useMusalaReviews,
  useMusalaStaffDirectory,
  useMusalaTasks,
  useMusalaTeams,
  useMusalaTrades,
  useMusalaUsers,
  useMusalaWorkers,
} from '../../utils/useMusala';
import { AdminWorkerProfilesTab } from './AdminWorkerProfilesTab';
import {
  ALL_MUSALA_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABELS,
  TRADE_APPROVAL_LABELS,
} from '../../utils/musalaHelpers';
import { canValidateWorkerSkills, isTestUserAccount } from '../../utils/musalaCoreLogic';
import { formatFirestoreDate } from '../../utils/csvExport';
import { AlertBanner, EmptyState, PaginationBar, SearchFilterBar, SectionCard, StatusBadge, TabStrip } from '../shared/ui';

interface AdminWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isPrimaryOwner, isDG, sessionStatus, permissions } = useAuth();
  const {
    users,
    userPermissions,
    loading: usersLoading,
    updateUserRoleAndStatus,
    syncStaffDirectoryFromUsers,
    saveUserPermissions,
  } = useMusalaUsers(true);
  const { directory: staffDirectory } = useMusalaStaffDirectory(true);
  const lastDirSyncRef = useRef<string>('');

  useEffect(() => {
    if (usersLoading || users.length === 0) return;
    const dirByUid = new Map<string, MusalaStaffDirectoryEntry>(
      staffDirectory.map((d) => [d.uid, d])
    );
    const needsSync = users.some((u) => {
      const entry = dirByUid.get(u.uid);
      const expectedName = (u.displayName || u.email || 'Collaborateur ICDD').slice(0, 120);
      return (
        !entry ||
        entry.role !== u.role ||
        entry.status !== u.status ||
        (entry.workerId || null) !== (u.workerId || null) ||
        entry.displayName !== expectedName
      );
    });
    if (!needsSync) return;
    const signature = users
      .map((u) => `${u.uid}:${u.role}:${u.status}:${u.workerId || ''}:${u.displayName || ''}`)
      .join('|');
    if (lastDirSyncRef.current === signature) return;
    lastDirSyncRef.current = signature;
    syncStaffDirectoryFromUsers(users).catch(() => {
      lastDirSyncRef.current = '';
    });
  }, [users, usersLoading, staffDirectory]);
  const { orders } = useMusalaOrders(true);
  const { projects } = useMusalaProjects(true);
  const { workers, updateWorkerOfficialPosition, validateWorkerSkill, deleteWorker } = useMusalaWorkers(true);
  const {
    trades,
    loading: tradesLoading,
    seedDefaultTrades,
    saveTrade,
    toggleTradeStatus,
    approveTradeAsDg,
  } = useMusalaTrades(true);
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

  const [tab, setTab] = useState<
    'overview' | 'users' | 'trades' | 'workers_profiles' | 'permissions' | 'reviews' | 'logs'
  >('overview');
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

  // Trades governance state (M9-01)
  const [tradeSearch, setTradeSearch] = useState('');
  const [showTradeForm, setShowTradeForm] = useState(false);
  const [editingTrade, setEditingTrade] = useState<MusalaTrade | null>(null);
  const [tradeCode, setTradeCode] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [tradeCategory, setTradeCategory] = useState('Technique');
  const [tradeDescription, setTradeDescription] = useState('');
  const [tradeSkillsText, setTradeSkillsText] = useState('');
  const [tradeQualsText, setTradeQualsText] = useState('');
  const [tradeCriteria, setTradeCriteria] = useState('');
  const [tradeDefaultLevel, setTradeDefaultLevel] = useState<SkillLevel>('intermediaire');
  const [tradeSaving, setTradeSaving] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);

  const canDgApproveTrades = isPrimaryOwner || isDG || userProfile?.role === 'dg';
  const canValidateSkills = useMemo(
    () =>
      canValidateWorkerSkills({
        isPrimaryOwner,
        isDg: isDG,
        userRole: userProfile?.role,
        sessionStatus,
        explicitPermissions: permissions,
      }),
    [isPrimaryOwner, isDG, userProfile?.role, sessionStatus, permissions]
  );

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

  const filteredTrades = useMemo(() => {
    const q = tradeSearch.trim().toLowerCase();
    if (!q) return trades;
    return trades.filter(
      (t) =>
        t.code.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.associatedSkills || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [trades, tradeSearch]);

  const selectedUser = users.find((u) => u.uid === selectedUserUid) || null;
  const selectedPermDoc = selectedUser ? userPermissions[selectedUser.uid] : undefined;

  const isEffectivePermission = (u: UserProfile, perm: MusalaPermission): boolean => {
    if (u.uid === PRIMARY_OWNER_UID || u.role === 'dg') return true;
    const doc = userPermissions[u.uid];
    if (doc?.revoked?.includes(perm)) return false;
    if (doc?.granted?.includes(perm)) return true;
    return (DEFAULT_ROLE_PERMISSIONS[u.role] || []).includes(perm);
  };

  const handleTogglePermission = async (u: UserProfile, perm: MusalaPermission) => {
    if (!isPrimaryOwner) {
      onNotify('Seul le Propriétaire principal (OWNER) peut modifier les surcharges de permissions.');
      return;
    }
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
    if (u.uid === PRIMARY_OWNER_UID || u.role === 'admin') {
      onNotify('Les comptes administrateurs techniques (/admins) et le propriétaire sont protégés.');
      return;
    }
    if ((u.role === 'dg' || role === 'dg') && !isPrimaryOwner) {
      onNotify('Seul le Propriétaire principal (OWNER) peut attribuer ou modifier le rôle DG.');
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
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        onNotify(
          'Erreur de permission Firestore lors de la modification du rôle. Vérifiez que les règles Firestore à jour sont déployées et que le compte cible n’est pas un administrateur protégé.'
        );
      } else {
        onNotify(msg || 'Erreur : impossible de modifier cet utilisateur.');
      }
    } finally {
      setSavingUid(null);
    }
  };

  const openCreateTrade = () => {
    setEditingTrade(null);
    setTradeCode('');
    setTradeName('');
    setTradeCategory('Technique');
    setTradeDescription('');
    setTradeSkillsText('');
    setTradeQualsText('');
    setTradeCriteria('');
    setTradeDefaultLevel('intermediaire');
    setTradeError(null);
    setShowTradeForm(true);
  };

  const openEditTrade = (t: MusalaTrade) => {
    setEditingTrade(t);
    setTradeCode(t.code);
    setTradeName(t.name);
    setTradeCategory(t.category || 'Technique');
    setTradeDescription(t.description || '');
    setTradeSkillsText((t.associatedSkills || []).join(', '));
    setTradeQualsText((t.requiredQualifications || []).join(', '));
    setTradeCriteria(t.validationCriteria || '');
    setTradeDefaultLevel(t.defaultSkillLevel || 'intermediaire');
    setTradeError(null);
    setShowTradeForm(true);
  };

  const handleSaveTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrimaryOwner || tradeSaving) return;
    setTradeSaving(true);
    setTradeError(null);
    try {
      await saveTrade(
        {
          id: editingTrade?.id,
          code: tradeCode,
          name: tradeName,
          category: tradeCategory,
          description: tradeDescription,
          associatedSkills: tradeSkillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          requiredQualifications: tradeQualsText
            .split(',')
            .map((q) => q.trim())
            .filter(Boolean),
          validationCriteria: tradeCriteria,
          defaultSkillLevel: tradeDefaultLevel,
        },
        editingTrade
      );
      onNotify(editingTrade ? `Métier ${tradeCode} mis à jour.` : `Métier ${tradeCode} créé.`);
      setShowTradeForm(false);
      setEditingTrade(null);
    } catch (err) {
      setTradeError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setTradeSaving(false);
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
      <TabStrip
        ariaLabel="Navigation gouvernance Musala"
        activeId={tab}
        accent="violet"
        onSelect={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'overview', label: 'Vue globale & KPIs', icon: BarChart3 },
          { id: 'users', label: 'Utilisateurs & Rôles', icon: Users, badge: users.length },
          { id: 'trades', label: 'Référentiel Métiers', icon: Wrench, badge: trades.length },
          {
            id: 'workers_profiles',
            label: 'Profils & Compétences',
            icon: Briefcase,
            badge: pendingPositionRequests > 0 ? pendingPositionRequests : workers.length,
          },
          { id: 'permissions', label: 'Matrice Permissions', icon: KeyRound },
          { id: 'reviews', label: 'Évaluations', icon: Star, badge: reviews.length },
          { id: 'logs', label: 'Journal d’audit', icon: Activity, badge: logs.length },
        ]}
      />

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
              <span>Gouvernance centrale & séparation technique/métier</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tous les indicateurs ci-dessus sont calculés en direct à partir des collections Firestore vérifiées.
              La création/modification du <strong>Référentiel Métiers</strong> est réservée au Propriétaire principal (OWNER), sa validation métier à la <strong>Direction Générale (DG)</strong>, et les comptes administrateurs techniques conservent uniquement la gestion des accès et la lecture d’audit.
            </p>
          </div>
        </div>
      )}

      {/* TRADES REGISTRY (M9-01 / M9-D1 / M9-D2) */}
      {tab === 'trades' && (
        <div className="space-y-4">
          <SectionCard
            title={`Référentiel officiel des métiers (${trades.length})`}
            subtitle="OWNER crée, modifie et désactive en sécurité (sans suppression). Le DG valide/archive les fiches métier."
            action={
              isPrimaryOwner ? (
                <div className="flex flex-wrap items-center gap-2">
                  {trades.length === 0 && (
                    <button
                      type="button"
                      disabled={tradeSaving}
                      onClick={async () => {
                        try {
                          setTradeSaving(true);
                          const created = await seedDefaultTrades();
                          onNotify(`${created} métiers officiels initialisés.`);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Erreur d’initialisation.');
                        } finally {
                          setTradeSaving(false);
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Initialiser les 11 métiers standard</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateTrade}
                    className="px-3 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nouveau métier</span>
                  </button>
                </div>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {!isPrimaryOwner && (
                <AlertBanner tone={canDgApproveTrades ? 'info' : 'warning'}>
                  {canDgApproveTrades
                    ? 'Mode Direction Générale (DG) : vous pouvez approuver ou archiver les métiers créés par le Propriétaire.'
                    : 'Lecture seule : seul le Propriétaire principal (OWNER) peut créer, modifier ou désactiver un métier.'}
                </AlertBanner>
              )}

              {showTradeForm && isPrimaryOwner && (
                <form
                  onSubmit={handleSaveTrade}
                  className="p-4 rounded-2xl bg-slate-900/90 border border-sky-400/35 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-white">
                      {editingTrade ? `Modifier le métier ${editingTrade.code}` : 'Créer un métier officiel'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowTradeForm(false)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>
                  {tradeError && <AlertBanner tone="danger">{tradeError}</AlertBanner>}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">Code unique *</label>
                      <input
                        type="text"
                        required
                        maxLength={24}
                        disabled={Boolean(editingTrade)}
                        value={tradeCode}
                        onChange={(e) => setTradeCode(e.target.value.toUpperCase())}
                        placeholder="EX: PEINTRE_DECO"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white font-mono disabled:opacity-60"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-slate-300 font-semibold mb-1">Nom officiel *</label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={tradeName}
                        onChange={(e) => setTradeName(e.target.value)}
                        placeholder="Ex. Peintre décorateur"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">Catégorie</label>
                      <input
                        type="text"
                        value={tradeCategory}
                        onChange={(e) => setTradeCategory(e.target.value)}
                        placeholder="Décoration / Technique..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Description opérationnelle</label>
                    <textarea
                      rows={2}
                      value={tradeDescription}
                      onChange={(e) => setTradeDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Compétences associées (séparées par virgule)
                      </label>
                      <input
                        type="text"
                        value={tradeSkillsText}
                        onChange={(e) => setTradeSkillsText(e.target.value)}
                        placeholder="Enduit décoratif, Peinture acrylique, Stucco"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Qualifications requises (séparées par virgule)
                      </label>
                      <input
                        type="text"
                        value={tradeQualsText}
                        onChange={(e) => setTradeQualsText(e.target.value)}
                        placeholder="Lecture plan, Travail en hauteur"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-slate-300 font-semibold mb-1">Critères de validation</label>
                      <input
                        type="text"
                        value={tradeCriteria}
                        onChange={(e) => setTradeCriteria(e.target.value)}
                        placeholder="Ex. Essai chantier supervisé + respect sécurité"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">Niveau par défaut</label>
                      <select
                        value={tradeDefaultLevel}
                        onChange={(e) => setTradeDefaultLevel(e.target.value as SkillLevel)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white"
                      >
                        <option value="debutant">Débutant</option>
                        <option value="intermediaire">Intermédiaire</option>
                        <option value="confirme">Confirmé</option>
                        <option value="expert">Expert</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTradeForm(false)}
                      className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={tradeSaving}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      {tradeSaving ? 'Enregistrement...' : editingTrade ? 'Mettre à jour' : 'Créer le métier'}
                    </button>
                  </div>
                </form>
              )}

              <SearchFilterBar
                value={tradeSearch}
                onChange={setTradeSearch}
                placeholder="Rechercher par code, nom, catégorie ou compétence..."
                ariaLabel="Filtrer les métiers"
              />

              {tradesLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">Chargement du référentiel...</div>
              ) : filteredTrades.length === 0 ? (
                <EmptyState
                  icon={<Wrench className="w-5 h-5" />}
                  title="Aucun métier dans le référentiel"
                  description={
                    isPrimaryOwner
                      ? 'Cliquez sur « Initialiser les 11 métiers standard » ou « Nouveau métier ».'
                      : 'Le Propriétaire principal n’a pas encore publié de métiers.'
                  }
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {filteredTrades.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <StatusBadge tone="accent" mono>{t.code}</StatusBadge>
                            <span className="font-bold text-white text-sm">{t.name}</span>
                            <StatusBadge tone={t.status === 'active' ? 'success' : 'danger'}>
                              {t.status === 'active' ? 'Actif' : 'Désactivé'}
                            </StatusBadge>
                            <StatusBadge
                              tone={
                                t.approvalStatus === 'approved'
                                  ? 'success'
                                  : t.approvalStatus === 'archived'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {TRADE_APPROVAL_LABELS[t.approvalStatus || 'draft']}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Catégorie : <strong className="text-slate-200">{t.category}</strong> • Niveau :{' '}
                            <strong className="text-slate-200">{t.defaultSkillLevel || 'intermediaire'}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isPrimaryOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTrade(t)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3 text-sky-300" />
                                <span>Modifier</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await toggleTradeStatus(
                                      t,
                                      t.status === 'active' ? 'inactive' : 'active'
                                    );
                                    onNotify(
                                      `Métier ${t.code} ${t.status === 'active' ? 'désactivé en sécurité' : 'réactivé'}.`
                                    );
                                  } catch (err) {
                                    onNotify(err instanceof Error ? err.message : 'Erreur.');
                                  }
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  t.status === 'active'
                                    ? 'bg-rose-950/60 hover:bg-rose-900 border-rose-500/35 text-rose-200'
                                    : 'bg-emerald-950/60 hover:bg-emerald-900 border-emerald-500/35 text-emerald-200'
                                }`}
                              >
                                {t.status === 'active' ? 'Désactiver' : 'Réactiver'}
                              </button>
                            </>
                          )}
                          {canDgApproveTrades && t.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await approveTradeAsDg(t, 'approved', 'Validé en gouvernance DG');
                                  onNotify(`Métier ${t.code} validé par la DG.`);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Erreur validation DG.');
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Valider (DG)
                            </button>
                          )}
                          {canDgApproveTrades && t.approvalStatus !== 'archived' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await approveTradeAsDg(t, 'archived', 'Archivé en gouvernance DG');
                                  onNotify(`Métier ${t.code} archivé par la DG.`);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Erreur archivage DG.');
                                }
                              }}
                              className="px-2 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900 border border-amber-500/35 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Archive className="w-3 h-3" />
                              <span>Archiver</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {t.description && <p className="text-slate-300 text-[11px]">{t.description}</p>}

                      {t.associatedSkills && t.associatedSkills.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1 border-t border-white/5">
                          {t.associatedSkills.map((sk) => (
                            <StatusBadge key={sk} tone="info">{sk}</StatusBadge>
                          ))}
                        </div>
                      )}

                      {t.validationCriteria && (
                        <div className="text-[11px] text-slate-400">
                          Critères : <span className="text-slate-200">{t.validationCriteria}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>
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
                    const isProtectedAdmin =
                      u.uid === PRIMARY_OWNER_UID ||
                      u.role === 'admin' ||
                      (u.role === 'dg' && !isPrimaryOwner);
                    return (
                      <tr key={u.uid} className="hover:bg-white/5">
                        <td className="p-3">
                          <div className="font-bold text-white">
                            {u.displayName || 'Sans nom'}
                            {u.uid === PRIMARY_OWNER_UID && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                OWNER
                              </span>
                            )}
                            {u.uid !== PRIMARY_OWNER_UID && isTestUserAccount(u) && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                                Compte test
                              </span>
                            )}
                          </div>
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
                            {u.role === 'admin' && <option value="admin">Administrateur Technique</option>}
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
                  {u.displayName || u.email} ({u.uid === PRIMARY_OWNER_UID ? 'OWNER' : ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          </div>

          {!isPrimaryOwner && (
            <AlertBanner tone="warning">
              Seul le Propriétaire principal (OWNER) peut modifier les surcharges de permissions dans{' '}
              <code>/musala_user_permissions</code>. Les administrateurs techniques ne peuvent pas s’auto-attribuer de droits métier.
            </AlertBanner>
          )}

          {!selectedUser ? (
            <div className="p-10 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-xs text-slate-400">
              Sélectionnez un utilisateur ci-dessus pour ajuster précisément ses permissions.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-black text-white">{selectedUser.displayName || selectedUser.email}</span>
                  <span className="text-slate-400 ml-2">
                    • Rôle : {selectedUser.uid === PRIMARY_OWNER_UID ? 'Propriétaire (OWNER)' : ROLE_LABELS[selectedUser.role]}
                  </span>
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
                      const isDefault =
                        selectedUser.uid === PRIMARY_OWNER_UID ||
                        (DEFAULT_ROLE_PERMISSIONS[selectedUser.role] || []).includes(p.key);
                      const disabled =
                        !isPrimaryOwner ||
                        selectedUser.uid === PRIMARY_OWNER_UID ||
                        selectedUser.role === 'dg' ||
                        savingUid === selectedUser.uid;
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
                            disabled={disabled}
                            checked={enabled}
                            onChange={() => handleTogglePermission(selectedUser, p.key)}
                            className="mt-1 accent-[#00D7FF] w-4 h-4 cursor-pointer disabled:opacity-40"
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

      {/* PROFILS TRAVAILLEURS, COMPÉTENCES & DEMANDES DE POSTE */}
      {tab === 'workers_profiles' && (
        <AdminWorkerProfilesTab
          workers={workers}
          positionRequests={positionRequests}
          trades={trades}
          canManage={canReviewPositions}
          canValidateSkills={canValidateSkills}
          canDeleteWorker={isPrimaryOwner || isDG}
          currentUid={user?.uid}
          isPrimaryOwner={isPrimaryOwner}
          onReviewRequest={reviewPositionRequest}
          onUpdateOfficialPosition={updateWorkerOfficialPosition}
          onValidateWorkerSkill={validateWorkerSkill}
          onDeleteWorker={deleteWorker}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
