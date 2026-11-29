export type WorkerStatus = 'active' | 'on_leave' | 'inactive';

export interface MusalaWorker {
  id: string;
  userId?: string; // Linked Firebase Auth UID if user account exists
  fullName: string;
  photoUrl: string;
  functionTitle: string; // e.g. "Maître Peintre", "Chef de Chantier", "Menuisier Ébéniste"
  specialty: string;
  skills: string[];
  phone: string;
  email: string;
  address?: string;
  status: WorkerStatus;
  hireDate: string;
  teamId?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface MusalaTeam {
  id: string;
  name: string;
  leadId: string; // Team Lead UID or worker ID
  leadName: string;
  memberIds: string[]; // Worker IDs
  department: string;
  description: string;
  createdAt?: any;
}

export type ProjectStatus = 'planning' | 'prep' | 'in_progress' | 'inspection' | 'completed' | 'archived';
export type ProjectPriority = 'normal' | 'high' | 'urgent';

export interface MusalaStage {
  id: string;
  order: number;
  name: string;
  description: string;
  status: 'pending' | 'in_progress' | 'completed';
  dueDate: string;
}

export interface MusalaProject {
  id: string;
  name: string;
  description: string;
  clientId: string; // User UID of client
  clientName: string;
  location: string;
  serviceType: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  targetEndDate: string;
  managerId: string; // Project Manager UID
  managerName: string;
  teamIds: string[];
  stages: MusalaStage[];
  activeStageId: string;
  progressPercentage: number;
  sourceQuoteId?: string;
  sourceOrderId?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface MusalaAssignment {
  id: string;
  projectId: string;
  userId: string; // Assigned user UID (PM, Team Lead, or Worker)
  role: 'project_manager' | 'team_lead' | 'worker';
  assignedAt?: any;
  assignedBy: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'pending_validation' | 'approved' | 'rejected';

export interface MusalaTask {
  id: string;
  title: string;
  description: string;
  projectId: string;
  stageId: string;
  assigneeId: string; // Worker ID or User UID
  assigneeName: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  dueDate: string;
  status: TaskStatus;
  attachments?: string[];
  comments?: { authorName: string; text: string; timestamp: any }[];
  createdAt?: any;
  updatedAt?: any;
}

export interface MusalaProgressReport {
  id: string;
  projectId: string;
  taskId?: string;
  workerId: string;
  workerName: string;
  text: string;
  mediaUrls: string[];
  progressPercentage: number;
  issuesReported?: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt?: any;
  validatorId?: string;
  validationNotes?: string;
  validatedAt?: any;
}

export interface MusalaProjectMedia {
  id: string;
  projectId: string;
  url: string;
  title: string;
  category: 'internal' | 'client_approved';
  uploadedBy: string;
  approvedBy?: string;
  createdAt?: any;
}

export interface MusalaClientView {
  id: string; // Same as projectId
  projectId: string;
  clientId: string;
  projectName: string;
  status: ProjectStatus;
  activeStageName: string;
  progressPercentage: number;
  stagesSummary: { name: string; status: string; order: number }[];
  approvedMediaUrls: { url: string; title: string; date: string }[];
  deliveryInfo: { location: string; targetDate: string; notes?: string };
  visibleWorkers: { name: string; photoUrl: string; role: string; responsibility: string }[];
  updatedAt?: any;
}

export interface MusalaNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  read: boolean;
  type: 'task' | 'report' | 'project' | 'validation' | 'general';
  createdAt?: any;
}

export interface MusalaActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt?: any;
}
