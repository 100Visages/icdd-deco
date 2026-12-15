import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NavTab, UserRole } from '../types';
import { ROLE_LABELS } from '../utils/musalaHelpers';
import { getRoleVisualTheme } from '../utils/roleTheme';
import {
  MusalaInternalSpace,
  resolveAuthorizedMusalaSpaces,
} from '../utils/profileAccess';
import { AlertBanner } from './shared/ui';
import { AdminWorkspace } from './musala/AdminWorkspace';
import { ProjectManagerWorkspace } from './musala/ProjectManagerWorkspace';
import { CustomerManagerWorkspace } from './musala/CustomerManagerWorkspace';
import { TeamLeadWorkspace } from './musala/TeamLeadWorkspace';
import { WorkerWorkspace } from './musala/WorkerWorkspace';

interface MusalaDashboardProps {
  onNavigate: (tab: NavTab) => void;
  requestedSpace?: MusalaInternalSpace | null;
  onSpaceChange?: (space: MusalaInternalSpace, replace?: boolean) => void;
}

export const MusalaDashboard: React.FC<MusalaDashboardProps> = ({
  onNavigate,
  requestedSpace = null,
  onSpaceChange,
}) => {
  const { user, userProfile, isAdmin, isPrimaryOwner, isDG, sessionStatus, profileError, permissions } = useAuth();
  const [selectedSpace, setSelectedSpace] = useState<MusalaInternalSpace>('worker');
  const [deniedSpaceNotice, setDeniedSpaceNotice] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const access = useMemo(
    () =>
      resolveAuthorizedMusalaSpaces({
        userProfile,
        sessionStatus,
        isAdmin,
        isPrimaryOwner,
        permissions,
      }),
    [userProfile, sessionStatus, isAdmin, isPrimaryOwner, permissions]
  );

  useEffect(() => {
    if (!access.canAccessMusala || !access.defaultSpace) return;
    if (requestedSpace) {
      if (access.spaces.some((s) => s.id === requestedSpace)) {
        setSelectedSpace(requestedSpace);
        setDeniedSpaceNotice(null);
        onSpaceChange?.(requestedSpace, true);
      } else {
        setSelectedSpace(access.defaultSpace);
        setDeniedSpaceNotice(
          `L’espace « ${ROLE_LABELS[requestedSpace] || requestedSpace} » n’est pas autorisé pour votre compte. Redirection vers votre espace autorisé.`
        );
        onSpaceChange?.(access.defaultSpace, true);
      }
    } else if (!access.spaces.some((s) => s.id === selectedSpace)) {
      setSelectedSpace(access.defaultSpace);
      setDeniedSpaceNotice(null);
      onSpaceChange?.(access.defaultSpace, true);
    }
  }, [access, requestedSpace]);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4500);
  };

  // 1. Loading session state
  if (sessionStatus === 'loading') {
    return (
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white">
        <div className="p-8 rounded-[28px] bg-slate-950/85 backdrop-blur-2xl border border-white/12 text-center space-y-3 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <Loader2 className="w-8 h-8 text-[#00D7FF] mx-auto animate-spin" />
          <p className="text-xs font-semibold text-slate-200">
            Vérification de votre session et de vos accès...
          </p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated visitor -> Offer internal sign-in OR external client portal (/musala/client)
  if (sessionStatus === 'unauthenticated' || !user) {
    return (
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white overflow-y-auto">
        <div className="max-w-lg w-full p-6 sm:p-8 rounded-[28px] bg-slate-950/85 backdrop-blur-2xl border border-white/12 text-center space-y-6 shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
          <div className="w-14 h-14 rounded-2xl bg-[#005EA6]/25 border border-[#00D7FF]/35 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7 text-[#00D7FF]" />
          </div>
          <div className="space-y-2">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#00D7FF]">
              01 · ICDD · Musala
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Plateforme Musala
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed max-w-md mx-auto">
              Accédez à votre espace de travail ICDD ou suivez l’évolution de votre chantier client sans compte.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('connexion')}
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold border border-[#00D7FF]/40 transition-colors cursor-pointer shadow-[0_12px_28px_rgba(0,94,166,0.35)] flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-[#00D7FF]" />
              <span>Personnel ICDD</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('musala_client')}
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-bold border border-white/14 transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-[#00D7FF]" />
              <span>Portail Client (Code)</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('accueil')}
            className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1.5 cursor-pointer py-1"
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
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-[28px] bg-slate-950/90 border border-rose-500/35 text-center space-y-4 shadow-2xl">
          <Ban className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="font-display text-xl font-extrabold text-white">
            Compte {sessionStatus === 'suspended' ? 'suspendu' : 'désactivé'}
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Votre accès à Musala est actuellement restreint. Contactez la direction ICDD pour toute réactivation.
          </p>
          <div className="flex justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('profil')}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-bold border border-white/12 cursor-pointer inline-flex items-center gap-1.5"
            >
              <UserIcon className="w-3.5 h-3.5" /> Mon profil
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-bold border border-white/12 cursor-pointer"
            >
              Accueil
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Error or missing profile — NEVER fall back to admin
  if (sessionStatus === 'error' || sessionStatus === 'missing_profile') {
    return (
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-[28px] bg-slate-950/90 border border-amber-400/35 text-center space-y-4 shadow-2xl">
          <AlertCircle className="w-10 h-10 text-amber-300 mx-auto" />
          <h1 className="font-display text-xl font-extrabold text-white">Vérification du profil impossible</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            {profileError || "Votre profil utilisateur Firestore n'a pas pu être chargé. Aucun privilège n'est accordé par défaut."}
          </p>
          <div className="p-3 rounded-2xl bg-slate-900 border border-white/10 text-[11px] font-mono text-[#00D7FF] break-all">
            UID : {user.uid}
          </div>
          <div className="flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('musala_client')}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#005EA6] text-white text-xs font-bold cursor-pointer"
            >
              Suivi client
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.06] text-slate-200 text-xs font-bold border border-white/12 cursor-pointer"
            >
              Accueil
            </button>
          </div>
        </div>
      </div>
    );
  }

  const effectiveRole: UserRole = isDG ? 'dg' : isAdmin ? 'admin' : userProfile?.role || 'client';

  // 5. Authenticated 'client' role -> direct cleanly to /musala/client
  if (effectiveRole === 'client') {
    return (
      <div className="w-full h-full pt-24 pb-24 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full p-7 sm:p-8 rounded-[28px] bg-slate-950/88 backdrop-blur-2xl border border-white/12 text-center space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <div className="w-12 h-12 rounded-2xl bg-[#005EA6]/25 border border-[#00D7FF]/35 flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6 text-[#00D7FF]" />
          </div>
          <div className="space-y-2">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#00D7FF]">
              ICDD · Espace Client
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">Suivi de votre chantier</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Pour consulter l’avancement de votre commande, ouvrez le Portail Client avec le numéro de dossier et le code secret transmis par ICDD.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('profil')}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-bold border border-white/12 cursor-pointer inline-flex items-center gap-1.5"
            >
              <UserIcon className="w-3.5 h-3.5" /> Mon profil
            </button>
            <button
              type="button"
              onClick={() => onNavigate('musala_client')}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] text-white text-xs font-bold cursor-pointer shadow-[0_10px_24px_rgba(0,94,166,0.35)]"
            >
              Ouvrir le Portail Client
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeSpace: MusalaInternalSpace = access.spaces.some((s) => s.id === selectedSpace)
    ? selectedSpace
    : access.defaultSpace || (effectiveRole as MusalaInternalSpace);
  const spaceTheme = getRoleVisualTheme(activeSpace);

  return (
    <div id="musala-view-container" className="w-full h-full pt-24 sm:pt-28 pb-24 sm:pb-16 px-3.5 sm:px-6 md:px-10 overflow-y-auto text-white custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Clean Architectural Musala Header */}
        <header className="relative overflow-hidden rounded-[28px] bg-slate-950/82 backdrop-blur-2xl border border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.45)] p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('accueil')}
                className="min-h-[44px] min-w-[44px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white transition-colors cursor-pointer shrink-0 border border-white/12 flex items-center justify-center"
                title="Retour à l'accueil"
                aria-label="Retour à l'accueil"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-[11px] flex-wrap">
                  <span className="font-mono uppercase tracking-[0.18em] font-bold text-[#00D7FF]">
                    ICDD · Musala
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-300 font-medium truncate">{spaceTheme.gradeTag}</span>
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  {spaceTheme.musalaTitle}
                </h1>
                <p className="text-xs text-slate-400">{spaceTheme.musalaSubtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <span className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/10 text-xs font-bold text-slate-200 whitespace-nowrap">
                {isPrimaryOwner ? 'Propriétaire principal' : ROLE_LABELS[effectiveRole]}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('profil')}
                className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold border border-white/12 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title="Revenir à votre profil personnel ICDD"
              >
                <UserIcon className="w-3.5 h-3.5 text-[#00D7FF]" />
                <span>Mon profil</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('musala_client')}
                className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-semibold border border-white/12 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#00D7FF]" />
                <span>Portail client</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold border border-white/12 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-violet-300" />
                  <span>Admin Site</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Switcher — strictly lists ONLY spaces authorized by server-backed role/permissions */}
        {access.spaces.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-[22px] bg-slate-950/78 backdrop-blur-xl border border-white/12 text-xs scrollbar-none">
            <span className="font-mono uppercase tracking-[0.14em] text-slate-400 font-bold text-[10px] px-3 whitespace-nowrap shrink-0">
              Espace
            </span>
            {access.spaces.map((sp) => {
              const isSelected = activeSpace === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setSelectedSpace(sp.id);
                    setDeniedSpaceNotice(null);
                    onSpaceChange?.(sp.id, false);
                  }}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-2xl font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 border ${
                    isSelected
                      ? 'bg-[#005EA6] border-[#00D7FF]/45 text-white shadow-[0_8px_20px_rgba(0,94,166,0.35)]'
                      : 'bg-transparent hover:bg-white/[0.06] text-slate-300 border-transparent'
                  }`}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        )}

        {deniedSpaceNotice && (
          <AlertBanner
            tone="warning"
            action={
              <button
                type="button"
                onClick={() => setDeniedSpaceNotice(null)}
                className="text-amber-200 hover:text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Fermer
              </button>
            }
          >
            {deniedSpaceNotice}
          </AlertBanner>
        )}

        {notification && (
          <div className="p-4 rounded-2xl bg-[#005EA6]/90 backdrop-blur-xl border border-[#00D7FF]/40 text-white text-xs font-bold shadow-[0_14px_34px_rgba(0,94,166,0.4)] flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#00D7FF] flex-shrink-0" />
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
