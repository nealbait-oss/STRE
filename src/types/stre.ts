export type UserRole = 'gerente' | 'jefe' | 'operario';

export type RoleBaseType = 'gerente' | 'jefe' | 'operario' | 'custom';

export interface RolePermissions {
  manage_company: boolean;
  manage_roles: boolean;
  delegate_gerencia: boolean;
  manage_team: boolean;
  assign_roles: boolean;
  manage_objectives: boolean;
  assign_tasks: boolean;
  approve_tasks: boolean;
  manage_channels: boolean;
  view_all_kpis: boolean;
  view_activity: boolean;
}

export interface CompanyRole {
  id: string;
  company_id: string;
  name: string;
  base_type: RoleBaseType;
  is_default: boolean;
  hierarchy_level: number;
  rank_order: number;
  manageable_role_ids: string[];
  has_explicit_manageable_scope?: boolean;
  permissions: RolePermissions;
  created_at: string;
}

export type MetricUnit = '%' | 'unidades' | 'moneda';

export type ObjectiveStatus = 'active' | 'at_risk' | 'completed';

export type TaskPriority = 'baja' | 'media' | 'alta';

export type TaskStatus = 'pendiente' | 'en_curso' | 'en_validacion' | 'completado';

export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export type CommentType = 'comentario' | 'sugerencia' | 'bloqueo';

export type StreView = 'inicio' | 'metas' | 'tareas' | 'equipo' | 'canales' | 'perfil';

export type OrgSection = 'hierarchy' | 'structure' | 'departments' | 'attendance';

export type ControlSection = 'dashboard' | 'logs';

export type AIProvider = 'groq' | 'gemini' | 'openai' | 'deepseek';

/** 1. companies */
export interface Company {
  id: string;
  owner_id: string | null;
  name: string;
  sector: string;
  mission: string;
  vision: string;
  created_at: string;
}

/** 2. departments */
export interface Department {
  id: string;
  company_id: string;
  name: string;
  description: string;
  created_at: string;
}

/** 3. profiles (linked to auth.users + role_id + dossier & schedule) */
export interface UserProfile {
  id: string;
  company_id: string;
  department_id: string | null;
  full_name: string;
  email: string;
  employee_code: string;
  job_title: string;
  role: UserRole;
  role_id: string | null;
  reports_to: string | null;
  responsibilities: string[];
  phone: string;
  emergency_contact: string;
  document_id: string;
  hire_date: string | null;
  skills: string[];
  manager_notes: string;
  work_days: string[];
  shift_start: string; // 'HH:MM'
  shift_end: string; // 'HH:MM'
  avatar_url: string;
  is_active: boolean;
  created_at: string;
}

/** 4. objectives */
export interface Objective {
  id: string;
  company_id: string;
  department_id: string | null;
  owner_id: string | null;
  title: string;
  description: string;
  metric_unit: MetricUnit;
  target_value: number;
  current_value: number;
  deadline: string; // YYYY-MM-DD
  status: ObjectiveStatus;
  created_at: string;
}

/** 5. tasks */
export interface Task {
  id: string;
  company_id: string;
  objective_id: string | null;
  department_id: string | null;
  assigned_to: string | null;
  created_by: string | null;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  requires_approval: boolean;
  approved_by: string | null;
  approved_at: string | null;
  submitted_for_validation_at: string | null;
  rejection_count: number;
  due_date: string; // YYYY-MM-DD
  due_time?: string | null; // HH:MM
  recurrence_rule?: TaskRecurrence;
  parent_recurring_id?: string | null;
  sla_hours?: number;
  completed_at: string | null;
  created_at: string;
}

/** 5B. task_checklists */
export interface TaskChecklistItem {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  is_required: boolean;
  position: number;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
}

/** 6. task_evidences */
export interface TaskEvidence {
  id: string;
  task_id: string;
  uploaded_by: string;
  image_url: string;
  note: string;
  created_at: string;
}

/** 7. task_comments */
export interface TaskComment {
  id: string;
  task_id: string;
  author_id: string;
  type: CommentType;
  content: string;
  created_at: string;
}

export type ChatChannelType = 'messages' | 'announcements';

/** 8. chat_channels */
export interface ChatChannel {
  id: string;
  company_id: string;
  department_id: string | null;
  name: string;
  description: string;
  channel_type: ChatChannelType;
  allowed_posters: string[];
  created_by: string | null;
  created_at: string;
}

/** 9. chat_channel_members */
export interface ChatChannelMember {
  channel_id: string;
  user_id: string;
  added_by: string | null;
  joined_at: string;
}

/** 10. chat_messages */
export interface ChatMessage {
  id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  attachment_url: string | null;
  linked_task_id: string | null;
  created_at: string;
}

/** 11. audit_logs */
export interface AuditLog {
  id: string;
  company_id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
}

/** 12. attendance_logs */
export interface AttendanceLog {
  id: string;
  company_id: string;
  user_id: string;
  work_date: string; // YYYY-MM-DD
  check_in_at: string;
  check_out_at: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  late_minutes: number;
  worked_minutes: number | null;
  device_info: string;
  notes: string;
  auto_closed?: boolean;
  created_at: string;
}

/** Alertas de vencimiento y SLA */
export interface SlaAlert {
  id: string;
  kind: 'due_soon' | 'stalled_validation' | 'missing_checkin';
  severity: 'warn' | 'danger';
  title: string;
  subtitle: string;
  taskId?: string;
  userId?: string;
}

/** Structured AI Contracts */
export interface AISuggestedTask {
  title: string;
  description: string;
  assigned_to: string | null;
  department_id: string | null;
  priority: TaskPriority;
  requires_approval: boolean;
  due_date: string;
  selected?: boolean;
}

export interface AIOperationalBreakdown {
  rationale: string;
  tasks: AISuggestedTask[];
}

export interface AIBottleneckFinding {
  entity_label: string;
  objective_id: string | null;
  department_id: string | null;
  severity: 'ok' | 'at_risk' | 'critical';
  issue: string;
  recommended_action: string;
  suggested_owner_id: string | null;
}

export interface AIControlDiagnosis {
  generated_at: string;
  overall_health: 'estable' | 'atencion' | 'critico';
  executive_summary: [string, string, string];
  operator_insights: string[];
  findings: AIBottleneckFinding[];
}

export interface AIConfig {
  provider: AIProvider;
  apiKey: string;
  model: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'neutral' | 'ok' | 'risk' | 'danger';
}

export interface DesktopWindowBridge {
  isElectron: boolean;
  platform: string;
  windowMinimize: () => void;
  windowToggleMaximize: () => void;
  windowClose: () => void;
  minimize: () => void;
  toggleMaximize: () => void;
  close: () => void;
  isMaximized: () => Promise<boolean>;
  onMaximizedChange: (cb: (isMax: boolean) => void) => () => void;
  notify?: (title: string, body: string) => void;
}

declare global {
  interface Window {
    electronAPI?: DesktopWindowBridge;
    streDesktop?: DesktopWindowBridge;
    __TAURI__?: {
      window?: {
        getCurrentWindow?: () => {
          minimize: () => Promise<void>;
          toggleMaximize: () => Promise<void>;
          close: () => Promise<void>;
          isMaximized: () => Promise<boolean>;
        };
      };
      core?: {
        invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    };
  }
}
