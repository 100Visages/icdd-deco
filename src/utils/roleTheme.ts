import type { UserRole } from '../types';
import type { MusalaInternalSpace } from './profileAccess';
import type { AccentTheme } from '../components/shared/ui';

export type RoleDesignKey =
  | 'customer_manager'
  | 'project_manager'
  | 'team_lead'
  | 'worker'
  | 'admin'
  | 'client';

export interface RoleVisualTheme {
  key: RoleDesignKey;
  accent: AccentTheme;
  gradeTag: string;
  profileHeadline: string;
  profileSubtitle: string;
  musalaTitle: string;
  musalaSubtitle: string;
  heroSurfaceClass: string;
  heroTopHighlightClass: string;
  avatarFrameClass: string;
  avatarShapeClass: string;
  avatarFallbackClass: string;
  primaryButtonClass: string;
  eyebrowClass: string;
  roleTagClass: string;
  highlightSurfaceClass: string;
}

const ROLE_THEMES: Record<RoleDesignKey, RoleVisualTheme> = {
  customer_manager: {
    key: 'customer_manager',
    accent: 'sky',
    gradeTag: 'Pôle Relation Client & Devis',
    profileHeadline: 'Accueil Client & Commercial',
    profileSubtitle: 'Suivi des demandes, planification des constats et portail client',
    musalaTitle: 'Bureau Commercial & Portail Client',
    musalaSubtitle: 'Réception des commandes, constats Mar/Jeu/Sam, devis et paiements',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/90 to-sky-950/35 border-sky-400/25',
    heroTopHighlightClass: 'bg-gradient-to-r from-sky-400/70 via-[#00D7FF]/60 to-transparent',
    avatarFrameClass: 'border-2 border-[#00D7FF]/55 shadow-lg shadow-sky-950/40',
    avatarShapeClass: 'rounded-full',
    avatarFallbackClass: 'bg-gradient-to-br from-[#005EA6] to-[#00D7FF] text-slate-950',
    primaryButtonClass:
      'bg-[#005EA6] hover:bg-[#0073cc] border border-sky-400/50 text-white shadow-lg shadow-sky-950/40',
    eyebrowClass: 'text-[#00D7FF]',
    roleTagClass: 'text-sky-200 bg-sky-500/15 border-sky-400/35',
    highlightSurfaceClass: 'bg-sky-950/30 border-sky-400/25',
  },
  project_manager: {
    key: 'project_manager',
    accent: 'indigo',
    gradeTag: 'Direction Technique & Chantiers',
    profileHeadline: 'Pilotage Projets & Opérations',
    profileSubtitle: 'Architecture d’exécution, affectation des équipes et suivi technique',
    musalaTitle: 'Tour de Contrôle Projets',
    musalaSubtitle: 'Validation D1, conversions D2, équipes BOTH, devis et publication client',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/92 to-indigo-950/45 border-indigo-400/30',
    heroTopHighlightClass: 'bg-gradient-to-r from-indigo-400/80 via-[#005EA6]/70 to-transparent',
    avatarFrameClass: 'border-2 border-indigo-400/55 shadow-lg shadow-indigo-950/45',
    avatarShapeClass: 'rounded-xl',
    avatarFallbackClass: 'bg-gradient-to-br from-[#005EA6] to-indigo-600 text-white',
    primaryButtonClass:
      'bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/50 text-white shadow-lg shadow-indigo-950/40',
    eyebrowClass: 'text-indigo-300',
    roleTagClass: 'text-indigo-200 bg-indigo-500/15 border-indigo-400/35',
    highlightSurfaceClass: 'bg-indigo-950/30 border-indigo-400/25',
  },
  team_lead: {
    key: 'team_lead',
    accent: 'amber',
    gradeTag: 'Encadrement & Coordination Terrain',
    profileHeadline: 'Chef d’Équipe Opérationnel',
    profileSubtitle: 'Distribution des tâches, vérification terrain et accompagnement d’équipe',
    musalaTitle: 'Poste de Coordination Terrain',
    musalaSubtitle: 'Pilotage des équipes affectées, vérification des rapports et demandes PM',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/92 to-amber-950/30 border-amber-400/30',
    heroTopHighlightClass: 'bg-gradient-to-r from-amber-400/80 via-amber-500/50 to-transparent',
    avatarFrameClass: 'border-2 border-amber-400/55 shadow-lg shadow-amber-950/40',
    avatarShapeClass: 'rounded-2xl',
    avatarFallbackClass: 'bg-gradient-to-br from-amber-600 to-amber-400 text-slate-950',
    primaryButtonClass:
      'bg-amber-600 hover:bg-amber-500 border border-amber-400/50 text-slate-950 font-extrabold shadow-lg shadow-amber-950/30',
    eyebrowClass: 'text-amber-300',
    roleTagClass: 'text-amber-200 bg-amber-500/15 border-amber-400/35',
    highlightSurfaceClass: 'bg-amber-950/25 border-amber-400/25',
  },
  worker: {
    key: 'worker',
    accent: 'emerald',
    gradeTag: 'Compagnon & Savoir-Faire ICDD',
    profileHeadline: 'Passeport Professionnel Terrain',
    profileSubtitle: 'Identité métier, planning personnel, compétences et réalisations',
    musalaTitle: 'Mon Carnet d’Intervention',
    musalaSubtitle: 'Emploi du temps, missions, constats assignés et comptes-rendus simples',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/92 to-emerald-950/30 border-emerald-400/30',
    heroTopHighlightClass: 'bg-gradient-to-r from-emerald-400/80 via-teal-400/50 to-transparent',
    avatarFrameClass: 'border-2 border-emerald-400/55 shadow-lg shadow-emerald-950/40',
    avatarShapeClass: 'rounded-2xl',
    avatarFallbackClass: 'bg-gradient-to-br from-emerald-600 to-teal-400 text-slate-950',
    primaryButtonClass:
      'bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/50 text-white shadow-lg shadow-emerald-950/35',
    eyebrowClass: 'text-emerald-300',
    roleTagClass: 'text-emerald-200 bg-emerald-500/15 border-emerald-400/35',
    highlightSurfaceClass: 'bg-emerald-950/25 border-emerald-400/25',
  },
  admin: {
    key: 'admin',
    accent: 'violet',
    gradeTag: 'Gouvernance & Direction Générale',
    profileHeadline: 'Direction & Administration Centrale',
    profileSubtitle: 'Supervision des rôles, référentiel des métiers et contrôle d’audit',
    musalaTitle: 'Console de Gouvernance ICDD',
    musalaSubtitle: 'Référentiel métiers, habilitations, profils officiels et journal d’audit',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/92 to-violet-950/35 border-violet-400/30',
    heroTopHighlightClass: 'bg-gradient-to-r from-violet-400/75 via-slate-300/50 to-transparent',
    avatarFrameClass: 'border-2 border-violet-400/55 shadow-lg shadow-violet-950/40',
    avatarShapeClass: 'rounded-2xl',
    avatarFallbackClass: 'bg-gradient-to-br from-violet-600 to-slate-700 text-white',
    primaryButtonClass:
      'bg-violet-600 hover:bg-violet-500 border border-violet-400/50 text-white shadow-lg shadow-violet-950/35',
    eyebrowClass: 'text-violet-300',
    roleTagClass: 'text-violet-200 bg-violet-500/15 border-violet-400/35',
    highlightSurfaceClass: 'bg-violet-950/25 border-violet-400/25',
  },
  client: {
    key: 'client',
    accent: 'sky',
    gradeTag: 'Espace Client ICDD',
    profileHeadline: 'Compte Personnel Client',
    profileSubtitle: 'Suivi de chantier via code secret, devis et inspirations favorites',
    musalaTitle: 'Portail Client Musala',
    musalaSubtitle: 'Suivi de votre projet et de vos règlements sans compte requis',
    heroSurfaceClass:
      'bg-gradient-to-br from-slate-950/95 via-slate-900/92 to-sky-950/30 border-white/15',
    heroTopHighlightClass: 'bg-gradient-to-r from-sky-400/65 to-transparent',
    avatarFrameClass: 'border-2 border-sky-400/45 shadow-lg',
    avatarShapeClass: 'rounded-full',
    avatarFallbackClass: 'bg-gradient-to-br from-[#005EA6] to-sky-400 text-white',
    primaryButtonClass:
      'bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/45 text-white shadow-lg',
    eyebrowClass: 'text-sky-300',
    roleTagClass: 'text-sky-200 bg-sky-500/15 border-sky-400/35',
    highlightSurfaceClass: 'bg-slate-900/80 border-white/10',
  },
};

export function resolveRoleDesignKey(role: UserRole | MusalaInternalSpace | string | undefined | null): RoleDesignKey {
  if (role === 'customer_manager') return 'customer_manager';
  if (role === 'project_manager') return 'project_manager';
  if (role === 'team_lead') return 'team_lead';
  if (role === 'worker') return 'worker';
  if (role === 'admin' || role === 'dg' || role === 'owner') return 'admin';
  return 'client';
}

export function getRoleVisualTheme(role: UserRole | MusalaInternalSpace | string | undefined | null): RoleVisualTheme {
  return ROLE_THEMES[resolveRoleDesignKey(role)];
}
