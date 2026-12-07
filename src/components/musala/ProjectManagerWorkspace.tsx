import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Users,
  Layers,
  Compass,
  FileCheck2,
  Plus,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trash2,
  AlertTriangle,
  BarChart3,
  Archive,
  Edit3,
  Eye,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  MusalaAssignment,
  MusalaOrder,
  MusalaProject,
  MusalaTeam,
  MusalaWorker,
  TeamType,
} from '../../types/musala';
import {
  useMusalaAssignments,
  useMusalaOrders,
  useMusalaProjects,
  useMusalaReports,
  useMusalaReviews,
  useMusalaTasks,
  useMusalaTeams,
  useMusalaWorkers,
} from '../../utils/useMusala';
import {
  generateMissionCode,
  generateProjectCode,
  generateTeamCode,
  generateWorkerCode,
  MISSION_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  REPORT_STATUS_LABELS,
} from '../../utils/musalaHelpers';
import { ConfirmModal } from '../shared/ConfirmModal';
import {
  EditMissionModal,
  EditProjectModal,
  EditTeamModal,
  EditWorkerModal,
  ProjectDetailModal,
  WorkerDetailModal,
} from './PMModals';

interface ProjectManagerWorkspaceProps {
  onNotify: (msg: string) => void;
}

export const ProjectManagerWorkspace: React.FC<ProjectManagerWorkspaceProps> = ({ onNotify }) => {
  const { user, userProfile, isAdmin } = useAuth();
  const { orders, markOrderConverted } = useMusalaOrders(true);
  const { projects, saveProject, deleteProject } = useMusalaProjects(true);
  const { workers, saveWorker, deleteWorker } = useMusalaWorkers(true);
  const { teams, saveTeam, deleteTeam } = useMusalaTeams(true);
  const { assignments, saveAssignment, updateAssignmentStatus } = useMusalaAssignments(true);
  const { tasks } = useMusalaTasks(true);
  const { reports, validateReport } = useMusalaReports(true);
  const { reviews } = useMusalaReviews(true);

  const [tab, setTab] = useState<'dashboard' | 'projects' | 'missions' | 'teams' | 'workers' | 'reports'>('dashboard');
  const [validationNote, setValidationNote] = useState<Record<string, string>>({});
  const [conversionReason, setConversionReason] = useState('Validation manuelle propriétaire / Project Manager');
  const [editingProject, setEditingProject] = useState<MusalaProject | null>(null);
  const [detailProject, setDetailProject] = useState<MusalaProject | null>(null);
  const [editingWorker, setEditingWorker] = useState<MusalaWorker | null>(null);
  const [detailWorker, setDetailWorker] = useState<MusalaWorker | null>(null);
  const [editingTeam, setEditingTeam] = useState<MusalaTeam | null>(null);
  const [editingMission, setEditingMission] = useState<MusalaAssignment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    itemName: string;
    message: string;
    consequences?: string[];
    requireText?: string;
    severity?: 'danger' | 'warning' | 'info';
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);

  // New project form
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLoc, setNewProjLoc] = useState('Kinshasa');
  const [newProjDue, setNewProjDue] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]);

  // New worker form
  const [wName, setWName] = useState('');
  const [wTitle, setWTitle] = useState('Maître Peintre');
  const [wSpec, setWSpec] = useState('Finition intérieure');
  const [wPhone, setWPhone] = useState('');
  const [wEmail, setWEmail] = useState('');
  const [wSkills, setWSkills] = useState('Peinture, Staff');
  const [wTeamId, setWTeamId] = useState('');

  // New team form (Model BOTH)
  const [tName, setTName] = useState('');
  const [tType, setTType] = useState<TeamType>('permanent');
  const [tDept, setTDept] = useState('Décoration');
  const [tLeadName, setTLeadName] = useState('');
  const [tProjectId, setTProjectId] = useState('');

  // New mission assignment form (by professional ID)
  const [mTitle, setMTitle] = useState('');
  const [mProjectId, setMProjectId] = useState('');
  const [mWorkerRef, setMWorkerRef] = useState('');
  const [mTempTeamId, setMTempTeamId] = useState('');
  const [mDue, setMDue] = useState(new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0]);
  const [mInstructions, setMInstructions] = useState('');

  const kpis = useMemo(() => {
    const activeWorkerIds = new Set(
      assignments
        .filter((a) => !['validated', 'closed'].includes(a.status))
        .map((a) => a.workerId)
    );
    const activeWorkersTotal = workers.filter((w) => w.status === 'active').length;
    return {
      activeProjects: projects.filter((p) => !['completed', 'archived'].includes(p.status)).length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      pendingProjects: projects.filter((p) => p.status === 'planning' || p.status === 'prep').length,
      delayedProjects: projects.filter((p) => p.status === 'delayed').length,
      missionsInProgress: assignments.filter((a) => a.status === 'in_progress' || a.status === 'assigned').length,
      missionsToValidate: assignments.filter((a) => a.status === 'verified' || a.status === 'submitted_for_verification').length,
      workersAssigned: activeWorkerIds.size,
      workersAvailable: Math.max(0, activeWorkersTotal - activeWorkerIds.size),
      reportsPending: reports.filter((r) => r.status === 'pending' || r.status === 'verified').length,
      issuesReported:
        reports.filter((r) => Boolean(r.issuesReported && r.issuesReported.trim())).length +
        tasks.filter((t) => t.status === 'blocked').length,
    };
  }, [projects, assignments, workers, reports, tasks]);

  const convertibleOrders = orders.filter(
    (o) => !o.convertedProjectId && o.status !== 'cancelled' && o.status !== 'project_created'
  );

  const handleConvertOrder = async (ord: MusalaOrder) => {
    if (!user) return;
    try {
      const pCode = generateProjectCode(projects.length);
      const projId = `proj_${Date.now()}`;
      const newProj: MusalaProject = {
        id: projId,
        projectCode: pCode,
        name: `${ord.serviceType} — ${ord.clientName}`,
        description: ord.description || `Projet issu de la commande ${ord.orderCode}`,
        clientId: ord.id,
        clientName: ord.clientName,
        location: ord.siteLocation,
        serviceType: ord.serviceType,
        status: 'planning',
        priority: 'normal',
        startDate: new Date().toISOString().split('T')[0],
        targetEndDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        managerId: user.uid,
        managerName: userProfile?.displayName || user.displayName || 'Project Manager',
        teamIds: [],
        assignedUids: [user.uid],
        stages: [
          { id: 'st_1', order: 1, name: 'Préparation & Plans', description: 'Validation technique', status: 'in_progress', publishedToClient: false, dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0] },
          { id: 'st_2', order: 2, name: 'Exécution terrain', description: 'Travaux principaux', status: 'pending', publishedToClient: false, dueDate: new Date(Date.now() + 20 * 86400000).toISOString().split('T')[0] },
          { id: 'st_3', order: 3, name: 'Finitions & Réception', description: 'Contrôle qualité interne', status: 'pending', publishedToClient: false, dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0] },
        ],
        activeStageId: 'st_1',
        progressPercentage: 10,
        sourceOrderId: ord.id,
        sourceOrderCode: ord.orderCode,
      };
      await saveProject(newProj);
      await markOrderConverted(ord.id, ord.orderCode, {
        convertedProjectId: projId,
        convertedProjectCode: pCode,
        convertedByUid: user.uid,
        convertedByName: userProfile?.displayName || user.displayName || 'Project Manager',
        conversionReason,
      });
      onNotify(`Commande ${ord.orderCode} convertie en projet ${pCode}.`);
      setTab('projects');
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la conversion de la commande.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newProjName.trim()) return;
    try {
      const pCode = generateProjectCode(projects.length);
      await saveProject({
        id: `proj_${Date.now()}`,
        projectCode: pCode,
        name: newProjName.trim(),
        description: 'Chantier suivi par Musala',
        clientId: 'internal',
        clientName: newProjClient.trim() || 'Client ICDD',
        location: newProjLoc.trim() || 'Kinshasa',
        serviceType: 'Aménagement intérieur',
        status: 'in_progress',
        priority: 'normal',
        startDate: new Date().toISOString().split('T')[0],
        targetEndDate: newProjDue,
        managerId: user.uid,
        managerName: userProfile?.displayName || user.displayName || 'Project Manager',
        teamIds: [],
        assignedUids: [user.uid],
        stages: [
          { id: 'st_1', order: 1, name: 'Préparation & Étude', description: 'Plans et matériaux', status: 'completed_internal', publishedToClient: false, dueDate: new Date().toISOString().split('T')[0] },
          { id: 'st_2', order: 2, name: 'Exécution', description: 'Travaux principaux', status: 'in_progress', publishedToClient: false, dueDate: newProjDue },
          { id: 'st_3', order: 3, name: 'Finitions & Contrôle', description: 'Réception technique', status: 'pending', publishedToClient: false, dueDate: newProjDue },
        ],
        activeStageId: 'st_2',
        progressPercentage: 30,
      });
      setNewProjName('');
      setNewProjClient('');
      onNotify(`Projet ${pCode} créé.`);
    } catch (err) {
      console.error(err);
      onNotify('Erreur lors de la création du projet.');
    }
  };

  const handleMarkStageInternalComplete = async (proj: MusalaProject, stageId: string) => {
    const stages = proj.stages.map((s) =>
      s.id === stageId
        ? { ...s, status: s.status === 'completed_internal' ? ('in_progress' as const) : ('completed_internal' as const) }
        : s
    );
    const done = stages.filter((s) => s.status === 'completed_internal' || s.status === 'completed').length;
    const progressPercentage = stages.length ? Math.round((done / stages.length) * 100) : proj.progressPercentage;
    await saveProject({ ...proj, stages, progressPercentage });
    onNotify('Étape mise à jour en interne (non publiée automatiquement au client).');
  };

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) return;
    const team = teams.find((t) => t.id === wTeamId);
    const proId = generateWorkerCode(workers.length);
    const worker: MusalaWorker = {
      id: `w_${Date.now()}`,
      professionalId: proId,
      fullName: wName.trim(),
      photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
      functionTitle: wTitle.trim(),
      specialty: wSpec.trim(),
      skills: wSkills.split(',').map((s) => s.trim()).filter(Boolean),
      verifiedSkills: [],
      skillLevel: 'intermediaire',
      phone: wPhone.trim() || '+243',
      email: wEmail.trim() || '',
      status: 'active',
      hireDate: new Date().toISOString().split('T')[0],
      ...(team
        ? {
            teamId: team.id,
            primaryTeamName: team.name,
            primaryTeamLeadName: team.leadName,
          }
        : {}),
      teamHistory: team
        ? [{ teamId: team.id, teamCode: team.teamCode, teamName: team.name, type: 'permanent', startDate: new Date().toISOString().split('T')[0] }]
        : [],
    };
    await saveWorker(worker);
    setWName('');
    setWPhone('');
    setWEmail('');
    onNotify(`Travailleur ${proId} enregistré.`);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    const code = generateTeamCode(teams.length);
    const team: MusalaTeam = {
      id: `team_${Date.now()}`,
      teamCode: code,
      name: tName.trim(),
      type: tType,
      status: 'active',
      leadId: user?.uid || '',
      leadUid: user?.uid || '',
      leadName: tLeadName.trim() || userProfile?.displayName || 'Chef d’équipe',
      memberIds: [],
      department: tDept.trim(),
      description: tType === 'permanent' ? 'Équipe habituelle permanente ICDD' : 'Équipe temporaire de chantier',
      ...(tType === 'temporary' && tProjectId ? { projectId: tProjectId } : {}),
    };
    await saveTeam(team);
    setTName('');
    setTLeadName('');
    onNotify(`Équipe ${code} (${tType === 'permanent' ? 'habituelle' : 'temporaire'}) créée.`);
  };

  const handleAssignMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !mTitle.trim() || !mProjectId || !mWorkerRef.trim()) return;
    const q = mWorkerRef.trim().toLowerCase();
    const worker = workers.find(
      (w) =>
        w.id === mWorkerRef ||
        w.professionalId?.toLowerCase() === q ||
        w.fullName.toLowerCase().includes(q)
    );
    if (!worker) {
      onNotify(`Aucun travailleur trouvé pour "${mWorkerRef}". Vérifiez son identifiant (ex: ICDD-W-0001).`);
      return;
    }
    if (worker.status !== 'active') {
      onNotify(`Impossible d'affecter ${worker.fullName} : statut actuel "${worker.status}".`);
      return;
    }
    const proj = projects.find((p) => p.id === mProjectId);
    const tempTeam = teams.find((t) => t.id === mTempTeamId);
    const missionCode = generateMissionCode();
    const assignment: MusalaAssignment = {
      id: `asg_${Date.now()}`,
      missionCode,
      title: mTitle.trim(),
      description: mInstructions.trim() || mTitle.trim(),
      instructions: mInstructions.trim(),
      projectId: mProjectId,
      projectCode: proj?.projectCode,
      projectName: proj?.name,
      orderId: proj?.sourceOrderId,
      orderCode: proj?.sourceOrderCode,
      workerId: worker.id,
      workerProfessionalId: worker.professionalId || worker.id,
      workerName: worker.fullName,
      workerPhotoUrl: worker.photoUrl,
      userId: worker.userId || '',
      role: 'worker',
      temporaryTeamId: tempTeam?.id,
      temporaryTeamName: tempTeam?.name,
      teamLeadUid: tempTeam?.leadUid || user.uid,
      teamLeadName: tempTeam?.leadName || userProfile?.displayName || 'Chef d’équipe',
      startDate: new Date().toISOString().split('T')[0],
      dueDate: mDue,
      status: 'assigned',
      eligibleForClientReview: false,
      assignedBy: user.uid,
      assignedByName: userProfile?.displayName || user.displayName || 'Project Manager',
    };
    await saveAssignment(assignment);

    // Keep project.assignedUids synchronized for Firestore RBAC read rules
    if (proj && worker.userId && !(proj.assignedUids || []).includes(worker.userId)) {
      await saveProject({
        ...proj,
        assignedUids: [...(proj.assignedUids || []), worker.userId],
      });
    }

    // Append temporary team entry to worker history without altering primary permanent team (Model BOTH)
    if (tempTeam) {
      const nextHist = [
        ...(worker.teamHistory || []),
        {
          teamId: tempTeam.id,
          teamCode: tempTeam.teamCode,
          teamName: tempTeam.name,
          type: 'temporary' as const,
          projectId: proj?.id,
          missionCode,
          startDate: new Date().toISOString().split('T')[0],
        },
      ];
      await saveWorker({ ...worker, teamHistory: nextHist });
    }

    setMTitle('');
    setMInstructions('');
    onNotify(`Mission ${missionCode} affectée à ${worker.professionalId} (${worker.fullName}).`);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
        {[
          { id: 'dashboard', label: 'Tableau de bord PM', icon: BarChart3 },
          { id: 'projects', label: `Projets (${projects.length})`, icon: Briefcase },
          { id: 'missions', label: `Missions & Affectations (${assignments.length})`, icon: Compass },
          { id: 'teams', label: `Équipes BOTH (${teams.length})`, icon: Layers },
          { id: 'workers', label: `Travailleurs (${workers.length})`, icon: Users },
          { id: 'reports', label: `Validation Rapports (${kpis.reportsPending})`, icon: FileCheck2 },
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

      {/* PM DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Projets actifs', value: kpis.activeProjects },
              { label: 'Projets terminés', value: kpis.completedProjects },
              { label: 'Projets en attente', value: kpis.pendingProjects },
              { label: 'Projets en retard', value: kpis.delayedProjects, warn: kpis.delayedProjects > 0 },
              { label: 'Missions en cours', value: kpis.missionsInProgress },
              { label: 'Missions à valider', value: kpis.missionsToValidate },
              { label: 'Travailleurs dispo.', value: kpis.workersAvailable },
              { label: 'Travailleurs affectés', value: kpis.workersAssigned },
              { label: 'Rapports en attente', value: kpis.reportsPending },
              { label: 'Problèmes signalés', value: kpis.issuesReported, warn: kpis.issuesReported > 0 },
            ].map((k) => (
              <div
                key={k.label}
                className={`p-4 rounded-2xl border ${
                  k.warn
                    ? 'bg-rose-950/50 border-rose-500/40'
                    : 'bg-slate-950/80 border-white/15'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k.label}</div>
                <div className="text-2xl font-black text-white mt-1 flex items-center gap-1.5">
                  {k.value}
                  {k.warn && <AlertTriangle className="w-4 h-4 text-rose-400" />}
                </div>
              </div>
            ))}
          </div>

          {/* Manual Order -> Project Conversion */}
          <div className="p-5 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="font-black text-white flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-sky-300" />
                <span>Conversion manuelle Commande → Projet ({convertibleOrders.length})</span>
              </h3>
              <input
                type="text"
                value={conversionReason}
                onChange={(e) => setConversionReason(e.target.value)}
                placeholder="Motif de la décision de conversion"
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white text-[11px] sm:w-80"
              />
            </div>
            {convertibleOrders.length === 0 ? (
              <p className="text-slate-400">Aucune commande en attente de conversion.</p>
            ) : (
              <div className="space-y-2">
                {convertibleOrders.map((ord) => (
                  <div key={ord.id} className="p-3 rounded-xl bg-slate-900/70 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-sky-300 font-bold mr-2">{ord.orderCode}</span>
                      <span className="font-bold text-white">{ord.clientName}</span>
                      <span className="text-slate-400 ml-2">• {ORDER_STATUS_LABELS[ord.status]}</span>
                    </div>
                    <button
                      onClick={() => handleConvertOrder(ord)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      Convertir en projet
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PROJECTS & STAGES (completed_internal vs published_to_client) */}
      {tab === 'projects' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleCreateProject} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input required placeholder="Nom du chantier *" value={newProjName} onChange={(e) => setNewProjName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Client" value={newProjClient} onChange={(e) => setNewProjClient(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Lieu" value={newProjLoc} onChange={(e) => setNewProjLoc(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input type="date" value={newProjDue} onChange={(e) => setNewProjDue(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-4 h-4" /> Créer projet
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <div key={p.id} className="p-5 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-sky-300 font-bold">
                      {p.projectCode || p.id} {p.sourceOrderCode ? `• Cmd ${p.sourceOrderCode}` : ''}
                    </div>
                    <h3 className="text-base font-black text-white">{p.name}</h3>
                    <p className="text-slate-400">{p.clientName} • {p.location}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold">{p.progressPercentage}%</span>
                    <button
                      type="button"
                      onClick={() => setDetailProject(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                      title="Voir détail projet"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProject(p)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
                      title="Modifier le projet"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        saveProject({
                          ...p,
                          status: p.status === 'archived' ? 'in_progress' : 'archived',
                        }).then(() =>
                          onNotify(p.status === 'archived' ? 'Projet restauré.' : 'Projet archivé (historique préservé).')
                        )
                      }
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 cursor-pointer"
                      title={p.status === 'archived' ? 'Restaurer' : 'Archiver (recommandé)'}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          const linkedMissions = assignments.filter((a) => a.projectId === p.id).length;
                          const linkedTasks = tasks.filter((t) => t.projectId === p.id).length;
                          const linkedReports = reports.filter((r) => r.projectId === p.id).length;
                          if (linkedMissions > 0 || linkedTasks > 0 || linkedReports > 0) {
                            onNotify(
                              `Suppression bloquée : ${linkedMissions} mission(s), ${linkedTasks} tâche(s) et ${linkedReports} rapport(s) liés. Utilisez « Archiver » pour préserver l'intégrité.`
                            );
                            return;
                          }
                          setConfirmDelete({
                            title: 'Supprimer définitivement le projet',
                            itemName: `${p.projectCode || p.id} — ${p.name}`,
                            message: 'Aucune donnée liée détectée. Cette suppression efface définitivement le projet dans Firestore.',
                            action: async () => {
                              await deleteProject(p.id);
                              onNotify('Projet supprimé.');
                            },
                          });
                        }}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        title="Supprimer (bloqué si dépendances)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Étapes (cliquer pour basculer completed_internal) :</div>
                  {p.stages.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => handleMarkStageInternalComplete(p, st.id)}
                      className="w-full p-2 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-white/10 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="font-semibold text-white">{st.order}. {st.name}</span>
                      <div className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span className={st.status === 'completed_internal' || st.status === 'completed' ? 'text-emerald-300' : 'text-amber-300'}>
                          {st.status}
                        </span>
                        <span className="text-slate-500">|</span>
                        <span className={st.publishedToClient ? 'text-sky-300' : 'text-slate-400'}>
                          {st.publishedToClient ? 'published_to_client' : 'interne'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MISSIONS & ASSIGNMENTS (by professional ID) */}
      {tab === 'missions' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleAssignMission} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 space-y-3">
            <div className="font-black text-white">Créer une mission & affecter un travailleur (par identifiant ex: ICDD-W-0001)</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <input required placeholder="Intitulé de la mission *" value={mTitle} onChange={(e) => setMTitle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <select required value={mProjectId} onChange={(e) => setMProjectId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Projet * --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} • {p.name}</option>)}
              </select>
              <input required list="workers-datalist" placeholder="ID pro ou nom (ICDD-W-...) *" value={mWorkerRef} onChange={(e) => setMWorkerRef(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <datalist id="workers-datalist">
                {workers.map((w) => <option key={w.id} value={w.professionalId || w.id}>{w.fullName} ({w.status})</option>)}
              </datalist>
              <select value={mTempTeamId} onChange={(e) => setMTempTeamId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Équipe temp. (optionnel) --</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.teamCode} • {t.name} ({t.type})</option>)}
              </select>
              <input type="date" value={mDue} onChange={(e) => setMDue(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            </div>
            <div className="flex gap-2">
              <input placeholder="Instructions techniques..." value={mInstructions} onChange={(e) => setMInstructions(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">Affecter mission</button>
            </div>
          </form>

          <div className="space-y-2">
            {assignments.map((a) => (
              <div key={a.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sky-300 font-black">{a.missionCode}</span>
                    <span className="font-bold text-white">{a.title}</span>
                    <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold">{MISSION_STATUS_LABELS[a.status]}</span>
                  </div>
                  <div className="text-slate-400 text-[11px] mt-0.5">
                    {a.projectName} • Travailleur : <strong className="text-white">{a.workerName}</strong> ({a.workerProfessionalId})
                    {a.temporaryTeamName ? ` • Équipe temp. : ${a.temporaryTeamName}` : ''} • Échéance : {a.dueDate}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingMission(a)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
                    title="Modifier la mission"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {a.status !== 'validated' && a.status !== 'closed' && (
                    <button
                      onClick={() => updateAssignmentStatus(a.id, 'validated').then(() => onNotify(`Mission ${a.missionCode} validée (éligible à l’évaluation client AFTER_MISSION).`))}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      Valider mission
                    </button>
                  )}
                  {a.status === 'validated' && (
                    <button
                      onClick={() => updateAssignmentStatus(a.id, 'closed').then(() => onNotify(`Mission ${a.missionCode} clôturée.`))}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
                    >
                      Clôturer
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TEAMS (MODEL BOTH) */}
      {tab === 'teams' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleCreateTeam} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input required placeholder="Nom de l'équipe *" value={tName} onChange={(e) => setTName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select value={tType} onChange={(e) => setTType(e.target.value as TeamType)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="permanent">Équipe habituelle (permanente)</option>
              <option value="temporary">Équipe temporaire (chantier)</option>
            </select>
            <input placeholder="Spécialité / département" value={tDept} onChange={(e) => setTDept(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Nom du Team Lead" value={tLeadName} onChange={(e) => setTLeadName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">Créer équipe</button>
            {tType === 'temporary' && (
              <select value={tProjectId} onChange={(e) => setTProjectId(e.target.value)} className="sm:col-span-5 px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
                <option value="">-- Associer à un projet (optionnel) --</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectCode || p.id} • {p.name}</option>)}
              </select>
            )}
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => (
              <div key={t.id} className={`p-4 rounded-2xl bg-slate-950/85 border space-y-2 ${t.status === 'archived' ? 'border-white/5 opacity-70' : 'border-white/15'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sky-300 font-black">{t.teamCode || t.id}</span>
                  <div className="flex items-center gap-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${t.type === 'temporary' ? 'bg-amber-500/20 text-amber-200' : 'bg-emerald-500/20 text-emerald-200'}`}>
                      {t.type === 'temporary' ? 'Temporaire' : 'Habituelle'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingTeam(t)}
                      className="p-1 rounded bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
                      title="Modifier / Gérer les membres"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        saveTeam({ ...t, status: t.status === 'archived' ? 'active' : 'archived' }).then(() =>
                          onNotify(t.status === 'archived' ? 'Équipe réactivée.' : 'Équipe archivée.')
                        )
                      }
                      className="p-1 rounded bg-white/5 hover:bg-amber-500/20 text-slate-300 cursor-pointer"
                      title={t.status === 'archived' ? 'Réactiver' : 'Archiver'}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          const linkedCount =
                            (t.memberIds?.length || 0) +
                            assignments.filter((a) => a.temporaryTeamId === t.id).length;
                          if (linkedCount > 0) {
                            onNotify('Suppression bloquée : équipe avec membres ou missions liées. Utilisez « Archiver ».');
                            return;
                          }
                          setConfirmDelete({
                            title: 'Supprimer définitivement l’équipe',
                            itemName: `${t.teamCode || t.id} — ${t.name}`,
                            message: 'Cette équipe est vide. Confirmer la suppression définitive ?',
                            action: async () => {
                              await deleteTeam(t.id);
                              onNotify('Équipe supprimée.');
                            },
                          });
                        }}
                        className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        title="Supprimer (si vide)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="text-sm font-black text-white">{t.name}</h3>
                <div className="text-slate-400">Spécialité : <span className="text-white">{t.department}</span></div>
                <div className="text-slate-400">Team Lead : <span className="text-white">{t.leadName}</span></div>
                <div className="text-slate-400 text-[11px]">
                  Membres : <strong className="text-sky-300">{t.memberIds?.length || 0}</strong>
                  {t.status === 'archived' && <span className="ml-2 text-amber-300 font-bold">· Archivée</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* WORKERS */}
      {tab === 'workers' && (
        <div className="space-y-5 text-xs">
          <form onSubmit={handleCreateWorker} className="p-4 rounded-2xl bg-slate-950/80 border border-white/15 grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input required placeholder="Nom complet *" value={wName} onChange={(e) => setWName(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Fonction principale" value={wTitle} onChange={(e) => setWTitle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Spécialité" value={wSpec} onChange={(e) => setWSpec(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Téléphone pro" value={wPhone} onChange={(e) => setWPhone(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input type="email" placeholder="Email pro" value={wEmail} onChange={(e) => setWEmail(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <input placeholder="Compétences (virgules)" value={wSkills} onChange={(e) => setWSkills(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white" />
            <select value={wTeamId} onChange={(e) => setWTeamId(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-white">
              <option value="">-- Équipe habituelle --</option>
              {teams.filter((t) => t.type !== 'temporary').map((t) => <option key={t.id} value={t.id}>{t.teamCode} • {t.name}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white font-extrabold cursor-pointer">Enregistrer</button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workers.map((w) => (
              <div key={w.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sky-300 font-black">{w.professionalId || w.id}</span>
                  <div className="flex items-center gap-1">
                    <span className={`font-bold uppercase text-[10px] mr-1 ${w.status === 'active' ? 'text-emerald-300' : 'text-amber-300'}`}>{w.status}</span>
                    <button
                      type="button"
                      onClick={() => setDetailWorker(w)}
                      className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-200 cursor-pointer"
                      title="Profil, missions & avis"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingWorker(w)}
                      className="p-1 rounded bg-white/5 hover:bg-sky-500/25 text-slate-200 hover:text-sky-300 cursor-pointer"
                      title="Modifier"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        saveWorker({ ...w, status: w.status === 'inactive' ? 'active' : 'inactive' }).then(() =>
                          onNotify(w.status === 'inactive' ? 'Travailleur réactivé.' : 'Travailleur désactivé / archivé (historique préservé).')
                        )
                      }
                      className="p-1 rounded bg-white/5 hover:bg-amber-500/20 text-slate-300 cursor-pointer"
                      title={w.status === 'inactive' ? 'Réactiver' : 'Désactiver / Archiver'}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          const linkedMissions = assignments.filter((a) => a.workerId === w.id).length;
                          const linkedReviews = reviews.filter((r) => r.workerId === w.id).length;
                          if (linkedMissions > 0 || linkedReviews > 0) {
                            onNotify(
                              `Suppression bloquée : ${linkedMissions} mission(s) et ${linkedReviews} évaluation(s) liées. Utilisez « Désactiver / Archiver » pour préserver l'historique.`
                            );
                            return;
                          }
                          setConfirmDelete({
                            title: 'Supprimer définitivement le travailleur',
                            itemName: `${w.professionalId || w.id} — ${w.fullName}`,
                            message: 'Aucune mission ni évaluation liée. Cette suppression efface définitivement la fiche dans Firestore.',
                            action: async () => {
                              await deleteWorker(w.id);
                              onNotify('Travailleur supprimé.');
                            },
                          });
                        }}
                        className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                        title="Supprimer (bloqué si dépendances)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="font-black text-white text-sm">{w.fullName}</div>
                <div className="text-slate-300">{w.functionTitle} • {w.specialty}</div>
                <div className="text-slate-400">Équipe habituelle : <span className="text-white">{w.primaryTeamName || 'Non rattaché'}</span></div>
                <div className="text-slate-400">Tél : <span className="text-white">{w.phone}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PM FINAL TECHNICAL REPORT VALIDATION */}
      {tab === 'reports' && (
        <div className="space-y-3 text-xs">
          <p className="text-slate-400">
            Étape 2 du workflow : validation technique finale par le Project Manager (distincte de la vérification Team Lead).
          </p>
          {reports.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/70 border border-white/10 text-center text-slate-400">
              Aucun rapport d’activité soumis.
            </div>
          ) : (
            reports.map((rep) => {
              const isOwn = rep.workerUid === user?.uid && !isAdmin;
              return (
                <div key={rep.id} className="p-4 rounded-2xl bg-slate-950/85 border border-white/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{rep.workerName}</span>
                      <span className="text-slate-400 ml-2">• {rep.projectName || rep.projectId} • {rep.progressPercentage}%</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold text-[10px] uppercase">
                      {REPORT_STATUS_LABELS[rep.status]}
                    </span>
                  </div>
                  <p className="text-slate-200">{rep.text}</p>
                  {rep.issuesReported && (
                    <div className="p-2 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200">
                      Difficultés : {rep.issuesReported}
                    </div>
                  )}
                  {rep.verifierName && (
                    <div className="text-[11px] text-emerald-300">
                      Vérifié par Team Lead : <strong>{rep.verifierName}</strong> {rep.verificationNotes ? `— "${rep.verificationNotes}"` : ''}
                    </div>
                  )}
                  {rep.status !== 'approved' && !isOwn && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                      <input
                        placeholder="Note de validation technique..."
                        value={validationNote[rep.id] || ''}
                        onChange={(e) => setValidationNote({ ...validationNote, [rep.id]: e.target.value })}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-900 border border-white/15 text-white"
                      />
                      <button
                        onClick={() => validateReport(rep, 'approved', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport validé techniquement.'))}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Valider (PM)
                      </button>
                      <button
                        onClick={() => validateReport(rep, 'returned_for_correction', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport retourné pour correction.'))}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Corriger
                      </button>
                      <button
                        onClick={() => validateReport(rep, 'rejected', userProfile?.displayName || 'PM', validationNote[rep.id]).then(() => onNotify('Rapport refusé.'))}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Refuser
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {editingProject && (
        <EditProjectModal
          project={editingProject}
          onSave={async (updated) => {
            await saveProject(updated);
            onNotify(`Projet ${updated.projectCode || updated.name} mis à jour.`);
          }}
          onClose={() => setEditingProject(null)}
        />
      )}

      {detailProject && (
        <ProjectDetailModal
          project={projects.find((p) => p.id === detailProject.id) || detailProject}
          assignments={assignments}
          tasks={tasks}
          reports={reports}
          onToggleStage={handleMarkStageInternalComplete}
          onClose={() => setDetailProject(null)}
        />
      )}

      {editingWorker && (
        <EditWorkerModal
          worker={editingWorker}
          permanentTeams={teams.filter((t) => t.type !== 'temporary' && t.status !== 'archived')}
          onSave={async (updated) => {
            await saveWorker(updated);
            onNotify(`Fiche ${updated.professionalId || updated.fullName} mise à jour.`);
          }}
          onClose={() => setEditingWorker(null)}
        />
      )}

      {detailWorker && (
        <WorkerDetailModal
          worker={detailWorker}
          assignments={assignments}
          reviews={reviews}
          onClose={() => setDetailWorker(null)}
        />
      )}

      {editingTeam && (
        <EditTeamModal
          team={editingTeam}
          workers={workers}
          assignments={assignments}
          projects={projects}
          onSave={async (updated) => {
            await saveTeam(updated);
            onNotify(`Équipe ${updated.teamCode || updated.name} mise à jour.`);
          }}
          onClose={() => setEditingTeam(null)}
        />
      )}

      {editingMission && (
        <EditMissionModal
          mission={editingMission}
          onSave={async (updated) => {
            await saveAssignment(updated);
            onNotify(`Mission ${updated.missionCode} mise à jour.`);
          }}
          onClose={() => setEditingMission(null)}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(confirmDelete)}
        title={confirmDelete?.title || ''}
        itemName={confirmDelete?.itemName}
        message={confirmDelete?.message || ''}
        consequences={confirmDelete?.consequences}
        requireConfirmText={confirmDelete?.requireText}
        severity={confirmDelete?.severity || 'danger'}
        confirmLabel={confirmDelete?.confirmLabel || 'Supprimer définitivement'}
        onConfirm={async () => {
          if (confirmDelete) await confirmDelete.action();
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
