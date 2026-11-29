import React, { useState } from 'react';
import { 
  Briefcase, 
  Users, 
  CheckSquare, 
  ShieldCheck, 
  Plus, 
  Layers, 
  Clock, 
  AlertCircle, 
  CheckCircle2, 
  UserCheck, 
  Building2,
  FileText,
  Eye,
  ArrowLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMusalaProjects, useMusalaWorkers, useMusalaTasks } from '../utils/useMusala';
import { MusalaProject, MusalaWorker, MusalaTask } from '../types/musala';
import { NavTab } from '../types';

interface MusalaDashboardProps {
  onNavigate: (tab: NavTab) => void;
}

export const MusalaDashboard: React.FC<MusalaDashboardProps> = ({ onNavigate }) => {
  const { user, userProfile } = useAuth();
  const { projects, saveProject, deleteProject, loading: projectsLoading } = useMusalaProjects();
  const { workers, saveWorker, deleteWorker, loading: workersLoading } = useMusalaWorkers();
  const { tasks, saveTask, updateTaskStatus, loading: tasksLoading } = useMusalaTasks();

  const [activeSubTab, setActiveSubTab] = useState<'projects' | 'workers' | 'tasks' | 'client_portal'>('projects');

  // Modal / Form states
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectLocation, setNewProjectLocation] = useState('');
  const [newProjectClientName, setNewProjectClientName] = useState('');

  const [isWorkerModalOpen, setIsWorkerModalOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState('');
  const [newWorkerTitle, setNewWorkerTitle] = useState('Maître Peintre');
  const [newWorkerPhone, setNewWorkerPhone] = useState('');
  const [newWorkerEmail, setNewWorkerEmail] = useState('');

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskProjectId, setNewTaskProjectId] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');

  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4000);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      const p: MusalaProject = {
        id: 'proj_' + Date.now(),
        name: newProjectName.trim(),
        description: 'Chantier suivi par ICDD Musala',
        clientId: user?.uid || 'guest_client',
        clientName: newProjectClientName.trim() || 'Client ICDD',
        location: newProjectLocation.trim() || 'Kinshasa',
        serviceType: 'Aménagement intérieur',
        status: 'in_progress',
        priority: 'normal',
        startDate: new Date().toISOString().split('T')[0],
        targetEndDate: new Date(Date.now() + 30*86400000).toISOString().split('T')[0],
        managerId: user?.uid || 'admin',
        managerName: user?.displayName || 'Admin ICDD',
        teamIds: [],
        stages: [
          { id: 'st_1', order: 1, name: 'Préparation & Étude', description: 'Validation des plans', status: 'completed', dueDate: '2026-12-01' },
          { id: 'st_2', order: 2, name: 'Exécution & Pose', description: 'Travaux principaux', status: 'in_progress', dueDate: '2026-12-20' },
          { id: 'st_3', order: 3, name: 'Finitions & Réception', description: 'Contrôle qualité', status: 'pending', dueDate: '2026-12-30' },
        ],
        activeStageId: 'st_2',
        progressPercentage: 45,
      };
      await saveProject(p);
      setNewProjectName('');
      setNewProjectLocation('');
      setNewProjectClientName('');
      setIsProjectModalOpen(false);
      showNotification('Projet Musala créé avec succès !');
    } catch (err) {
      console.error(err);
      showNotification('Erreur lors de la création du projet.');
    }
  };

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkerName.trim()) return;
    try {
      const w: MusalaWorker = {
        id: 'w_' + Date.now(),
        fullName: newWorkerName.trim(),
        photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
        functionTitle: newWorkerTitle,
        specialty: 'Finition haut standing',
        skills: ['Peinture', 'Staff', 'Décoration'],
        phone: newWorkerPhone.trim() || '+243 800 000 000',
        email: newWorkerEmail.trim() || 'worker@icdd.company',
        status: 'active',
        hireDate: new Date().toISOString().split('T')[0],
      };
      await saveWorker(w);
      setNewWorkerName('');
      setNewWorkerPhone('');
      setNewWorkerEmail('');
      setIsWorkerModalOpen(false);
      showNotification('Travailleur enregistré avec succès !');
    } catch (err) {
      console.error(err);
      showNotification('Erreur lors de l\'enregistrement du travailleur.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !newTaskProjectId) return;
    try {
      const t: MusalaTask = {
        id: 'task_' + Date.now(),
        title: newTaskTitle.trim(),
        description: 'Tâche opérationnelle de chantier',
        projectId: newTaskProjectId,
        stageId: 'st_2',
        assigneeId: newTaskAssignee || 'unassigned',
        assigneeName: workers.find(w => w.id === newTaskAssignee)?.fullName || 'Équipe assignée',
        priority: 'normal',
        dueDate: new Date(Date.now() + 7*86400000).toISOString().split('T')[0],
        status: 'pending',
      };
      await saveTask(t);
      setNewTaskTitle('');
      setIsTaskModalOpen(false);
      showNotification('Tâche créée et assignée avec succès !');
    } catch (err) {
      console.error(err);
      showNotification('Erreur lors de la création de la tâche.');
    }
  };

  return (
    <div className="w-full h-full pt-24 sm:pt-28 pb-12 px-4 sm:px-6 md:px-10 overflow-y-auto text-white">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl bg-slate-950/80 backdrop-blur-2xl border border-white/20 shadow-2xl">
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('accueil')}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Retour à l'accueil"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00D7FF] shadow-[0_0_10px_#00D7FF] animate-pulse" />
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-sky-300">
                  Système Opérationnel Interne
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
                Musala • Gestion de Chantiers & Projets
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold">
              Rôle : {userProfile?.role || (user?.email === 'charlysalamau@gmail.com' ? 'admin' : 'client')}
            </span>
            <button
              onClick={() => onNavigate('admin')}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold border border-white/15 transition-colors cursor-pointer flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-sky-300" />
              <span>Administration ICDD</span>
            </button>
          </div>
        </div>

        {notification && (
          <div className="p-4 rounded-2xl bg-[#005EA6]/90 border border-sky-300/40 text-white text-xs font-bold shadow-xl animate-in fade-in flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-sky-200 flex-shrink-0" />
            <span>{notification}</span>
          </div>
        )}

        {/* Sub-navigation tabs */}
        <div className="flex items-center gap-2 border-b border-white/10 pb-4 overflow-x-auto">
          {[
            { id: 'projects', label: 'Chantiers & Projets', icon: Briefcase },
            { id: 'workers', label: 'Travailleurs & RH', icon: Users },
            { id: 'tasks', label: 'Tâches & Validation', icon: CheckSquare },
            { id: 'client_portal', label: 'Suivi Client Sécurisé', icon: Eye },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as any)}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#005EA6] text-white shadow-lg shadow-[#005EA6]/40 border border-sky-400/50'
                    : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-white/10'
                }`}
              >
                <Icon className="w-4 h-4 text-sky-300" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: PROJECTS */}
        {activeSubTab === 'projects' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-300" />
                <span>Projets & Chantiers Actifs ({projects.length})</span>
              </h2>
              <button
                onClick={() => setIsProjectModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#005EA6] to-[#0077c8] hover:from-[#006ec4] text-white text-xs font-extrabold shadow-md flex items-center gap-2 cursor-pointer border border-sky-400/40"
              >
                <Plus className="w-4 h-4" />
                <span>Nouveau Chantier</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {projectsLoading ? (
                <div className="col-span-full py-12 text-center text-slate-400 text-xs">Chargement des projets Musala...</div>
              ) : projects.length === 0 ? (
                <div className="col-span-full p-12 rounded-3xl bg-slate-950/60 border border-white/10 text-center space-y-3">
                  <Briefcase className="w-10 h-10 text-sky-300 mx-auto opacity-60" />
                  <div className="text-sm font-bold text-slate-200">Aucun projet Musala enregistré</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Créez votre premier chantier pour commencer le suivi des étapes, des équipes et des validations.
                  </p>
                </div>
              ) : (
                projects.map((proj) => (
                  <div key={proj.id} className="p-5 rounded-3xl bg-slate-950/80 backdrop-blur-xl border border-white/15 shadow-xl space-y-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold uppercase">
                          {proj.status}
                        </span>
                        <span className="text-xs text-sky-300 font-bold">{proj.progressPercentage}% réalisé</span>
                      </div>
                      <h3 className="text-base font-black text-white">{proj.name}</h3>
                      <p className="text-xs text-slate-300 line-clamp-2">{proj.description}</p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-white/10 text-xs text-slate-300">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Client :</span>
                        <span className="font-bold text-white">{proj.clientName}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Lieu :</span>
                        <span className="font-bold text-white">{proj.location}</span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div className="bg-gradient-to-r from-[#005EA6] to-[#00D7FF] h-full" style={{ width: `${proj.progressPercentage}%` }} />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: WORKERS */}
        {activeSubTab === 'workers' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-300" />
                <span>Personnel Opérationnel & Travailleurs ({workers.length})</span>
              </h2>
              <button
                onClick={() => setIsWorkerModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#005EA6] to-[#0077c8] hover:from-[#006ec4] text-white text-xs font-extrabold shadow-md flex items-center gap-2 cursor-pointer border border-sky-400/40"
              >
                <Plus className="w-4 h-4" />
                <span>Enregistrer un Travailleur</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {workersLoading ? (
                <div className="col-span-full py-12 text-center text-slate-400 text-xs">Chargement du personnel...</div>
              ) : workers.length === 0 ? (
                <div className="col-span-full p-12 rounded-3xl bg-slate-950/60 border border-white/10 text-center space-y-3">
                  <Users className="w-10 h-10 text-sky-300 mx-auto opacity-60" />
                  <div className="text-sm font-bold text-slate-200">Aucun dossier travailleur enregistré</div>
                </div>
              ) : (
                workers.map((w) => (
                  <div key={w.id} className="p-5 rounded-3xl bg-slate-950/80 backdrop-blur-xl border border-white/15 shadow-xl space-y-4">
                    <div className="flex items-center gap-3">
                      <img src={w.photoUrl} alt={w.fullName} className="w-12 h-12 rounded-2xl object-cover border border-sky-400/40" referrerPolicy="no-referrer" />
                      <div>
                        <h3 className="text-sm font-black text-white">{w.fullName}</h3>
                        <p className="text-xs text-sky-300 font-medium">{w.functionTitle}</p>
                      </div>
                    </div>
                    <div className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-white/10">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Spécialité :</span>
                        <span className="text-white font-medium">{w.specialty}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Téléphone :</span>
                        <span className="text-white font-medium">{w.phone}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Statut :</span>
                        <span className="text-emerald-300 font-bold">{w.status}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TASKS */}
        {activeSubTab === 'tasks' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-sky-300" />
                <span>Tâches & Suivi d'Exécution ({tasks.length})</span>
              </h2>
              <button
                onClick={() => setIsTaskModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#005EA6] to-[#0077c8] hover:from-[#006ec4] text-white text-xs font-extrabold shadow-md flex items-center gap-2 cursor-pointer border border-sky-400/40"
              >
                <Plus className="w-4 h-4" />
                <span>Nouvelle Tâche</span>
              </button>
            </div>

            <div className="space-y-3">
              {tasksLoading ? (
                <div className="py-12 text-center text-slate-400 text-xs">Chargement des tâches...</div>
              ) : tasks.length === 0 ? (
                <div className="p-12 rounded-3xl bg-slate-950/60 border border-white/10 text-center space-y-3">
                  <CheckSquare className="w-10 h-10 text-sky-300 mx-auto opacity-60" />
                  <div className="text-sm font-bold text-slate-200">Aucune tâche opérationnelle enregistrée</div>
                </div>
              ) : (
                tasks.map((task) => (
                  <div key={task.id} className="p-4 rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/15 shadow-xl flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          task.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' :
                          task.status === 'pending_validation' ? 'bg-amber-500/20 text-amber-300' :
                          'bg-sky-500/20 text-sky-300'
                        }`}>
                          {task.status}
                        </span>
                        <span className="text-xs text-slate-400">• Échéance : {task.dueDate}</span>
                      </div>
                      <h4 className="text-sm font-bold text-white">{task.title}</h4>
                      <p className="text-xs text-slate-300">Assigné à : <span className="text-sky-300 font-bold">{task.assigneeName}</span></p>
                    </div>

                    <div className="flex items-center gap-2">
                      {task.status !== 'approved' && (
                        <button
                          onClick={() => updateTaskStatus(task.id, 'approved')}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-sm"
                          title="Valider le travail (Réservé PM/Admin)"
                        >
                          Valider
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 4: CLIENT PORTAL */}
        {activeSubTab === 'client_portal' && (
          <div className="p-6 rounded-3xl bg-slate-950/80 backdrop-blur-2xl border border-white/20 shadow-2xl space-y-6">
            <div>
              <div className="flex items-center gap-2 text-sky-300 text-xs font-bold uppercase tracking-wider">
                <Eye className="w-4 h-4" />
                <span>Portail Client Sécurisé Musala</span>
              </div>
              <h2 className="text-xl font-black text-white mt-1">Suivi de Projet & Étapes Validées</h2>
              <p className="text-xs text-slate-300 mt-1">
                Projection sécurisée reflétant uniquement les informations communicables au maître d'ouvrage.
              </p>
            </div>

            {projects.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">Aucun projet disponible pour le suivi client.</div>
            ) : (
              projects.map(p => (
                <div key={p.id} className="p-5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-white">{p.name}</h3>
                      <p className="text-xs text-slate-400">Client : {p.clientName} • Lieu : {p.location}</p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                      {p.progressPercentage}% Avancement
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-sky-200 uppercase">Étapes du Chantier :</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {p.stages.map(st => (
                        <div key={st.id} className={`p-3 rounded-xl border text-xs space-y-1 ${
                          st.status === 'completed' ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200' :
                          st.status === 'in_progress' ? 'bg-sky-950/30 border-sky-500/30 text-sky-200' :
                          'bg-slate-950/50 border-white/10 text-slate-400'
                        }`}>
                          <div className="font-bold">{st.name}</div>
                          <div className="text-[10px] opacity-80">{st.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

      </div>

      {/* CREATE PROJECT MODAL */}
      {isProjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleCreateProject} className="bg-slate-950 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-white">
            <h3 className="text-lg font-black text-white">Nouveau Chantier Musala</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Nom du Projet / Chantier</label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="ex. Rénovation Villa Gombe"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Nom du Client</label>
                <input
                  type="text"
                  value={newProjectClientName}
                  onChange={(e) => setNewProjectClientName(e.target.value)}
                  placeholder="ex. Jean-Marc Kabeya"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Lieu du Chantier</label>
                <input
                  type="text"
                  value={newProjectLocation}
                  onChange={(e) => setNewProjectLocation(e.target.value)}
                  placeholder="ex. Kinshasa / Macampagne"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsProjectModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold cursor-pointer shadow-md"
              >
                Créer le Chantier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE WORKER MODAL */}
      {isWorkerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleCreateWorker} className="bg-slate-950 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-white">
            <h3 className="text-lg font-black text-white">Enregistrer un Travailleur Musala</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Nom complet</label>
                <input
                  type="text"
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  placeholder="ex. Christian Tshimanga"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Fonction / Spécialité</label>
                <input
                  type="text"
                  value={newWorkerTitle}
                  onChange={(e) => setNewWorkerTitle(e.target.value)}
                  placeholder="ex. Maître Peintre & Staffeur"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Téléphone</label>
                <input
                  type="text"
                  value={newWorkerPhone}
                  onChange={(e) => setNewWorkerPhone(e.target.value)}
                  placeholder="+243 ..."
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsWorkerModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold cursor-pointer shadow-md"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE TASK MODAL */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handleCreateTask} className="bg-slate-950 border border-white/20 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-white">
            <h3 className="text-lg font-black text-white">Nouvelle Tâche Opérationnelle</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Intitulé de la Tâche</label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="ex. Pose des corniches salon"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Chantier / Projet</label>
                <select
                  value={newTaskProjectId}
                  onChange={(e) => setNewTaskProjectId(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                  required
                >
                  <option value="">-- Sélectionner un projet --</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-300 font-bold block mb-1">Assigner à un Travailleur</label>
                <select
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-white text-xs focus:outline-none focus:border-sky-400"
                >
                  <option value="">-- Sélectionner un travailleur --</option>
                  {workers.map(w => (
                    <option key={w.id} value={w.id}>{w.fullName} ({w.functionTitle})</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold cursor-pointer shadow-md"
              >
                Créer la Tâche
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};
