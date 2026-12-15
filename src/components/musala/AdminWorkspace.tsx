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
import {
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  PaginationBar,
  SearchFilterBar,
  SectionCard,
  StatCard,
  StatusBadge,
  StepFormWizard,
  TabStrip,
} from '../shared/ui';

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

  // Trades governance wizard modal state (M9-01)
  const [tradeSearch, setTradeSearch] = useState('');
  const [showTradeForm, setShowTradeForm] = useState(false);
  const [tradeStep, setTradeStep] = useState(0);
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
      onNotify(`Compte ${u.email} mis à jour (${ROLE_LABELS[role]} · ${status}).`);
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
    setTradeStep(0);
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
    setTradeStep(0);
    setShowTradeForm(true);
  };

  const handleSaveTrade = async () => {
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

  const canProceedTradeStep =
    tradeStep === 0 ? Boolean(tradeCode.trim() && tradeName.trim()) : true;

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
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              accent="violet"
              label="Commandes totales"
              value={metrics.totalOrders}
              sub="Flux commercial"
              icon={<ClipboardList className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Projets actifs"
              value={metrics.activeProjects}
              sub={`${metrics.completedProjects} terminés · ${metrics.delayedProjects} en retard`}
              icon={<Briefcase className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Progression moyenne"
              value={`${metrics.avgProgress}%`}
              sub={`Sur ${metrics.totalProjects} projets`}
              tone="accent"
              icon={<BarChart3 className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Travailleurs actifs"
              value={metrics.activeWorkers}
              sub={`${metrics.teamsCount} équipes actives`}
              icon={<Users className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Missions en cours"
              value={metrics.missionsInProgress}
              sub={`${metrics.missionsValidated} validées`}
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Tâches en retard"
              value={metrics.overdueTasks}
              sub="Échéance dépassée"
              tone={metrics.overdueTasks > 0 ? 'warning' : 'default'}
              icon={<AlertTriangle className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Rapports en attente"
              value={metrics.pendingReports}
              sub={`${metrics.validatedReports} validés`}
              icon={<Activity className="w-4 h-4" />}
            />
            <StatCard
              accent="violet"
              label="Note moyenne clients"
              value={metrics.avgRating}
              sub={`${metrics.reviewsCount} avis AFTER_MISSION`}
              icon={<Star className="w-4 h-4" />}
            />
          </div>

          <SectionCard
            kicker="Séparation des rôles"
            accent="violet"
            title="Gouvernance centrale & contrôle métier"
          >
            <div className="flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
              <ShieldCheck className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
              <p>
                Tous les indicateurs ci-dessus sont calculés en direct à partir des collections Firestore vérifiées.
                La création et modification du <strong className="text-white">Référentiel Métiers</strong> est réservée au Propriétaire principal (OWNER),
                sa validation métier à la <strong className="text-white">Direction Générale (DG)</strong>, et les comptes administrateurs techniques
                conservent uniquement la gestion des accès et la lecture d’audit.
              </p>
            </div>
          </SectionCard>
        </div>
      )}

      {/* TRADES REGISTRY (M9-01 / M9-D1 / M9-D2) */}
      {tab === 'trades' && (
        <div className="space-y-4">
          <SectionCard
            kicker="Référentiel ICDD"
            accent="violet"
            title={`Référentiel officiel des métiers (${trades.length})`}
            subtitle="OWNER crée, modifie et désactive en sécurité. Le DG valide ou archive les fiches métier."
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
                      className="min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600/85 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Initialiser les 11 métiers standard</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateTrade}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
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
                      className="p-4 sm:p-5 rounded-[22px] bg-white/[0.03] border border-white/10 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <StatusBadge tone="accent" mono>{t.code}</StatusBadge>
                            <span className="font-display font-bold text-white text-sm">{t.name}</span>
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
                            {t.category} · Niveau : <strong className="text-slate-200">{t.defaultSkillLevel || 'intermediaire'}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          {isPrimaryOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTrade(t)}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#00D7FF]" />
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
                                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${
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
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600/85 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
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
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-950/60 hover:bg-amber-900 border border-amber-500/35 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              <span>Archiver</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {t.description && <p className="text-slate-300 text-[11px] leading-relaxed">{t.description}</p>}

                      {t.associatedSkills && t.associatedSkills.length > 0 && (
                        <p className="text-[11px] text-sky-200/90 pt-1 border-t border-white/[0.07]">
                          Compétences : {t.associatedSkills.join(' · ')}
                        </p>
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
        <SectionCard
          kicker="Contrôle d’accès"
          accent="violet"
          title="Comptes internes, rôles & statuts"
          subtitle="Gestion des affectations métier et liaison avec les fiches travailleurs"
          action={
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
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#005EA6]/30 hover:bg-[#005EA6]/45 border border-[#00D7FF]/35 text-sky-100 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Synchroniser annuaire PM
            </button>
          }
        >
          <div className="space-y-4">
            <SearchFilterBar
              value={search}
              onChange={setSearch}
              placeholder="Rechercher nom, email, rôle..."
              ariaLabel="Rechercher un utilisateur"
            />

            {usersLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">Chargement des utilisateurs...</div>
            ) : filteredUsers.length === 0 ? (
              <EmptyState icon={<Users className="w-5 h-5" />} title="Aucun utilisateur trouvé." />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/12 bg-slate-950/60">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.04] text-slate-300 font-mono uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3.5">Utilisateur</th>
                      <th className="p-3.5">Rôle</th>
                      <th className="p-3.5">Statut</th>
                      <th className="p-3.5">Fiche Travailleur liée</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    {filteredUsers.map((u) => {
                      const isProtectedAdmin =
                        u.uid === PRIMARY_OWNER_UID ||
                        u.role === 'admin' ||
                        (u.role === 'dg' && !isPrimaryOwner);
                      return (
                        <tr key={u.uid} className="hover:bg-white/[0.03] transition-colors">
                          <td className="p-3.5">
                            <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                              <span>{u.displayName || 'Sans nom'}</span>
                              {u.uid === PRIMARY_OWNER_UID && (
                                <StatusBadge tone="warning">OWNER</StatusBadge>
                              )}
                              {u.uid !== PRIMARY_OWNER_UID && isTestUserAccount(u) && (
                                <StatusBadge tone="warning">Compte test</StatusBadge>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">{u.email || u.uid}</div>
                          </td>
                          <td className="p-3.5">
                            <select
                              disabled={isProtectedAdmin || savingUid === u.uid}
                              value={u.role}
                              onChange={(e) =>
                                handleUpdateUser(u, e.target.value as UserRole, u.status, u.workerId)
                              }
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white disabled:opacity-50"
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
                          <td className="p-3.5">
                            <select
                              disabled={isProtectedAdmin || savingUid === u.uid}
                              value={u.status}
                              onChange={(e) =>
                                handleUpdateUser(u, u.role, e.target.value as UserProfileStatus, u.workerId)
                              }
                              className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold disabled:opacity-50 ${
                                u.status === 'active'
                                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                  : u.status === 'suspended'
                                    ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                    : 'bg-slate-950 border-white/15 text-slate-300'
                              }`}
                            >
                              <option value="active">Actif</option>
                              <option value="inactive">Inactif</option>
                              <option value="suspended">Suspendu</option>
                            </select>
                          </td>
                          <td className="p-3.5">
                            <select
                              disabled={isProtectedAdmin || savingUid === u.uid}
                              value={u.workerId || ''}
                              onChange={(e) =>
                                handleUpdateUser(u, u.role, u.status, e.target.value || null)
                              }
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white disabled:opacity-50"
                            >
                              <option value="">— Aucune —</option>
                              {workers.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.professionalId || w.id} · {w.fullName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedUserUid(u.uid);
                                setTab('permissions');
                              }}
                              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#005EA6]/25 hover:bg-[#005EA6]/40 border border-[#00D7FF]/30 text-sky-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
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
        </SectionCard>
      )}

      {/* GRANULAR PERMISSIONS MATRIX */}
      {tab === 'permissions' && (
        <SectionCard
          kicker="Moindre privilège"
          accent="violet"
          title="Matrice de permissions granulaires"
          subtitle="Surcharges enregistrées dans /musala_user_permissions/{uid} et journalisées"
          action={
            <select
              value={selectedUserUid}
              onChange={(e) => setSelectedUserUid(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="">-- Sélectionner un employé --</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName || u.email} ({u.uid === PRIMARY_OWNER_UID ? 'OWNER' : ROLE_LABELS[u.role]})
                </option>
              ))}
            </select>
          }
        >
          <div className="space-y-4">
            {!isPrimaryOwner && (
              <AlertBanner tone="warning">
                Seul le Propriétaire principal (OWNER) peut modifier les surcharges de permissions dans{' '}
                <code>/musala_user_permissions</code>. Les administrateurs techniques ne peuvent pas s’auto-attribuer de droits métier.
              </AlertBanner>
            )}

            {!selectedUser ? (
              <EmptyState
                icon={<KeyRound className="w-5 h-5" />}
                title="Sélectionnez un utilisateur"
                description="Choisissez un collaborateur ci-dessus pour ajuster précisément ses permissions."
              />
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white">{selectedUser.displayName || selectedUser.email}</span>
                    <span className="text-slate-400 ml-2">
                      · Rôle : {selectedUser.uid === PRIMARY_OWNER_UID ? 'Propriétaire (OWNER)' : ROLE_LABELS[selectedUser.role]}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    Surcharges : <span className="text-emerald-300 font-bold">+{selectedPermDoc?.granted?.length || 0}</span> /{' '}
                    <span className="text-rose-300 font-bold">-{selectedPermDoc?.revoked?.length || 0}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {permissionGroups.map(([group, perms]) => (
                    <div key={group} className="p-4 rounded-[22px] bg-white/[0.03] border border-white/12 space-y-2.5">
                      <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D7FF]">{group}</h3>
                      <div className="divide-y divide-white/[0.06]">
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
                              className="flex items-start justify-between gap-2 text-xs py-2.5 first:pt-0 last:pb-0 cursor-pointer"
                            >
                              <div>
                                <div className="font-semibold text-white">{p.label}</div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {p.key} {isDefault && <span className="text-[#00D7FF]">(défaut rôle)</span>}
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
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </SectionCard>
      )}

      {/* REVIEWS MODERATION */}
      {tab === 'reviews' && (
        <SectionCard
          kicker="Qualité & Modération"
          accent="violet"
          title="Supervision & modération des évaluations"
          subtitle="Avis clients AFTER_MISSION et retours internes"
        >
          {reviews.length === 0 ? (
            <EmptyState
              icon={<Star className="w-5 h-5" />}
              title="Aucune évaluation enregistrée pour le moment"
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="p-4 sm:p-5 rounded-[22px] bg-white/[0.03] border border-white/12 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] text-[#00D7FF] mr-2">{rev.missionCode}</span>
                      <span className="font-bold text-white">{rev.workerName}</span>
                      <span className="text-slate-400 ml-1">({rev.workerProfessionalId})</span>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 font-bold tabular-nums">
                      {rev.ratings?.overall}/5 ★
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Type : <strong>{rev.reviewType === 'client' ? 'Avis client' : 'Interne'}</strong> · Statut :{' '}
                    <strong className={rev.moderationStatus === 'hidden' ? 'text-rose-300' : 'text-emerald-300'}>
                      {rev.moderationStatus || 'visible'}
                    </strong>
                  </div>
                  {rev.comment && <p className="text-slate-200 italic">“{rev.comment}”</p>}
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    {rev.moderationStatus !== 'visible' && (
                      <button
                        type="button"
                        onClick={() => moderateReview(rev.id, 'visible').then(() => onNotify('Avis rendu visible.'))}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600/85 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Afficher
                      </button>
                    )}
                    {rev.moderationStatus !== 'hidden' && (
                      <button
                        type="button"
                        onClick={() => moderateReview(rev.id, 'hidden', 'Modéré par administrateur').then(() => onNotify('Avis masqué.'))}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" /> Masquer
                      </button>
                    )}
                    {rev.moderationStatus !== 'flagged' && (
                      <button
                        type="button"
                        onClick={() => moderateReview(rev.id, 'flagged', 'À vérifier').then(() => onNotify('Avis signalé.'))}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600/80 hover:bg-amber-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" /> Signaler
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* IMMUTABLE ACTIVITY LOGS (SEARCHABLE & PAGINATED) */}
      {tab === 'logs' && (
        <SectionCard
          kicker="Traçabilité"
          accent="violet"
          title={`Journal d’activité immuable (${filteredLogs.length} / ${logs.length})`}
          subtitle="Dernières actions tracées sur la plateforme (lecture seule)"
          action={<StatusBadge tone="info" mono>limit(100) · lecture seule</StatusBadge>}
        >
          <div className="space-y-4">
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
              <div className="divide-y divide-white/[0.08]">
                {pagedLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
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
                    <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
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
        </SectionCard>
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

      {/* MODAL 3 ÉTAPES : CRÉATION / ÉDITION MÉTIER OFFICIEL */}
      {showTradeForm && isPrimaryOwner && (
        <ModalShell
          kicker="Référentiel Métiers"
          title={editingTrade ? `Modifier le métier ${editingTrade.code}` : 'Créer un métier officiel'}
          subtitle="Configuration structurée en 3 étapes"
          onClose={() => !tradeSaving && setShowTradeForm(false)}
          maxWidth="xl"
        >
          <div className="space-y-4">
            {tradeError && <AlertBanner tone="danger">{tradeError}</AlertBanner>}

            <StepFormWizard
              steps={[
                { id: 'identity', label: 'Identité' },
                { id: 'skills', label: 'Compétences' },
                { id: 'criteria', label: 'Critères' },
              ]}
              currentStep={tradeStep}
              onStepChange={setTradeStep}
              canProceed={canProceedTradeStep}
              submitting={tradeSaving}
              submitLabel={editingTrade ? 'Mettre à jour' : 'Créer le métier'}
              onSubmit={handleSaveTrade}
              onCancel={() => !tradeSaving && setShowTradeForm(false)}
              validationMessage={
                tradeStep === 0 && (!tradeCode.trim() || !tradeName.trim())
                  ? 'Le code unique et le nom officiel du métier sont obligatoires.'
                  : null
              }
            >
              {tradeStep === 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Code unique *</label>
                      <input
                        type="text"
                        required
                        maxLength={24}
                        disabled={Boolean(editingTrade)}
                        value={tradeCode}
                        onChange={(e) => setTradeCode(e.target.value.toUpperCase())}
                        placeholder="EX: PEINTRE_DECO"
                        className={`${ICDD_INPUT_CLASS} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={ICDD_LABEL_CLASS}>Catégorie</label>
                      <input
                        type="text"
                        value={tradeCategory}
                        onChange={(e) => setTradeCategory(e.target.value)}
                        placeholder="Décoration / Technique..."
                        className={ICDD_INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Nom officiel *</label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={tradeName}
                      onChange={(e) => setTradeName(e.target.value)}
                      placeholder="Ex. Peintre décorateur"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Description opérationnelle</label>
                    <textarea
                      rows={2}
                      value={tradeDescription}
                      onChange={(e) => setTradeDescription(e.target.value)}
                      className={ICDD_TEXTAREA_CLASS}
                    />
                  </div>
                </div>
              )}

              {tradeStep === 1 && (
                <div className="space-y-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Compétences associées (séparées par virgule)</label>
                    <input
                      type="text"
                      value={tradeSkillsText}
                      onChange={(e) => setTradeSkillsText(e.target.value)}
                      placeholder="Enduit décoratif, Peinture acrylique, Stucco"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Qualifications requises (séparées par virgule)</label>
                    <input
                      type="text"
                      value={tradeQualsText}
                      onChange={(e) => setTradeQualsText(e.target.value)}
                      placeholder="Lecture plan, Travail en hauteur"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                </div>
              )}

              {tradeStep === 2 && (
                <div className="space-y-3">
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Critères de validation</label>
                    <input
                      type="text"
                      value={tradeCriteria}
                      onChange={(e) => setTradeCriteria(e.target.value)}
                      placeholder="Ex. Essai chantier supervisé + respect sécurité"
                      className={ICDD_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={ICDD_LABEL_CLASS}>Niveau par défaut</label>
                    <select
                      value={tradeDefaultLevel}
                      onChange={(e) => setTradeDefaultLevel(e.target.value as SkillLevel)}
                      className={ICDD_SELECT_CLASS}
                    >
                      <option value="debutant">Débutant</option>
                      <option value="intermediaire">Intermédiaire</option>
                      <option value="confirme">Confirmé</option>
                      <option value="expert">Expert</option>
                    </select>
                  </div>
                </div>
              )}
            </StepFormWizard>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
