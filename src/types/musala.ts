// ============================================================================
// MUSALA v1.0 — Domain Types (ICDD.company Operational System)
// Team model: BOTH (primary permanent team + temporary mission teams)
// Reviews model: AFTER_MISSION (client reviews only after validated mission)
// Client portal: Secret token access without traditional account (/musala/client)
// ============================================================================

export type MusalaPermission =
  | 'orders.read'
  | 'orders.create'
  | 'orders.update'
  | 'orders.cancel'
  | 'orders.financials'
  | 'projects.read'
  | 'projects.create'
  | 'projects.update'
  | 'projects.validate'
  | 'workers.read'
  | 'workers.create'
  | 'workers.update'
  | 'trades.manage'
  | 'skills.validate'
  | 'teams.manage'
  | 'assignments.create'
  | 'assignments.update'
  | 'tasks.manage'
  | 'reports.read'
  | 'reports.verify'
  | 'reports.validate'
  | 'reviews.read'
  | 'reviews.moderate'
  | 'client_portal.publish'
  | 'client_portal.manage'
  | 'users.manage'
  | 'roles.manage'
  | 'permissions.manage'
  | 'activity_logs.read';

export interface MusalaUserPermissionsDoc {
  uid: string;
  granted: MusalaPermission[];
  revoked: MusalaPermission[];
  updatedBy: string;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// PERSONNEL & TEAMS (Model BOTH)
// ----------------------------------------------------------------------------
export type WorkerStatus = 'active' | 'on_leave' | 'inactive' | 'suspended';
export type WorkerAvailability = 'available' | 'busy' | 'unavailable' | 'on_leave';
export type SkillLevel = 'junior' | 'intermediaire' | 'senior' | 'expert';

// ----------------------------------------------------------------------------
// MASTER 9 — TRADES REGISTRY (`musala_trades`) & SKILLS LIFECYCLE (`musala_skills`)
// ----------------------------------------------------------------------------
export type TradeStatus = 'active' | 'inactive';
export type TradeApprovalStatus = 'draft' | 'approved' | 'archived';

export interface MusalaTradeHistoryEntry {
  date: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  action: 'created' | 'updated' | 'approved' | 'deactivated' | 'reactivated' | 'archived';
  note?: string;
}

export interface MusalaTrade {
  id: string;
  code: string; // e.g. MET-ELEC
  name: string; // e.g. Électricien
  category: string;
  description: string;
  associatedSkillIds: string[];
  associatedSkills: string[];
  requiredQualifications: string[];
  validationCriteria: string;
  defaultSkillLevel: SkillLevel;
  status: TradeStatus;
  approvalStatus: TradeApprovalStatus;
  approvedByDgUid?: string;
  approvedByDgName?: string;
  approvedAt?: string;
  createdByUid: string;
  createdByName: string;
  updatedByUid?: string;
  updatedByName?: string;
  history?: MusalaTradeHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MusalaSkillDefinition {
  id: string;
  code: string;
  name: string;
  category: string;
  tradeIds: string[];
  description: string;
  requiresExpiration?: boolean;
  defaultValidityMonths?: number;
  status: 'active' | 'inactive';
  createdByUid: string;
  createdByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WorkerSkillStatus =
  | 'declared'
  | 'documented'
  | 'verified'
  | 'validated'
  | 'rejected'
  | 'expired';

export interface SkillValidationHistoryEntry {
  date: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  previousStatus?: WorkerSkillStatus | null;
  newStatus: WorkerSkillStatus;
  reason?: string;
  evidence?: string;
}

export interface WorkerSkillRecord {
  skillId: string;
  skillName: string;
  tradeId?: string;
  level?: SkillLevel;
  status: WorkerSkillStatus;
  evidenceNote?: string;
  evidenceUrl?: string;
  expiresAt?: string; // YYYY-MM-DD optional expiry
  declaredAt: string;
  validatedByUid?: string;
  validatedByName?: string;
  validatedByRole?: string;
  validatedAt?: string;
  rejectionReason?: string;
  validationHistory: SkillValidationHistoryEntry[];
}

export interface WorkerStatusHistoryEntry {
  date: string;
  previousStatus?: WorkerStatus | null;
  newStatus: WorkerStatus;
  authorUid: string;
  authorName: string;
  reason?: string;
}

export interface MusalaTeamHistoryEntry {
  teamId: string;
  teamCode: string;
  teamName: string;
  type: 'permanent' | 'temporary';
  projectId?: string;
  missionCode?: string;
  startDate: string;
  endDate?: string;
  reason?: string;
  status?: 'active' | 'completed' | 'removed';
  assignedByUid?: string;
}

export interface MusalaWorker {
  id: string;
  professionalId: string; // e.g. ICDD-W-0025 (identification only, NEVER for auth)
  userId?: string; // Linked Firebase Auth UID
  fullName: string;
  firstName?: string;
  lastName?: string;
  photoUrl: string;
  photoStoragePath?: string; // Relative object path inside Supabase Storage (e.g. avatars/{uid}/...)
  functionTitle: string; // Official ICDD position — synced with primaryTradeName when structured
  primaryTradeId?: string;
  primaryTradeCode?: string;
  primaryTradeName?: string;
  secondaryTradeIds?: string[];
  secondarySpecialties?: string[];
  specialty: string; // Legacy / official specialty label
  declaredSpecialty?: string; // Self-declared specialty by the worker (distinct from official functionTitle)
  bio?: string; // Professional presentation / description edited by worker
  skills: string[];
  verifiedSkills?: string[]; // Derived ONLY from validated & non-expired skillRecords (or legacy verified entries)
  skillRecords?: WorkerSkillRecord[];
  skillLevel?: SkillLevel;
  qualifications?: string[];
  experienceYears?: number;
  availability?: WorkerAvailability;
  availabilityNote?: string;
  unavailableUntil?: string;
  phone: string;
  email: string;
  address?: string;
  status: WorkerStatus;
  statusHistory?: WorkerStatusHistoryEntry[];
  hireDate: string;
  teamId?: string; // Primary (permanent) team ID
  primaryTeamName?: string;
  primaryTeamLeadName?: string;
  teamHistory?: MusalaTeamHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const OFFICIAL_WORKER_POSITIONS = [
  'Électricien',
  'Technicien frigoriste',
  'Technicien en climatisation',
  'Menuisier',
  'Peintre',
  'Décorateur',
  'Plombier',
  'Staffeur / Plâtrier',
  'Carreleur',
  'Technicien polyvalent',
  'Chef d’équipe',
] as const;

export const DEFAULT_SEED_TRADES: Array<
  Omit<MusalaTrade, 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'>
> = [
  {
    id: 'trade_elec',
    code: 'MET-ELEC',
    name: 'Électricien',
    category: 'Technique',
    description: 'Installations électriques bâtiment, tableaux, éclairage architectural et mise aux normes.',
    associatedSkillIds: ['sk_elec_bt', 'sk_elec_led', 'sk_elec_sec'],
    associatedSkills: ['Câblage BT', 'Éclairage architectural LED', 'Mise à la terre & sécurité'],
    requiredQualifications: ['Habilitation électrique BT'],
    validationCriteria: 'Vérification schéma, test continuité et contrôle conformité par PM.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_froid',
    code: 'MET-FROID',
    name: 'Technicien frigoriste',
    category: 'Technique',
    description: 'Installation et maintenance des systèmes frigorifiques et fluides.',
    associatedSkillIds: ['sk_froid_brasage', 'sk_froid_diag'],
    associatedSkills: ['Brasage cuivre', 'Diagnostic circuit frigorifique', 'Charge fluide'],
    requiredQualifications: ['Attestation manipulation fluides'],
    validationCriteria: 'Contrôle étanchéité azote et relevé de pression validés.',
    defaultSkillLevel: 'senior',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_clim',
    code: 'MET-CLIM',
    name: 'Technicien en climatisation',
    category: 'Technique',
    description: 'Pose et entretien de climatiseurs split, gainables et VRV.',
    associatedSkillIds: ['sk_clim_split', 'sk_clim_vrv'],
    associatedSkills: ['Pose split inverter', 'Gainage VRV', 'Évacuation condensats'],
    requiredQualifications: ['Certificat froid & climatisation'],
    validationCriteria: 'Mise en service mesurée et rapport thermique approuvé.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_menuisier',
    code: 'MET-MENU',
    name: 'Menuisier',
    category: 'Second œuvre',
    description: 'Fabrication et pose de portes, cuisines, placards et agencements bois sur mesure.',
    associatedSkillIds: ['sk_menu_portes', 'sk_menu_cuisine'],
    associatedSkills: ['Pose portes & bâtis', 'Agencement cuisine', 'Finition vernis bois'],
    requiredQualifications: ['CAP/BEP Menuiserie ou expérience validée'],
    validationCriteria: 'Contrôle aplomb, jeux d’ouverture et finition joints.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_peintre',
    code: 'MET-PEINT',
    name: 'Peintre',
    category: 'Finitions & Décoration',
    description: 'Préparation des supports, enduits fins et application peintures décoratives.',
    associatedSkillIds: ['sk_peint_enduit', 'sk_peint_deco'],
    associatedSkills: ['Enduit lissage', 'Peinture décorative', 'Application satin/mat'],
    requiredQualifications: ['Maîtrise préparation supports'],
    validationCriteria: 'Inspection lumière rasante sans trace ni coulure.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_decorateur',
    code: 'MET-DECO',
    name: 'Décorateur',
    category: 'Finitions & Décoration',
    description: 'Habillage mural, boiseries décoratives, revêtements et mise en scène intérieure.',
    associatedSkillIds: ['sk_deco_mural', 'sk_deco_agencement'],
    associatedSkills: ['Habillage mural luxe', 'Pose revêtements décoratifs', 'Lecture plans déco'],
    requiredQualifications: ['Portfolio validé par la direction'],
    validationCriteria: 'Conformité esthétique exacte au cahier de style ICDD.',
    defaultSkillLevel: 'senior',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_plombier',
    code: 'MET-PLOMB',
    name: 'Plombier',
    category: 'Technique',
    description: 'Réseaux alimentation/évacuation sanitaire, robinetterie et étanchéité.',
    associatedSkillIds: ['sk_plomb_san', 'sk_plomb_ppr'],
    associatedSkills: ['Soudure PPR / Multicouche', 'Pose sanitaires', 'Test pression'],
    requiredQualifications: ['Maîtrise réseaux sanitaires'],
    validationCriteria: 'Test mise en pression 24h sans fuite.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_staffeur',
    code: 'MET-STAFF',
    name: 'Staffeur / Plâtrier',
    category: 'Second œuvre',
    description: 'Faux plafonds BA13/staff, corniches, niches lumineuses et cloisons sèches.',
    associatedSkillIds: ['sk_staff_plafond', 'sk_staff_corniche'],
    associatedSkills: ['Faux plafond staff', 'Corniches & gorges LED', 'Cloisonnement BA13'],
    requiredQualifications: ['Spécialisation staff architectural'],
    validationCriteria: 'Contrôle planéité laser et solidité ossature.',
    defaultSkillLevel: 'senior',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_carreleur',
    code: 'MET-CARR',
    name: 'Carreleur',
    category: 'Second œuvre',
    description: 'Pose grand format, marbre, faïence murale et chapes de mise à niveau.',
    associatedSkillIds: ['sk_carr_gf', 'sk_carr_etanch'],
    associatedSkills: ['Pose grand format', 'Étanchéité sous carrelage', 'Jointoiement fin'],
    requiredQualifications: ['Expérience pose grand format'],
    validationCriteria: 'Planéité, alignement joints et pente évacuation contrôlés.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_poly',
    code: 'MET-POLY',
    name: 'Technicien polyvalent',
    category: 'Polyvalent',
    description: 'Interventions multi-corps, constats préparatoires et maintenance finitions.',
    associatedSkillIds: ['sk_poly_constat', 'sk_poly_multi'],
    associatedSkills: ['Prise de cotes constat', 'Petite maintenance multi-corps', 'Reprise finitions'],
    requiredQualifications: ['Polyvalence bâtiment validée'],
    validationCriteria: 'Précision relevés techniques et autonomie chantier.',
    defaultSkillLevel: 'intermediaire',
    status: 'active',
    approvalStatus: 'approved',
  },
  {
    id: 'trade_lead',
    code: 'MET-LEAD',
    name: 'Chef d’équipe',
    category: 'Encadrement',
    description: 'Coordination terrain des équipes, contrôle qualité quotidien et remontée rapports.',
    associatedSkillIds: ['sk_lead_coord', 'sk_lead_qualite'],
    associatedSkills: ['Coordination terrain', 'Contrôle qualité HSE', 'Lecture plans exécution'],
    requiredQualifications: ['Validation Direction Opérationnelle'],
    validationCriteria: 'Tenue délais, sécurité chantier et fiabilité vérification.',
    defaultSkillLevel: 'senior',
    status: 'active',
    approvalStatus: 'approved',
  },
];

export type PositionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface MusalaPositionRequest {
  id: string;
  workerId: string;
  workerUid: string; // Firebase Auth UID of the worker submitting the request
  workerName: string;
  workerProfessionalId: string;
  currentFunctionTitle: string;
  requestedFunctionTitle: string;
  requestedSpecialty?: string;
  reason: string;
  status: PositionRequestStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TeamType = 'permanent' | 'temporary';
export type TeamStatus = 'active' | 'archived';

export interface TeamMemberHistoryEntry {
  date: string;
  workerId: string;
  workerName: string;
  action: 'added' | 'removed' | 'lead_changed';
  authorUid: string;
  authorName: string;
  reason?: string;
}

export interface MusalaTeam {
  id: string;
  teamCode: string; // e.g. ICDD-T-002
  name: string;
  type: TeamType;
  status: TeamStatus;
  leadId: string; // Team Lead UID or worker ID
  leadUid?: string; // Firebase Auth UID of Team Lead
  leadName: string;
  memberIds: string[]; // Worker IDs
  department: string;
  description: string;
  projectId?: string; // Populated for temporary project teams
  startDate?: string;
  endDate?: string;
  assignmentReason?: string;
  memberHistory?: TeamMemberHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// COMMERCIAL ORDERS & SITE VISITS (Constat: Mardi, Jeudi, Samedi)
// ----------------------------------------------------------------------------
export type MusalaOrderStatus =
  | 'new_request'
  | 'info_incomplete'
  | 'constat_to_schedule'
  | 'constat_scheduled'
  | 'constat_completed'
  | 'quote_preparing'
  | 'quote_sent'
  | 'awaiting_client'
  | 'quote_accepted'
  | 'deposit_pending'
  | 'ready_for_project'
  | 'project_created'
  | 'cancelled';

export type PreferredContactChannel = 'whatsapp' | 'phone' | 'email' | 'other';

export interface ConstatAppointment {
  id: string;
  date: string; // YYYY-MM-DD (must be Tuesday, Thursday, or Saturday)
  dayLabel: 'Mardi' | 'Jeudi' | 'Samedi';
  timeSlot: string;
  workerId?: string;
  workerProfessionalId?: string;
  workerName?: string;
  status: 'proposed' | 'confirmed' | 'completed' | 'rescheduled' | 'cancelled';
  measurements?: string;
  observations?: string;
  notes?: string;
  updatedAt: string;
}

export interface MusalaStaffDirectoryEntry {
  uid: string;
  displayName: string;
  role: 'admin' | 'dg' | 'project_manager' | 'customer_manager' | 'team_lead' | 'worker' | 'client';
  status: 'active' | 'inactive' | 'suspended';
  workerId: string | null;
  updatedAt?: unknown;
}

export type ConstatStatus =
  | 'proposed'
  | 'assigned'
  | 'rescheduled'
  | 'completed'
  | 'validated'
  | 'cancelled';

export interface ConstatAssignmentHistoryEntry {
  date: string;
  workerId: string;
  workerProfessionalId?: string;
  workerUid: string;
  workerName: string;
  assignedByUid: string;
  assignedByName: string;
  reason?: string;
}

/**
 * Decision D1 isolated technical site-visit record (`musala_constats`).
 * Strictly separated from `musala_orders` commercial/financial/PII data so field
 * technicians only see technical instructions, site location, and schedule.
 */
export interface MusalaConstat {
  id: string;
  constatCode: string; // e.g. ICDD-V-2026-001
  orderId: string;
  orderCode: string;
  siteLocation: string;
  serviceType: string;
  category: string;
  technicalBrief: string;
  proposedDate: string; // YYYY-MM-DD (Mardi, Jeudi, Samedi)
  dayLabel: 'Mardi' | 'Jeudi' | 'Samedi';
  timeSlot: string;
  proposedByUid: string;
  proposedByName: string;
  assignedWorkerId?: string;
  assignedWorkerProfessionalId?: string;
  assignedWorkerUid?: string;
  assignedWorkerName?: string;
  assignedByUid?: string;
  assignedByName?: string;
  assignedAt?: string;
  assignmentHistory?: ConstatAssignmentHistoryEntry[];
  requiredTradeId?: string;
  requiredTradeName?: string;
  requiredSkills?: string[];
  selectionJustification?: string;
  matchingScore?: number;
  conflictOverrideReason?: string;
  status: ConstatStatus;
  measurements?: string;
  observations?: string;
  mediaUrls?: string[];
  completedAt?: string;
  completedByUid?: string;
  validatedByUid?: string;
  validatedByName?: string;
  validatedAt?: string;
  validationNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MusalaOrderPaymentEntry {
  id: string;
  date: string;
  amount: number;
  currency: string;
  method?: string;
  reference?: string;
  recordedByUid?: string;
  recordedByName?: string;
  note?: string;
}

export interface MusalaOrder {
  id: string;
  orderCode: string; // e.g. ICDD-C-2026-015
  // Client info
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  clientAddress?: string;
  siteLocation: string;
  preferredContact: PreferredContactChannel;
  // Request info
  serviceType: string;
  category: string;
  description: string;
  additionalNotes?: string;
  mediaUrls?: string[];
  receivedDate: string;
  ownerUid: string; // Customer Manager UID
  ownerName: string;
  // Commercial / financial info (protected)
  quoteReference?: string;
  estimatedAmount?: number;
  acceptedAmount?: number;
  depositAmount?: number;
  depositPaid?: boolean;
  depositRequiredPercent?: number;
  quoteAccepted?: boolean;
  constatValidated?: boolean;
  paymentHistory?: MusalaOrderPaymentEntry[];
  currency?: string;
  status: MusalaOrderStatus;
  // Site visit (constat)
  constatAppointments?: ConstatAppointment[];
  // Conversion trace
  convertedProjectId?: string;
  convertedProjectCode?: string;
  convertedByUid?: string;
  convertedByName?: string;
  convertedAt?: string;
  conversionReason?: string;
  conversionDerogation?: boolean;
  conversionRuleApplied?: 'manual_pm_only' | 'deposit_required_manual';
  conversionRequiredDepositPercent?: number;
  conversionRequiredDepositAmount?: number;
  conversionRecordedPaymentTotal?: number;
  // Active client portal access reference (never stores plaintext secret)
  activeAccessTokenHash?: string | null;
  accessIssuedAt?: string;
  accessExpiresAt?: string | null;
  accessRevokedAt?: string | null;
  // Transfer trace from ICDD.company commercial intake
  sourceDirectOrderId?: string;
  sourceQuoteId?: string;
  archived?: boolean;
  // PM-authorized deletion workflow for orders created by Commercial
  deletionRequested?: boolean;
  deletionRequestedAt?: string;
  deletionRequestedByUid?: string;
  deletionRequestedByName?: string;
  deletionReason?: string;
  deletionAuthorizedByPm?: boolean;
  deletionAuthorizedByUid?: string;
  deletionAuthorizedByName?: string;
  deletionAuthorizedAt?: string;
  deletionRejectionNote?: string;
  // Exchange log
  exchangeHistory?: { date: string; author: string; note: string }[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// PROJECTS & STAGES (completed_internal vs published_to_client)
// ----------------------------------------------------------------------------
export type ProjectStatus = 'planning' | 'prep' | 'in_progress' | 'inspection' | 'completed' | 'delayed' | 'archived';
export type ProjectPriority = 'normal' | 'high' | 'urgent';

export type StageInternalStatus = 'pending' | 'in_progress' | 'completed_internal' | 'completed';

export interface MusalaStage {
  id: string;
  order: number;
  name: string;
  description: string;
  status: StageInternalStatus;
  publishedToClient?: boolean; // Explicit separation: internal completion != client visibility
  publishedAt?: string;
  publishedBy?: string;
  clientNote?: string;
  dueDate: string;
}

export interface MusalaProject {
  id: string;
  projectCode?: string; // e.g. ICDD-P-2026-008
  name: string;
  description: string;
  clientId: string;
  clientName: string;
  location: string;
  serviceType: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  targetEndDate: string;
  managerId: string; // Project Manager UID
  managerName: string;
  mentorUid?: string; // Assigned mentor responsible for attending client rendez-vous
  mentorWorkerId?: string;
  mentorName?: string;
  mentorPhone?: string;
  appointmentDate?: string;
  appointmentTimeSlot?: string;
  teamIds: string[];
  assignedUids?: string[]; // Bounded helper for quick membership checks
  stages: MusalaStage[];
  activeStageId: string;
  progressPercentage: number;
  sourceQuoteId?: string;
  sourceDirectOrderId?: string;
  sourceOrderId?: string;
  sourceOrderCode?: string;
  quoteReference?: string;
  depositRequiredPercent?: number;
  depositTerms?: string;
  deliveryInfo?: { location: string; targetDate: string; notes?: string };
  clientMessages?: PublishedClientMessage[];
  mediaUrls?: string[];
  constatSummary?: {
    constatId?: string;
    date: string;
    dayLabel?: string;
    workerName?: string;
    measurements?: string;
    observations?: string;
    validated?: boolean;
  };
  commercialReadiness?: {
    constatCompleted: boolean;
    quoteAccepted: boolean;
    depositPaid: boolean;
  };
  conversionMeta?: {
    convertedAt: string;
    convertedByUid: string;
    convertedByName: string;
    conversionReason: string;
    ruleApplied: 'manual_pm_only' | 'deposit_required_manual';
    derogationUsed: boolean;
    requiredDepositPercent?: number;
  };
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// MISSIONS & ASSIGNMENTS (ICDD-M-XXXX)
// ----------------------------------------------------------------------------
export type MissionStatus =
  | 'created'
  | 'assigned'
  | 'planned'
  | 'awaiting_start'
  | 'in_progress'
  | 'submitted_for_verification'
  | 'returned_for_correction'
  | 'verified'
  | 'validated'
  | 'closed';

export interface MusalaAssignmentHistoryEntry {
  date: string;
  workerId: string;
  workerProfessionalId?: string;
  workerUid: string;
  workerName: string;
  temporaryTeamId?: string;
  assignedByUid: string;
  assignedByName: string;
  reason?: string;
}

export interface MusalaAssignment {
  id: string;
  missionCode: string; // e.g. ICDD-M-1042
  title: string;
  description: string;
  instructions?: string;
  projectId: string;
  projectCode?: string;
  projectName?: string;
  stageId?: string;
  orderId?: string;
  orderCode?: string;
  // Worker identification
  workerId: string; // MusalaWorker doc ID
  workerProfessionalId: string; // e.g. ICDD-W-0025
  workerName: string;
  workerPhotoUrl?: string;
  userId: string; // Assigned Firebase Auth UID (if linked)
  role: 'project_manager' | 'team_lead' | 'worker';
  // Temporary team context (Model BOTH)
  temporaryTeamId?: string;
  temporaryTeamName?: string;
  teamLeadUid?: string;
  teamLeadName?: string;
  // Matching & required qualifications trace
  requiredTradeId?: string;
  requiredTradeName?: string;
  requiredSkills?: string[];
  selectionJustification?: string;
  matchingScore?: number;
  conflictOverrideReason?: string;
  // Schedule & lifecycle
  startDate: string;
  dueDate: string;
  estimatedDuration?: string;
  status: MissionStatus;
  eligibleForClientReview?: boolean; // True only after 'validated' / 'closed'
  assignmentHistory?: MusalaAssignmentHistoryEntry[];
  assignedAt?: unknown;
  assignedBy: string;
  assignedByName?: string;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// MASTER 9 — MATCHING ENGINE & CONFLICT DETECTION TYPES
// ----------------------------------------------------------------------------
export type WorkerEligibilityBlockingCode =
  | 'worker_inactive'
  | 'missing_auth_uid'
  | 'worker_unavailable'
  | 'missing_required_skill'
  | 'expired_required_skill'
  | 'rejected_required_skill'
  | 'constat_slot_conflict'
  | 'mission_schedule_conflict';

export interface MatchingRequestCriteria {
  operationType: 'constat' | 'mission';
  targetDate?: string; // YYYY-MM-DD (for constat or single-day mission)
  startDate?: string; // YYYY-MM-DD (for mission range)
  endDate?: string; // YYYY-MM-DD (for mission range)
  timeSlot?: string;
  serviceType?: string;
  requiredTradeId?: string;
  requiredTradeName?: string;
  requiredSkills?: string[];
  preferredTeamId?: string;
  preferredTemporaryTeamId?: string;
  requireLinkedUid?: boolean;
  ignoreConstatId?: string;
  ignoreAssignmentId?: string;
  todayIso?: string;
}

export interface WorkerMatchingEvaluation {
  workerId: string;
  workerProfessionalId: string;
  workerName: string;
  userId?: string;
  functionTitle: string;
  primaryTradeId?: string;
  availability: WorkerAvailability;
  status: WorkerStatus;
  eligible: boolean;
  canOverrideWithJustification: boolean;
  score: number;
  blockingReasons: { code: WorkerEligibilityBlockingCode; message: string }[];
  warnings: string[];
  justifications: string[];
  matchedValidatedSkills: string[];
  missingOrInvalidSkills: string[];
  activeMissionCount: number;
  activeConstatCount: number;
}

// ----------------------------------------------------------------------------
// TASKS
// ----------------------------------------------------------------------------
export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'waiting'
  | 'blocked'
  | 'completed'
  | 'pending_validation'
  | 'approved'
  | 'rejected';

export interface MusalaTask {
  id: string;
  title: string;
  description: string;
  instructions?: string;
  projectId: string;
  missionId?: string;
  missionCode?: string;
  stageId: string;
  assigneeId: string; // Worker ID
  assigneeUid?: string; // Firebase Auth UID of worker
  assigneeProfessionalId?: string;
  assigneeName: string;
  managerUid?: string;
  teamLeadUid?: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  startDate?: string;
  dueDate: string;
  status: TaskStatus;
  blockerReason?: string;
  attachments?: string[];
  comments?: { authorUid?: string; authorName: string; text: string; timestamp: string }[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// PROGRESS REPORTS (Distinct Team Lead verify vs PM validate)
// ----------------------------------------------------------------------------
export type ReportStatus =
  | 'pending'
  | 'verified'
  | 'returned_for_correction'
  | 'approved'
  | 'rejected';

export interface MusalaProgressReport {
  id: string;
  projectId: string;
  projectName?: string;
  missionId?: string;
  missionCode?: string;
  taskId?: string;
  workerId: string;
  workerUid: string; // Author Firebase Auth UID (cannot self-verify/self-approve)
  workerProfessionalId?: string;
  workerName: string;
  teamLeadUid?: string; // Scopes Team Lead verification/read access in firestore.rules
  reportDate?: string;
  text: string;
  tasksCompleted?: string;
  hoursSpent?: number;
  materialsUsed?: string;
  beforeMediaUrls?: string[];
  afterMediaUrls?: string[];
  mediaUrls: string[];
  progressPercentage: number;
  issuesReported?: string;
  observations?: string;
  status: ReportStatus;
  submittedAt?: unknown;
  // Step 1: Team Lead verification
  verifierUid?: string;
  verifierName?: string;
  verificationNotes?: string;
  verifiedAt?: unknown;
  // Step 2: Project Manager final technical validation
  validatorId?: string;
  validatorName?: string;
  validationNotes?: string;
  validatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// AFTER_MISSION WORKER REVIEWS
// ----------------------------------------------------------------------------
export interface MusalaWorkerReview {
  id: string; // Deterministic for client reviews: `${missionId}_${workerId}` to prevent duplicates
  reviewType: 'client' | 'internal';
  orderId?: string;
  orderCode?: string;
  projectId: string;
  missionId: string;
  missionCode: string;
  workerId: string;
  workerProfessionalId: string;
  workerName: string;
  accessTokenHash?: string; // Proves authorized client portal session
  reviewerUid?: string;
  reviewerName?: string;
  reviewerRole?: string;
  ratings: {
    overall: number; // 1..5
    quality: number;
    professionalism: number;
    punctuality: number;
    communication: number;
    compliance: number;
  };
  comment?: string;
  moderated?: boolean;
  moderationStatus?: 'visible' | 'hidden' | 'flagged';
  moderationNote?: string;
  createdAt?: unknown;
}

// ----------------------------------------------------------------------------
// MEDIA, CLIENT PORTAL ACCESS & PUBLISHED PROJECTION
// ----------------------------------------------------------------------------
export interface MusalaProjectMedia {
  id: string;
  projectId: string;
  url: string;
  storageBucket?: string;
  storagePath?: string;
  title: string;
  visibility: 'internal' | 'worker_authorized' | 'client_approved' | 'private';
  category: 'internal' | 'client_approved';
  uploadedBy: string;
  approvedBy?: string;
  createdAt?: unknown;
}

export interface MusalaClientAccess {
  id: string; // SHA-256 hash of secret access token
  orderId: string;
  orderCode: string;
  projectId?: string | null;
  clientName: string;
  active: boolean;
  expiresAt?: string | null; // ISO timestamp string for UI display
  expiresAtTs?: unknown | null; // Firestore Timestamp for server-side request.time check
  issuedByUid: string;
  issuedByName: string;
  issuedAt?: unknown;
  revokedAt?: string | null;
  revokedByUid?: string | null;
}

export interface PublishedClientMessage {
  id: string;
  date: string;
  author: string;
  title: string;
  body: string;
  type: 'update' | 'planning' | 'attention' | 'constat';
}

export interface EligibleReviewTarget {
  missionId: string;
  missionCode: string;
  missionTitle: string;
  workerId: string;
  workerProfessionalId: string;
  workerName: string;
  workerPhotoUrl?: string;
  workerRole: string;
}

export interface MusalaClientView {
  id: string; // Same SHA-256 hash as MusalaClientAccess so unauthenticated get requires secret token
  active: boolean;
  expiresAt?: string | null;
  expiresAtTs?: unknown | null;
  orderId: string;
  orderCode: string;
  projectId?: string | null;
  projectCode?: string | null;
  clientId?: string;
  clientName: string;
  orderStatus: MusalaOrderStatus;
  serviceType: string;
  siteLocation: string;
  projectName: string;
  status: ProjectStatus | 'order_only';
  activeStageName: string;
  progressPercentage: number;
  constatSummary?: {
    date: string;
    dayLabel: string;
    timeSlot: string;
    status: string;
    workerName?: string;
  } | null;
  authorizedFinancials?: {
    showToClient: boolean;
    quoteReference?: string;
    acceptedAmount?: number;
    depositAmount?: number;
    depositRequiredPercent?: number;
    remainingAmount?: number;
    depositPaid?: boolean;
    currency?: string;
    paymentsSummary?: {
      id: string;
      date: string;
      amount: number;
      currency: string;
      method?: string;
    }[];
  };
  stagesSummary: {
    id: string;
    name: string;
    status: string;
    order: number;
    clientNote?: string;
    publishedAt?: string;
  }[];
  approvedMediaUrls: { url: string; title: string; date: string }[];
  sharedDocuments?: { url: string; title: string; date: string }[];
  messages: PublishedClientMessage[];
  deliveryInfo: { location: string; targetDate: string; notes?: string };
  visibleWorkers: { name: string; photoUrl: string; role: string; responsibility: string }[];
  eligibleReviews: EligibleReviewTarget[];
  submittedReviewKeys?: string[]; // `${missionId}_${workerId}`
  updatedAt?: unknown;
}

export type MusalaTeamRequestType = 'help_resource' | 'add_worker' | 'replace_worker';
export type MusalaTeamRequestStatus = 'pending' | 'approved' | 'rejected';

export interface MusalaTeamRequest {
  id: string;
  type: MusalaTeamRequestType;
  projectId: string;
  projectCode?: string;
  projectName: string;
  teamId?: string;
  teamName?: string;
  requestedByUid: string;
  requestedByName: string;
  suggestedWorkerId?: string;
  suggestedWorkerName?: string;
  suggestedWorkerCode?: string;
  targetWorkerId?: string;
  targetWorkerName?: string;
  reason: string;
  urgency: 'normal' | 'high' | 'urgent';
  status: MusalaTeamRequestStatus;
  pmNote?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MusalaNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  read: boolean;
  type: 'task' | 'report' | 'project' | 'validation' | 'order' | 'mission' | 'review' | 'constat' | 'team_request' | 'general';
  createdAt?: unknown;
}

export interface MusalaActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  beforeSummary?: string;
  afterSummary?: string;
  result?: 'success' | 'error';
  createdAt?: unknown;
}

export interface SecondaryAdminDoc {
  uid: string;
  email?: string;
  displayName?: string;
  role: 'owner' | 'dg' | 'admin';
  active: boolean;
  updatedAt?: unknown;
}

export interface MusalaSettings {
  orgName: string;
  orgPhone: string;
  orgEmail: string;
  orgCity: string;
  constatDays: ('Mardi' | 'Jeudi' | 'Samedi' | 'Lundi' | 'Mercredi' | 'Vendredi')[];
  defaultClientTokenDays: number;
  orderToProjectRule: 'manual_pm_only' | 'deposit_required_manual';
  defaultDepositPercent?: number;
  idPrefixes: {
    worker: string;
    team: string;
    order: string;
    project: string;
    mission: string;
    quote: string;
  };
  notificationsEnabled: boolean;
  autoPublishWarning: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

// ----------------------------------------------------------------------------
// CAISSE & DEVISES (Project Manager Cash Register & Multi-Currency Config)
// ----------------------------------------------------------------------------
export type MusalaCashEntryType = 'in' | 'out';

export type MusalaCashPaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer' | 'check' | 'other';

export interface MusalaCurrencyDef {
  code: string; // e.g. 'USD', 'CDF', 'EUR'
  label: string; // e.g. 'Dollar américain', 'Franc congolais'
  symbol: string; // e.g. '$', 'FC', '€'
  /** Units of this currency equal to 1 unit of baseCurrency (e.g. USD=1, CDF=2850). */
  ratePerBase: number;
  isBase?: boolean;
}

export interface MusalaCashConfig {
  baseCurrency: string; // default 'USD'
  currencies: MusalaCurrencyDef[];
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

export interface MusalaCashEntry {
  id: string;
  entryCode: string; // e.g. ICDD-CS-2026-001
  type: MusalaCashEntryType;
  amount: number;
  currency: string;
  /** Equivalent amount converted into baseCurrency (usually USD) at entry time. */
  baseAmount: number;
  baseCurrency: string;
  ratePerBaseUsed: number;
  category: string; // e.g. 'Acompte client', 'Solde chantier', 'Matériaux', 'Transport'
  paymentMethod: MusalaCashPaymentMethod;
  date: string; // YYYY-MM-DD
  counterparty?: string; // Client / supplier / recipient
  note: string;
  orderId?: string;
  orderCode?: string;
  projectId?: string;
  projectCode?: string;
  authorUid: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
