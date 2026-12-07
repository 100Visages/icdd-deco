import React, { useState } from 'react';
import {
  ShieldCheck,
  ArrowLeft,
  Clock,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Ban,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NavTab, UserRole } from '../types';
import { ROLE_LABELS } from '../utils/musalaHelpers';
import { AdminWorkspace } from './musala/AdminWorkspace';
import { ProjectManagerWorkspace } from './musala/ProjectManagerWorkspace';
import { CustomerManagerWorkspace } from './musala/CustomerManagerWorkspace';
import { TeamLeadWorkspace } from './musala/TeamLeadWorkspace';
import { WorkerWorkspace } from './musala/WorkerWorkspace';

interface MusalaDashboardProps {
  onNavigate: (tab: NavTab) => void;
}

type InternalSpace = 'admin' | 'project_manager' | 'customer_manager' | 'team_lead' | 'worker';

export const MusalaDashboard: React.FC<MusalaDashboardProps> = ({ onNavigate }) => {
  const { user, userProfile, isAdmin, sessionStatus, profileError } = useAuth();
  const [adminViewAs, setAdminViewAs] = useState<InternalSpace>('admin');
  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4500);
  };

  // 1. Loading session state
  if (sessionStatus === 'loading') {
    return (
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white">
        <div className="p-8 rounded-3xl bg-slate-950/80 backdrop-blur-2xl border border-white/15 text-center space-y-2 shadow-2xl">
          <Clock className="w-8 h-8 text-sky-300 mx-auto animate-pulse" />
          <p className="text-sm font-bold text-slate-200">Vérification de la session et des permissions...</p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated visitor -> Offer internal sign-in OR external client portal (/musala/client)
  if (sessionStatus === 'unauthenticated' || !user) {
    return (
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white overflow-y-auto">
        <div className="max-w-lg w-full p-8 rounded-3xl bg-slate-950/85 backdrop-blur-2xl border border-white/20 text-center space-y-6 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7 text-sky-300" />
          </div>
          <div className="space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-sky-300">
              ICDD.company • Musala
            </div>
            <h1 className="text-2xl font-black text-white">Plateforme Opérationnelle Musala</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Choisissez votre espace d’accès : personnel interne ICDD (authentifié) ou suivi client sans compte via votre identifiant de commande.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              onClick={() => onNavigate('connexion')}
              className="px-5 py-3 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold border border-sky-400/40 transition-colors cursor-pointer shadow-lg flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Personnel ICDD</span>
            </button>
            <button
              onClick={() => onNavigate('musala_client')}
              className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-sky-200 text-xs font-extrabold border border-sky-400/40 transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>Portail Client (ID)</span>
            </button>
          </div>
          <button
            onClick={() => onNavigate('accueil')}
            className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Retour à l’accueil
          </button>
        </div>
      </div>
    );
  }

  // 3. Suspended or inactive accounts — strictly blocked
  if (sessionStatus === 'suspended' || sessionStatus === 'inactive') {
    return (
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-3xl bg-slate-950/90 border border-rose-500/40 text-center space-y-4 shadow-2xl">
          <Ban className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-xl font-black text-white">
            Compte {sessionStatus === 'suspended' ? 'suspendu' : 'désactivé'}
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Votre accès à Musala est actuellement restreint. Contactez la direction ICDD pour toute réactivation.
          </p>
          <button
            onClick={() => onNavigate('accueil')}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-bold border border-white/15 cursor-pointer"
          >
            Retour à l’accueil
          </button>
        </div>
      </div>
    );
  }

  // 4. Error or missing profile — NEVER fall back to admin
  if (sessionStatus === 'error' || sessionStatus === 'missing_profile') {
    return (
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-3xl bg-slate-950/90 border border-amber-400/40 text-center space-y-4 shadow-2xl">
          <AlertCircle className="w-10 h-10 text-amber-300 mx-auto" />
          <h1 className="text-xl font-black text-white">Vérification du profil impossible</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {profileError || "Votre profil utilisateur Firestore n'a pas pu être chargé. Aucun privilège n'est accordé par défaut."}
          </p>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-white/10 text-[11px] font-mono text-sky-300 break-all">
            UID : {user.uid}
          </div>
          <div className="flex justify-center gap-2">
            <button
              onClick={() => onNavigate('musala_client')}
              className="px-4 py-2 rounded-xl bg-[#005EA6] text-white text-xs font-bold cursor-pointer"
            >
              Suivi client (ID)
            </button>
            <button
              onClick={() => onNavigate('accueil')}
              className="px-4 py-2 rounded-xl bg-slate-900 text-slate-200 text-xs font-bold border border-white/15 cursor-pointer"
            >
              Accueil
            </button>
          </div>
        </div>
      </div>
    );
  }

  const effectiveRole: UserRole = isAdmin ? 'admin' : userProfile?.role || 'client';

  // 5. Authenticated 'client' role -> redirect to /musala/client instructions (no internal access)
  if (effectiveRole === 'client') {
    return (
      <div className="w-full h-full pt-28 pb-12 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-3xl bg-slate-950/90 border border-white/20 text-center space-y-5 shadow-2xl">
          <KeyRound className="w-10 h-10 text-sky-300 mx-auto" />
          <div className="space-y-2">
            <h1 className="text-xl font-black text-white">Espace Client Musala</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Votre compte est un compte <strong>Client</strong>. Pour suivre votre commande ou chantier, utilisez la page dédiée <code className="text-sky-300">/musala/client</code> avec l’identifiant secret transmis par ICDD.
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => onNavigate('accueil')}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-slate-200 text-xs font-bold border border-white/15 cursor-pointer"
            >
              Accueil
            </button>
            <button
              onClick={() => onNavigate('musala_client')}
              className="px-5 py-2.5 rounded-xl bg-[#005EA6] hover:bg-[#0077c8] text-white text-xs font-extrabold cursor-pointer"
            >
              Ouvrir /musala/client
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeSpace: InternalSpace = isAdmin ? adminViewAs : (effectiveRole as InternalSpace);

  return (
    <div id="musala-view-container" className="w-full h-full pt-24 sm:pt-28 pb-16 px-4 sm:px-6 md:px-10 overflow-y-auto text-white">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl bg-slate-950/85 backdrop-blur-2xl border border-white/20 shadow-2xl">
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('accueil')}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Retour à l'accueil"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-sky-300">
                Système Opérationnel Interne • ICDD
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5">
                Musala — {ROLE_LABELS[activeSpace]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold">
              {ROLE_LABELS[effectiveRole]}
            </span>
            <button
              onClick={() => onNavigate('musala_client')}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-bold border border-white/15 cursor-pointer flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-sky-300" />
              <span>/musala/client</span>
            </button>
            {isAdmin && (
              <button
                onClick={() => onNavigate('admin')}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold border border-white/15 cursor-pointer flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
                <span>Admin Boutique</span>
              </button>
            )}
          </div>
        </div>

        {/* Owner / Admin Workspace Switcher (owner also acts as PM / can supervise every space) */}
        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap p-3 rounded-2xl bg-slate-950/70 border border-white/10 text-xs">
            <span className="text-slate-400 font-bold uppercase text-[10px] tracking-wider px-2">
              Espace actif :
            </span>
            {(
              [
                ['admin', 'Administration centrale'],
                ['project_manager', 'Project Manager'],
                ['customer_manager', 'Responsable Client'],
                ['team_lead', 'Chef d’équipe'],
                ['worker', 'Travailleur'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setAdminViewAs(key)}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  adminViewAs === key
                    ? 'bg-sky-500/30 border border-sky-400/60 text-white'
                    : 'bg-slate-900/70 hover:bg-slate-800 text-slate-300 border border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {notification && (
          <div className="p-4 rounded-2xl bg-[#005EA6]/90 border border-sky-300/40 text-white text-xs font-bold shadow-xl flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-sky-200 flex-shrink-0" />
            <span>{notification}</span>
          </div>
        )}

        {/* STRICT ROLE-BASED WORKSPACE DISPATCH */}
        {activeSpace === 'admin' && <AdminWorkspace onNotify={showNotification} />}
        {activeSpace === 'project_manager' && <ProjectManagerWorkspace onNotify={showNotification} />}
        {activeSpace === 'customer_manager' && <CustomerManagerWorkspace onNotify={showNotification} />}
        {activeSpace === 'team_lead' && <TeamLeadWorkspace onNotify={showNotification} />}
        {activeSpace === 'worker' && <WorkerWorkspace onNotify={showNotification} />}
      </div>
    </div>
  );
};
