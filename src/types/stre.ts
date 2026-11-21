export type UserRole = 'gerente' | 'jefe' | 'operario';

export type MetricUnit = '%' | 'unidades' | 'moneda';

export type ObjectiveStatus = 'active' | 'at_risk' | 'completed';

export type TaskPriority = 'baja' | 'media' | 'alta';

export type TaskStatus = 'pendiente' | 'en_curso' | 'en_validacion' | 'completado';

export type CommentType = 'comentario' | 'sugerencia' | 'bloqueo';

export type StreView = 'inicio' | 'metas' | 'tareas' | 'equipo' | 'canales';

export type OrgSection = 'hierarchy' | 'structure' | 'departments' | 'matrix';

export type ControlSection = 'dashboard' | 'areas' | 'logs';

export type AIProvider = 'groq' | 'gemini' | 'openai' | 'deepseek';

/** 1. companies */
export interface Company {
  id: string;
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

/** 3. profiles (linked to auth.users + dossier & schedule) */
export interface UserProfile {
  id: string;
  company_id: string;
  department_id: string | null;
  full_name: string;
  email: string;
  employee_code: string;
  job_title: string;
  role: UserRole;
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

/** 8. chat_channels */
export interface ChatChannel {
  id: string;
  company_id: string;
  department_id: string | null;
  name: string;
  description: string;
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
