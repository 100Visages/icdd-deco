import { UserRole } from '../types';
import {
  ConstatStatus,
  MusalaOrderStatus,
  MusalaPermission,
  MissionStatus,
  ReportStatus,
  TaskStatus,
} from '../types/musala';

// ============================================================================
// HUMAN-READABLE REFERENCE IDs (Identification ONLY — never for authorization)
// ============================================================================
function padNum(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

function randomDigits(len: number): string {
  const max = Math.pow(10, len);
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return padNum(arr[0] % max, len);
}

export function generateWorkerCode(existingCount = 0): string {
  return `ICDD-W-${padNum(existingCount + 1, 4)}`;
}

export function generateTeamCode(existingCount = 0): string {
  return `ICDD-T-${padNum(existingCount + 1, 3)}`;
}

export function generateOrderCode(existingCount = 0): string {
  const year = new Date().getFullYear();
  return `ICDD-C-${year}-${padNum(existingCount + 1, 3)}`;
}

export function generateProjectCode(existingCount = 0): string {
  const year = new Date().getFullYear();
  return `ICDD-P-${year}-${padNum(existingCount + 1, 3)}`;
}

export function generateMissionCode(): string {
  return `ICDD-M-${randomDigits(4)}`;
}

// ============================================================================
// SECRET CLIENT PORTAL ACCESS TOKENS (High-entropy + SHA-256 hash)
// ============================================================================
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghijkmnopqrstuvwxyz';

export function generateSecretAccessToken(length = 28): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return `MSL-${out.slice(0, 7)}-${out.slice(7, 14)}-${out.slice(14, 21)}-${out.slice(21)}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ============================================================================
// CONSTAT (SITE VISIT) ALLOWED DAYS: Mardi (2), Jeudi (4), Samedi (6)
// ============================================================================
export function getConstatDayLabel(dateStr: string): 'Mardi' | 'Jeudi' | 'Samedi' | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  if (day === 2) return 'Mardi';
  if (day === 4) return 'Jeudi';
  if (day === 6) return 'Samedi';
  return null;
}

export function getNextConstatDates(count = 9): { date: string; dayLabel: 'Mardi' | 'Jeudi' | 'Samedi' }[] {
  const results: { date: string; dayLabel: 'Mardi' | 'Jeudi' | 'Samedi' }[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  while (results.length < count) {
    cursor.setDate(cursor.getDate() + 1);
    const iso = cursor.toISOString().split('T')[0];
    const label = getConstatDayLabel(iso);
    if (label) {
      results.push({ date: iso, dayLabel: label });
    }
  }
  return results;
}

// ============================================================================
// GRANULAR PERMISSIONS CATALOG & ROLE DEFAULTS
// ============================================================================
export const ALL_MUSALA_PERMISSIONS: { key: MusalaPermission; label: string; group: string }[] = [
  { key: 'orders.read', label: 'Consulter les commandes', group: 'Commandes' },
  { key: 'orders.create', label: 'Créer une commande', group: 'Commandes' },
  { key: 'orders.update', label: 'Modifier une commande', group: 'Commandes' },
  { key: 'orders.cancel', label: 'Annuler une commande', group: 'Commandes' },
  { key: 'orders.financials', label: 'Voir/éditer montants & acomptes', group: 'Commandes' },
  { key: 'projects.read', label: 'Consulter les projets', group: 'Projets' },
  { key: 'projects.create', label: 'Créer / convertir en projet', group: 'Projets' },
  { key: 'projects.update', label: 'Modifier étapes & projets', group: 'Projets' },
  { key: 'projects.validate', label: 'Valider techniquement un projet', group: 'Projets' },
  { key: 'workers.read', label: 'Consulter les travailleurs', group: 'Personnel' },
  { key: 'workers.create', label: 'Enregistrer un travailleur', group: 'Personnel' },
  { key: 'workers.update', label: 'Modifier profil & compétences', group: 'Personnel' },
  { key: 'trades.manage', label: 'Gérer le référentiel des métiers', group: 'Référentiel' },
  { key: 'skills.validate', label: 'Valider / rejeter les compétences', group: 'Référentiel' },
  { key: 'teams.manage', label: 'Gérer les équipes (BOTH)', group: 'Personnel' },
  { key: 'assignments.create', label: 'Créer des missions & affectations', group: 'Missions' },
  { key: 'assignments.update', label: 'Modifier missions & affectations', group: 'Missions' },
  { key: 'tasks.manage', label: 'Créer & distribuer les tâches', group: 'Missions' },
  { key: 'reports.read', label: 'Consulter les rapports', group: 'Rapports' },
  { key: 'reports.verify', label: 'Vérifier les rapports (Team Lead)', group: 'Rapports' },
  { key: 'reports.validate', label: 'Valider les rapports (PM)', group: 'Rapports' },
  { key: 'reviews.read', label: 'Consulter les évaluations', group: 'Qualité' },
  { key: 'reviews.moderate', label: 'Modérer les avis clients', group: 'Qualité' },
  { key: 'client_portal.publish', label: 'Publier vers le portail client', group: 'Portail client' },
  { key: 'client_portal.manage', label: 'Générer/révoquer accès clients', group: 'Portail client' },
  { key: 'users.manage', label: 'Gérer les utilisateurs internes', group: 'Admin' },
  { key: 'roles.manage', label: 'Attribuer les rôles', group: 'Admin' },
  { key: 'permissions.manage', label: 'Modifier les permissions', group: 'Admin' },
  { key: 'activity_logs.read', label: 'Consulter les journaux d’audit', group: 'Admin' },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, MusalaPermission[]> = {
  // Technical secondary admin handles user linking & logs ONLY (M9-D2: no automatic trade/skill/team/mission/financial powers)
  admin: [
    'users.manage',
    'roles.manage',
    'permissions.manage',
    'activity_logs.read',
    'workers.read',
    'orders.read',
    'projects.read',
    'reports.read',
    'reviews.read',
  ],
  dg: ALL_MUSALA_PERMISSIONS.map((p) => p.key),
  project_manager: [
    'orders.read',
    'projects.read',
    'projects.create',
    'projects.update',
    'projects.validate',
    'workers.read',
    'workers.create',
    'workers.update',
    'skills.validate',
    'teams.manage',
    'assignments.create',
    'assignments.update',
    'tasks.manage',
    'reports.read',
    'reports.verify',
    'reports.validate',
    'reviews.read',
  ],
  customer_manager: [
    'orders.read',
    'orders.create',
    'orders.update',
    'orders.cancel',
    'orders.financials',
    'projects.read',
    'workers.read',
    'reviews.read',
    'client_portal.publish',
    'client_portal.manage',
  ],
  team_lead: [
    'projects.read',
    'workers.read',
    'tasks.manage',
    'reports.read',
    'reports.verify',
  ],
  worker: [
    'projects.read',
    'reports.read',
    'reviews.read',
  ],
  client: [],
};

// ============================================================================
// FRENCH LABELS
// ============================================================================
export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur Technique',
  dg: 'Directeur Général (DG)',
  project_manager: 'Project Manager',
  customer_manager: 'Responsable Client',
  team_lead: 'Chef d’équipe (Team Lead)',
  worker: 'Travailleur (Worker)',
  client: 'Client',
};

export const WORKER_AVAILABILITY_LABELS: Record<
  'available' | 'busy' | 'unavailable' | 'on_leave',
  string
> = {
  available: 'Disponible',
  busy: 'Occupé (chantier)',
  unavailable: 'Indisponible',
  on_leave: 'En congé',
};

export const WORKER_SKILL_STATUS_LABELS: Record<
  'declared' | 'documented' | 'verified' | 'validated' | 'rejected' | 'expired',
  string
> = {
  declared: 'Déclarée',
  documented: 'Documentée',
  verified: 'Vérifiée',
  validated: 'Validée',
  rejected: 'Refusée',
  expired: 'Expirée',
};

export const TRADE_APPROVAL_LABELS: Record<'draft' | 'approved' | 'archived', string> = {
  draft: 'Brouillon (attente DG)',
  approved: 'Validé Direction (DG)',
  archived: 'Archivé',
};

export const ORDER_STATUS_LABELS: Record<MusalaOrderStatus, string> = {
  new_request: 'Nouvelle demande',
  info_incomplete: 'Informations à compléter',
  constat_to_schedule: 'Constat à planifier',
  constat_scheduled: 'Constat planifié',
  constat_completed: 'Constat réalisé',
  quote_preparing: 'Devis en préparation',
  quote_sent: 'Devis envoyé',
  awaiting_client: 'En attente client',
  quote_accepted: 'Devis accepté',
  deposit_pending: 'Acompte en attente',
  ready_for_project: 'Prête pour projet',
  project_created: 'Projet créé',
  cancelled: 'Annulée / Refusée',
};

export const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  created: 'Créée',
  assigned: 'Affectée',
  planned: 'Planifiée',
  awaiting_start: 'En attente de démarrage',
  in_progress: 'En cours',
  submitted_for_verification: 'Soumise pour vérification',
  returned_for_correction: 'Retournée pour correction',
  verified: 'Vérifiée (Team Lead)',
  validated: 'Validée (PM)',
  closed: 'Clôturée',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'À faire',
  in_progress: 'En cours',
  waiting: 'En attente',
  blocked: 'Bloquée',
  completed: 'Terminée',
  pending_validation: 'À vérifier',
  approved: 'Validée',
  rejected: 'À corriger',
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'En attente de vérification',
  verified: 'Vérifié (Team Lead)',
  returned_for_correction: 'Retourné pour correction',
  approved: 'Validé (PM)',
  rejected: 'Refusé',
};

export const CONSTAT_STATUS_LABELS: Record<ConstatStatus, string> = {
  proposed: 'Proposé au PM (attente technicien)',
  assigned: 'Technicien affecté',
  rescheduled: 'Réaffecté / Replanifié',
  completed: 'Compte-rendu terrain soumis',
  validated: 'Validé par le PM',
  cancelled: 'Annulé',
};
