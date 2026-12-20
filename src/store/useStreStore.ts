import { create } from 'zustand';
import { RealtimeChannel, Session } from '@supabase/supabase-js';
import {
  AIBottleneckFinding,
  AIConfig,
  AIControlDiagnosis,
  AISuggestedTask,
  AuditLog,
  AttendanceLog,
  ChatChannel,
  ChatChannelMember,
  ChatChannelType,
  ChatMessage,
  CommentType,
  Company,
  CompanyRole,
  ControlSection,
  Department,
  MetricUnit,
  Objective,
  ObjectiveStatus,
  OrgSection,
  RolePermissions,
  StreView,
  Task,
  TaskChecklistItem,
  TaskComment,
  TaskEvidence,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  ToastMessage,
  UserProfile,
} from '../types/stre';
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from '../services/supabaseClient';
import { authService } from '../services/authService';
import {
  getDirectSupervisor,
  teamService,
} from '../services/teamService';
import {
  canUserCreateObjective,
  canUserEditObjective,
  deriveObjectivesWithLiveRisk,
  objectivesService,
} from '../services/objectivesService';
import {
  canUserApproveTask,
  canUserManageTask,
  normalizeTaskRow,
  tasksService,
} from '../services/tasksService';
import { evidenceService } from '../services/evidenceService';
import {
  canManageAnnouncementPosters,
  canUserPostInChannel,
  chatService,
} from '../services/chatService';
import {
  aiService,
  getAIConfig,
  saveRuntimeAIConfig,
} from '../services/aiService';
import { attendanceService, getOpenShiftToday } from '../services/attendanceService';
import {
  canManageRole,
  canManageTargetMember,
  canReorderRole,
  canToggleRolePermission,
  DEFAULT_ROLE_PERMISSIONS,
  getAssignableRolesForActor,
  getLowerRankedRoles,
  getRoleRankOrder,
  isCompanyOwner,
  PERMISSION_KEYS,
  resolveUserPermissions,
  rolesService,
  sortCompanyRolesByRank,
} from '../services/rolesService';
import {
  enqueueOfflineAction,
  getPendingOfflineCount,
  isNetworkOfflineError,
  listPendingOfflineActions,
  removeOfflineAction,
} from '../services/offlineQueueService';

export type AuthStatus =
  | 'loading'
  | 'unconfigured'
  | 'unauthenticated'
  | 'needs_onboarding'
  | 'authenticated';

function makeToastId(): string {
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

let activeChannel: RealtimeChannel | null = null;
let reloadTimer: number | null = null;

interface StreStore {
  // Auth & Connection State
  authStatus: AuthStatus;
  userId: string | null;
  userEmail: string | null;
  currentProfile: UserProfile | null;
  onlineUserIds: string[];
  realtimeConnected: boolean;
  loadingData: boolean;

  // Real PostgreSQL Workspace Entities
  company: Company | null;
  departments: Department[];
  companyRoles: CompanyRole[];
  profiles: UserProfile[];
  objectives: Objective[];
  tasks: Task[];
  taskChecklists: TaskChecklistItem[];
  taskEvidences: TaskEvidence[];
  taskComments: TaskComment[];
  chatChannels: ChatChannel[];
  chatMembers: ChatChannelMember[];
  chatMessages: ChatMessage[];
  auditLogs: AuditLog[];
  attendanceLogs: AttendanceLog[];

  // UI Navigation State
  activeView: StreView;
  sidebarCollapsed: boolean;
  planningStatusFilter: 'all' | ObjectiveStatus;
  orgSection: OrgSection;
  directionViewMode: 'table' | 'kanban';
  directionQuickFilter: 'all' | 'en_validacion' | 'vencidas' | 'mias';
  selectedObjectiveFilter: string | null;
  focusedTaskId: string | null;
  evidenceModalTaskId: string | null;
  controlSection: ControlSection;
  lastDiagnosis: AIControlDiagnosis | null;

  // Chat UI State
  activeChannelId: string | null;
  unreadByChannel: Record<string, number>;

  // AI Config (env or user override)
  aiConfig: AIConfig;

  // User Preferences (Theme & Notifications)
  themeMode: 'light' | 'dark';
  notificationsEnabled: boolean;

  // Offline Queue & Global Command Palette (Ctrl + K)
  isOnline: boolean;
  pendingOfflineCount: number;
  syncingOffline: boolean;
  commandPaletteOpen: boolean;

  // Ephemeral feedback
  toasts: ToastMessage[];

  // Auth & Lifecycle Actions
  initializeAuth: () => Promise<void>;
  handleSessionChange: (session: Session | null) => Promise<void>;
  refreshWorkspaceData: () => Promise<void>;
  signOut: () => Promise<void>;

  // UI Actions
  setActiveView: (view: StreView) => void;
  toggleSidebar: () => void;
  setPlanningStatusFilter: (status: 'all' | ObjectiveStatus) => void;
  setOrgSection: (section: OrgSection) => void;
  setDirectionViewMode: (mode: 'table' | 'kanban') => void;
  setDirectionQuickFilter: (f: 'all' | 'en_validacion' | 'vencidas' | 'mias') => void;
  navigateToDirectionForObjective: (objectiveId: string) => void;
  navigateToTask: (taskId: string) => void;
  setFocusedTaskId: (taskId: string | null) => void;
  openEvidenceModal: (taskId: string | null) => void;
  clearObjectiveFilter: () => void;
  setControlSection: (section: ControlSection) => void;
  setAIConfig: (patch: Partial<AIConfig>) => void;
  setThemeMode: (mode: 'light' | 'dark') => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setOnlineStatus: (online: boolean) => void;
  refreshOfflineCount: () => Promise<void>;
  syncOfflineQueue: () => Promise<void>;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Company & Structure Actions (Supabase PostgreSQL)
  updateMissionVision: (mission: string, vision: string) => Promise<void>;
  updateCompanyProfile: (patch: {
    name: string;
    sector: string;
    mission: string;
    vision: string;
  }) => Promise<void>;
  createDepartment: (name: string, description: string) => Promise<void>;
  updateDepartment: (id: string, patch: { name?: string; description?: string }) => Promise<void>;
  deleteDepartment: (dept: Department) => Promise<void>;
  createCompanyRole: (payload: {
    name: string;
    hierarchy_level: number;
    rank_order?: number;
    manageable_role_ids?: string[];
    insertIndex?: number;
    permissions?: Partial<RolePermissions>;
  }) => Promise<CompanyRole>;
  updateCompanyRole: (
    roleId: string,
    patch: {
      name?: string;
      hierarchy_level?: number;
      rank_order?: number;
      manageable_role_ids?: string[];
      permissions?: RolePermissions;
    }
  ) => Promise<void>;
  moveCompanyRoleRank: (roleId: string, direction: 'up' | 'down') => Promise<void>;
  deleteCompanyRole: (role: CompanyRole) => Promise<void>;
  deleteCompany: (companyId: string) => Promise<void>;
  updateMemberProfile: (userId: string, data: Partial<UserProfile>) => Promise<void>;
  updateMemberSchedule: (
    userId: string,
    schedule: { work_days: string[]; shift_start: string; shift_end: string }
  ) => Promise<void>;
  toggleMemberStatus: (userId: string, isActive: boolean) => Promise<void>;
  updateProfile: (
    profileId: string,
    patch: Partial<UserProfile>
  ) => Promise<void>;
  updateOwnProfile: (
    data: Partial<
      Pick<UserProfile, 'full_name' | 'phone' | 'emergency_contact' | 'document_id' | 'skills' | 'avatar_url'>
    >
  ) => Promise<void>;
  uploadOwnAvatar: (file: File) => Promise<void>;
  updateOwnPassword: (newPassword: string) => Promise<void>;
  leaveCompany: () => Promise<void>;
  deleteProfile: (profile: UserProfile) => Promise<void>;

  // Objectives Actions (Supabase PostgreSQL)
  createObjective: (payload: {
    title: string;
    description: string;
    department_id: string | null;
    owner_id: string | null;
    metric_unit: MetricUnit;
    target_value: number;
    current_value: number;
    deadline: string;
  }) => Promise<Objective>;
  updateObjective: (
    id: string,
    patch: Partial<
      Pick<
        Objective,
        | 'title'
        | 'description'
        | 'department_id'
        | 'owner_id'
        | 'metric_unit'
        | 'target_value'
        | 'current_value'
        | 'deadline'
        | 'status'
      >
    >
  ) => Promise<void>;
  deleteObjective: (obj: Objective) => Promise<void>;
  insertAITasksForObjective: (objectiveId: string, tasks: AISuggestedTask[]) => Promise<void>;

  // Tasks, Evidence & Comments Actions (Supabase PostgreSQL + Storage)
  createTask: (payload: {
    objective_id: string | null;
    department_id: string | null;
    assigned_to: string | null;
    title: string;
    description: string;
    priority: TaskPriority;
    requires_approval?: boolean;
    due_date: string;
    due_time?: string | null;
    recurrence_rule?: TaskRecurrence;
    sla_hours?: number;
    checklistItems?: { title: string; is_required: boolean }[];
  }) => Promise<void>;
  transitionTaskStatus: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  submitTaskWithEvidence: (taskId: string, files: File[], note: string) => Promise<void>;
  reassignTask: (
    taskId: string,
    assignedTo: string | null,
    departmentId: string | null
  ) => Promise<void>;
  reassignPendingTasks: (fromUserId: string, toUserId: string) => Promise<number>;
  approveTask: (taskId: string) => Promise<void>;
  rejectTask: (taskId: string, reason: string) => Promise<void>;
  deleteTask: (task: Task) => Promise<void>;
  addTaskComment: (taskId: string, type: CommentType, content: string) => Promise<void>;
  addChecklistItem: (taskId: string, title: string, isRequired?: boolean) => Promise<void>;
  toggleChecklistItem: (itemId: string, isCompleted: boolean) => Promise<void>;
  deleteChecklistItem: (itemId: string) => Promise<void>;

  // Shift Attendance Actions (Check-in / Check-out)
  checkInShift: (notes?: string) => Promise<void>;
  checkOutShift: (notes?: string) => Promise<void>;
  closeMemberShift: (logId: string) => Promise<void>;

  // Chat Actions (Supabase Realtime)
  selectChannel: (channelId: string) => void;
  createChatChannel: (payload: {
    name: string;
    description: string;
    department_id: string | null;
    memberIds: string[];
    channel_type?: ChatChannelType;
    allowed_posters?: string[];
  }) => Promise<ChatChannel | null>;
  updateChatChannel: (
    channelId: string,
    patch: {
      name?: string;
      description?: string;
      channel_type?: ChatChannelType;
      allowed_posters?: string[];
    }
  ) => Promise<void>;
  toggleChannelPoster: (channelId: string, userId: string) => Promise<void>;
  deleteChatChannel: (channel: ChatChannel) => Promise<void>;
  addChatMember: (channelId: string, userId: string) => Promise<void>;
  removeChatMember: (channelId: string, userId: string) => Promise<void>;
  sendChatMessage: (
    channelId: string,
    payload: { content: string; imageFile?: File | null; linkedTaskId?: string | null }
  ) => Promise<void>;

  // Control AI Analysis Actions
  runControlAIDiagnosis: () => Promise<void>;
  createTaskFromFinding: (finding: AIBottleneckFinding) => Promise<void>;
}

function teardownRealtime() {
  if (reloadTimer) {
    window.clearTimeout(reloadTimer);
    reloadTimer = null;
  }
  if (activeChannel) {
    try {
      const supabase = getSupabaseClient();
      supabase.removeChannel(activeChannel);
    } catch {
      // ignore if client cleared
    }
    activeChannel = null;
  }
}

function getInitialThemeMode(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('stre_theme_mode');
  const mode = stored === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('theme-dark', mode === 'dark');
  return mode;
}

function getInitialNotificationsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = window.localStorage.getItem('stre_notifications_enabled');
  return stored === null ? true : stored === 'true';
}

export const useStreStore = create<StreStore>((set, get) => ({
  authStatus: 'loading',
  userId: null,
  userEmail: null,
  currentProfile: null,
  onlineUserIds: [],
  realtimeConnected: false,
  loadingData: false,

  company: null,
  departments: [],
  companyRoles: [],
  profiles: [],
  objectives: [],
  tasks: [],
  taskChecklists: [],
  taskEvidences: [],
  taskComments: [],
  chatChannels: [],
  chatMembers: [],
  chatMessages: [],
  auditLogs: [],
  attendanceLogs: [],

  activeView: 'inicio',
  sidebarCollapsed: false,
  planningStatusFilter: 'all',
  orgSection: 'hierarchy',
  directionViewMode: 'table',
  directionQuickFilter: 'all',
  selectedObjectiveFilter: null,
  focusedTaskId: null,
  evidenceModalTaskId: null,
  controlSection: 'dashboard',
  lastDiagnosis: null,

  activeChannelId: null,
  unreadByChannel: {},

  aiConfig: getAIConfig(),
  themeMode: getInitialThemeMode(),
  notificationsEnabled: getInitialNotificationsEnabled(),
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingOfflineCount: 0,
  syncingOffline: false,
  commandPaletteOpen: false,
  toasts: [],

  pushToast: (toast) => {
    const id = makeToastId();
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...toast, id }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setActiveView: (activeView) => {
    set({ activeView });
    if (activeView === 'canales') {
      const { activeChannelId, chatChannels, unreadByChannel } = get();
      const targetId = activeChannelId || chatChannels[0]?.id || null;
      if (targetId) {
        set({
          activeChannelId: targetId,
          unreadByChannel: { ...unreadByChannel, [targetId]: 0 },
        });
      }
    }
  },
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setPlanningStatusFilter: (planningStatusFilter) => set({ planningStatusFilter }),
  setOrgSection: (orgSection) => set({ orgSection }),
  setDirectionViewMode: (directionViewMode) => set({ directionViewMode }),
  setDirectionQuickFilter: (directionQuickFilter) => set({ directionQuickFilter }),
  navigateToDirectionForObjective: (objectiveId) =>
    set({
      activeView: 'tareas',
      selectedObjectiveFilter: objectiveId,
      directionQuickFilter: 'all',
    }),
  navigateToTask: (taskId) =>
    set({
      activeView: 'tareas',
      selectedObjectiveFilter: null,
      directionQuickFilter: 'all',
      focusedTaskId: taskId,
    }),
  setFocusedTaskId: (focusedTaskId) => set({ focusedTaskId }),
  openEvidenceModal: (evidenceModalTaskId) => set({ evidenceModalTaskId }),
  clearObjectiveFilter: () => set({ selectedObjectiveFilter: null }),
  setControlSection: (controlSection) => {
    if (controlSection === 'dashboard') {
      set({ controlSection: 'dashboard' });
      return;
    }
    const { currentProfile, companyRoles, company } = get();
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    set({ controlSection: perms.view_activity ? controlSection : 'dashboard' });
  },

  setAIConfig: (patch) => {
    const merged = { ...get().aiConfig, ...patch };
    saveRuntimeAIConfig(merged);
    set({ aiConfig: merged });
  },

  setThemeMode: (themeMode) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('stre_theme_mode', themeMode);
      document.documentElement.classList.toggle('theme-dark', themeMode === 'dark');
    }
    set({ themeMode });
  },

  setNotificationsEnabled: (notificationsEnabled) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('stre_notifications_enabled', String(notificationsEnabled));
    }
    set({ notificationsEnabled });
  },

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setOnlineStatus: (isOnline) => set({ isOnline }),
  refreshOfflineCount: async () => {
    const pendingOfflineCount = await getPendingOfflineCount();
    set({ pendingOfflineCount });
  },

  syncOfflineQueue: async () => {
    const { currentProfile, syncingOffline, tasks, profiles, attendanceLogs } = get();
    if (!currentProfile || syncingOffline) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const pending = await listPendingOfflineActions();
    if (pending.length === 0) {
      set({ pendingOfflineCount: 0 });
      return;
    }

    set({ syncingOffline: true });
    let syncedCount = 0;

    try {
      let currentAttendance = attendanceLogs;

      for (const item of pending) {
        try {
          if (item.type === 'submit_evidence') {
            const targetTask = tasks.find((t) => t.id === item.taskId);
            if (!targetTask) {
              await removeOfflineAction(item.id);
              continue;
            }
            const files = item.files.map(
              (f) => new File([f.blob], f.name, { type: f.type || 'image/png' })
            );
            await tasksService.submitTaskWithEvidence(
              currentProfile,
              targetTask,
              files,
              item.note,
              profiles
            );
          } else if (item.type === 'add_comment') {
            await tasksService.addTaskComment(
              item.taskId,
              item.authorId,
              item.commentType,
              item.content
            );
          } else if (item.type === 'check_in') {
            const created = await attendanceService.checkIn(
              item.companyId,
              currentProfile,
              item.notes,
              item.timestampIso
            );
            currentAttendance = [created, ...currentAttendance];
          } else if (item.type === 'check_out') {
            const openShift =
              currentAttendance.find((l) => l.id === item.logId) ??
              getOpenShiftToday(currentAttendance, currentProfile.id);
            if (openShift) {
              await attendanceService.checkOut(
                item.companyId,
                currentProfile,
                openShift,
                item.notes,
                item.timestampIso
              );
            }
          }

          await removeOfflineAction(item.id);
          syncedCount += 1;
        } catch (err) {
          if (isNetworkOfflineError(err)) {
            break;
          }
          // Unrecoverable error (e.g. deleted task): discard stuck item so queue proceeds
          await removeOfflineAction(item.id);
        }
      }

      const remaining = await getPendingOfflineCount();
      set({ pendingOfflineCount: remaining });

      if (syncedCount > 0) {
        await get().refreshWorkspaceData();
        get().pushToast({
          title: `Sincronización completada (${syncedCount})`,
          description: 'Las entregas y registros guardados sin conexión ya están en Supabase.',
          tone: 'ok',
        });
      }
    } finally {
      set({ syncingOffline: false });
    }
  },

  initializeAuth: async () => {
    if (!isSupabaseConfigured()) {
      teardownRealtime();
      set({
        authStatus: 'unconfigured',
        userId: null,
        userEmail: null,
        currentProfile: null,
        realtimeConnected: false,
      });
      return;
    }

    set({ authStatus: 'loading' });
    try {
      const session = await authService.getSession();
      await get().handleSessionChange(session);
    } catch (err) {
      set({ authStatus: 'unauthenticated' });
      get().pushToast({
        title: 'Error de conexión con Supabase',
        description: err instanceof Error ? err.message : 'Verifica las credenciales de Supabase.',
        tone: 'danger',
      });
    }
  },

  handleSessionChange: async (session) => {
    if (!isSupabaseConfigured()) {
      teardownRealtime();
      set({ authStatus: 'unconfigured', realtimeConnected: false });
      return;
    }

    if (!session?.user) {
      teardownRealtime();
      set({
        authStatus: 'unauthenticated',
        userId: null,
        userEmail: null,
        currentProfile: null,
        company: null,
        departments: [],
        companyRoles: [],
        profiles: [],
        objectives: [],
        tasks: [],
        taskChecklists: [],
        taskEvidences: [],
        taskComments: [],
        chatChannels: [],
        chatMembers: [],
        chatMessages: [],
        auditLogs: [],
        attendanceLogs: [],
        activeChannelId: null,
        unreadByChannel: {},
        lastDiagnosis: null,
        realtimeConnected: false,
      });
      return;
    }

    const uid = session.user.id;
    const email = session.user.email ?? null;
    set({ userId: uid, userEmail: email });

    try {
      const profile = await authService.fetchProfileByUserId(uid);
      if (!profile || !profile.company_id) {
        teardownRealtime();
        set({
          authStatus: 'needs_onboarding',
          currentProfile: null,
          company: null,
          departments: [],
          companyRoles: [],
          profiles: [],
          objectives: [],
          tasks: [],
          taskChecklists: [],
          taskEvidences: [],
          taskComments: [],
          chatChannels: [],
          chatMembers: [],
          chatMessages: [],
          auditLogs: [],
          attendanceLogs: [],
          activeChannelId: null,
          unreadByChannel: {},
          lastDiagnosis: null,
          realtimeConnected: false,
        });
        return;
      }

      set({
        currentProfile: profile,
        onlineUserIds: [profile.id],
        authStatus: 'authenticated',
      });
      await get().refreshWorkspaceData();

      // Subscribe to Supabase Realtime for live multi-user sync, presence & instant chat
      teardownRealtime();
      const supabase = getSupabaseClient();
      const scheduleRefresh = () => {
        if (reloadTimer) window.clearTimeout(reloadTimer);
        reloadTimer = window.setTimeout(() => {
          void get().refreshWorkspaceData();
        }, 250);
      };

      const channel = supabase
        .channel(`stre-company-${profile.company_id}`, {
          config: { presence: { key: profile.id } },
        })
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState();
          const ids = Array.from(new Set([profile.id, ...Object.keys(state)]));
          set({ onlineUserIds: ids });
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'companies', filter: `id=eq.${profile.company_id}` },
          (payload) => {
            if (payload.eventType === 'UPDATE' && payload.new) {
              const raw = payload.new as Record<string, unknown>;
              set((s) =>
                s.company
                  ? {
                      company: {
                        ...s.company,
                        ...(raw as unknown as Partial<Company>),
                        owner_id:
                          typeof raw.owner_id === 'string'
                            ? raw.owner_id
                            : raw.owner_id === null
                              ? null
                              : s.company.owner_id,
                      },
                    }
                  : s
              );
            }
            scheduleRefresh();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'departments', filter: `company_id=eq.${profile.company_id}` },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'company_roles', filter: `company_id=eq.${profile.company_id}` },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'profiles', filter: `company_id=eq.${profile.company_id}` },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'objectives', filter: `company_id=eq.${profile.company_id}` },
          (payload) => {
            if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
              const raw = payload.new as Record<string, unknown>;
              const normalizedObj: Objective = {
                ...(raw as unknown as Objective),
                target_value: Number(raw.target_value ?? 100),
                current_value: Number(raw.current_value ?? 0),
              };
              set((s) => {
                const exists = s.objectives.some((o) => o.id === normalizedObj.id);
                const nextRaw = exists
                  ? s.objectives.map((o) => (o.id === normalizedObj.id ? normalizedObj : o))
                  : [...s.objectives, normalizedObj];
                return {
                  objectives: deriveObjectivesWithLiveRisk(nextRaw, s.tasks, s.taskComments),
                };
              });
            }
            scheduleRefresh();
          }
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'objectives' },
          (payload) => {
            const oldRec = payload.old as Record<string, unknown> | undefined;
            const deletedId = typeof oldRec?.id === 'string' ? oldRec.id : null;
            if (!deletedId || !get().objectives.some((o) => o.id === deletedId)) return;
            set((s) => ({
              objectives: s.objectives.filter((o) => o.id !== deletedId),
            }));
            scheduleRefresh();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tasks', filter: `company_id=eq.${profile.company_id}` },
          (payload) => {
            if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
              const incomingTask = normalizeTaskRow(payload.new as Record<string, unknown>);
              set((s) => {
                const exists = s.tasks.some((t) => t.id === incomingTask.id);
                const nextTasks = exists
                  ? s.tasks.map((t) => (t.id === incomingTask.id ? incomingTask : t))
                  : [incomingTask, ...s.tasks];
                return {
                  tasks: nextTasks,
                  objectives: deriveObjectivesWithLiveRisk(
                    s.objectives,
                    nextTasks,
                    s.taskComments
                  ),
                };
              });
            }
            scheduleRefresh();
          }
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'tasks' },
          (payload) => {
            const oldRec = payload.old as Record<string, unknown> | undefined;
            const deletedId = typeof oldRec?.id === 'string' ? oldRec.id : null;
            if (!deletedId || !get().tasks.some((t) => t.id === deletedId)) return;
            set((s) => {
              const nextTasks = s.tasks.filter((t) => t.id !== deletedId);
              return {
                tasks: nextTasks,
                objectives: deriveObjectivesWithLiveRisk(
                  s.objectives,
                  nextTasks,
                  s.taskComments
                ),
              };
            });
            scheduleRefresh();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'task_checklists' },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'task_evidences' },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'task_comments' },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_channels', filter: `company_id=eq.${profile.company_id}` },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_channel_members' },
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_messages' },
          (payload) => {
            const incoming = payload.new as ChatMessage | undefined;
            if (!incoming) return;
            const state = get();
            const knownChannel = state.chatChannels.some((c) => c.id === incoming.channel_id);
            if (!knownChannel) {
              scheduleRefresh();
              return;
            }
            if (state.chatMessages.some((m) => m.id === incoming.id)) return;

            const isCurrentlyViewing =
              state.activeView === 'canales' && state.activeChannelId === incoming.channel_id;
            const isFromOther = incoming.sender_id !== state.currentProfile?.id;

            set((s) => ({
              chatMessages: [...s.chatMessages, incoming],
              unreadByChannel:
                !isCurrentlyViewing && isFromOther
                  ? {
                      ...s.unreadByChannel,
                      [incoming.channel_id]: (s.unreadByChannel[incoming.channel_id] ?? 0) + 1,
                    }
                  : s.unreadByChannel,
            }));
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'audit_logs', filter: `company_id=eq.${profile.company_id}` },
          () => {
            const state = get();
            const perms = resolveUserPermissions(state.currentProfile, state.companyRoles, state.company);
            if (perms.view_activity) {
              scheduleRefresh();
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'attendance_logs', filter: `company_id=eq.${profile.company_id}` },
          (payload) => {
            if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
              const incoming = payload.new as AttendanceLog;
              set((s) => {
                const exists = s.attendanceLogs.some((l) => l.id === incoming.id);
                return {
                  attendanceLogs: exists
                    ? s.attendanceLogs.map((l) => (l.id === incoming.id ? incoming : l))
                    : [incoming, ...s.attendanceLogs],
                };
              });
            }
            scheduleRefresh();
          }
        )
        .subscribe((status) => {
          const isSub = status === 'SUBSCRIBED';
          set({ realtimeConnected: isSub });
          if (isSub) {
            void channel.track({
              user_id: profile.id,
              online_at: new Date().toISOString(),
            });
          }
        });

      activeChannel = channel;
    } catch (err) {
      get().pushToast({
        title: 'Error al cargar perfil de usuario',
        description: err instanceof Error ? err.message : 'Error inesperado de base de datos.',
        tone: 'danger',
      });
      set({ authStatus: 'unauthenticated' });
    }
  },

  refreshWorkspaceData: async () => {
    const profile = get().currentProfile;
    if (!profile || !profile.company_id) return;

    set({ loadingData: true });
    try {
      const companyId = profile.company_id;
      const [company, departments, companyRoles] = await Promise.all([
        teamService.getCompany(companyId),
        teamService.listDepartments(companyId),
        rolesService.listCompanyRoles(companyId).catch(() => [] as CompanyRole[]),
      ]);

      const currentPerms = resolveUserPermissions(profile, companyRoles, company);

      const [profiles, rawObjectives, tasks, auditLogs, attendanceLogs] =
        await Promise.all([
          teamService.getTeamMembers(companyId, profile, currentPerms),
          objectivesService.listObjectives(companyId),
          tasksService.listTasks(companyId),
          currentPerms.view_activity
            ? teamService.listAuditLogs(companyId).catch(() => [] as AuditLog[])
            : Promise.resolve([] as AuditLog[]),
          attendanceService.listAttendanceLogs(companyId).catch(() => [] as AttendanceLog[]),
        ]);

      const taskIds = tasks.map((t) => t.id);

      const [taskComments, taskEvidences, taskChecklists, chatChannels] = await Promise.all([
        tasksService.listCompanyComments(taskIds),
        evidenceService.listCompanyEvidences(taskIds).catch(() => [] as TaskEvidence[]),
        tasksService.listCompanyChecklists(taskIds).catch(() => [] as TaskChecklistItem[]),
        chatService.listChannels(companyId).catch(() => [] as ChatChannel[]),
      ]);

      const channelIds = chatChannels.map((c) => c.id);
      const [chatMembers, chatMessages] = await Promise.all([
        chatService.listChannelMembers(channelIds).catch(() => [] as ChatChannelMember[]),
        chatService.listMessagesForChannels(channelIds).catch(() => [] as ChatMessage[]),
      ]);

      const objectives = deriveObjectivesWithLiveRisk(rawObjectives, tasks, taskComments);
      const refreshedMe = profiles.find((p) => p.id === profile.id) ?? profile;
      const refreshedPerms = resolveUserPermissions(refreshedMe, companyRoles, company);
      const syncedAttendanceLogs = await attendanceService
        .autoCloseStaleShifts(companyId, attendanceLogs, profiles, refreshedMe, refreshedPerms)
        .catch(() => attendanceLogs);
      const nextAuditLogs = !refreshedPerms.view_activity
        ? []
        : currentPerms.view_activity
          ? auditLogs
          : await teamService.listAuditLogs(companyId).catch(() => [] as AuditLog[]);
      const currentActiveChannel = get().activeChannelId;
      const nextActiveChannel =
        currentActiveChannel && chatChannels.some((c) => c.id === currentActiveChannel)
          ? currentActiveChannel
          : chatChannels[0]?.id ?? null;

      set((s) => ({
        company,
        departments,
        companyRoles: sortCompanyRolesByRank(companyRoles),
        profiles,
        currentProfile: refreshedMe,
        objectives,
        tasks,
        taskChecklists,
        taskEvidences,
        taskComments,
        chatChannels,
        chatMembers,
        chatMessages,
        activeChannelId: nextActiveChannel,
        auditLogs: nextAuditLogs,
        controlSection:
          !refreshedPerms.view_activity && s.controlSection !== 'dashboard'
            ? 'dashboard'
            : s.controlSection,
        attendanceLogs: syncedAttendanceLogs,
        loadingData: false,
      }));
    } catch (err) {
      // Verifica si la empresa fue eliminada por su creador mientras la sesión estaba abierta
      try {
        const fresh = await authService.fetchProfileByUserId(profile.id);
        if (!fresh || !fresh.company_id) {
          teardownRealtime();
          set({
            authStatus: 'needs_onboarding',
            currentProfile: null,
            company: null,
            departments: [],
            companyRoles: [],
            profiles: [],
            objectives: [],
            tasks: [],
            taskChecklists: [],
            taskEvidences: [],
            taskComments: [],
            chatChannels: [],
            chatMembers: [],
            chatMessages: [],
            auditLogs: [],
            attendanceLogs: [],
            activeChannelId: null,
            unreadByChannel: {},
            lastDiagnosis: null,
            realtimeConnected: false,
            activeView: 'inicio',
            loadingData: false,
          });
          return;
        }
      } catch {
        // Ignora fallo secundario y reporta el error original
      }
      set({ loadingData: false });
      get().pushToast({
        title: 'Error al sincronizar datos',
        description: err instanceof Error ? err.message : 'Verifica la conexión con Supabase.',
        tone: 'danger',
      });
    }
  },

  signOut: async () => {
    teardownRealtime();
    await authService.signOut();
    await get().handleSessionChange(null);
  },

  updateMissionVision: async (mission, vision) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_company) {
      get().pushToast({
        title: 'Acceso restringido',
        description: 'No cuentas con permiso para editar la Visión de la empresa.',
        tone: 'danger',
      });
      return;
    }
    const updated = await teamService.updateCompany(company.id, currentProfile.id, {
      mission,
      vision,
    });
    set({ company: updated });
    get().pushToast({
      title: 'Visión corporativa actualizada',
      description: 'Referencia estratégica sincronizada con todo el equipo.',
      tone: 'ok',
    });
  },

  updateCompanyProfile: async ({ name, sector, mission, vision }) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_company) {
      get().pushToast({
        title: 'Acceso restringido',
        description: 'No cuentas con permiso para editar los datos institucionales.',
        tone: 'danger',
      });
      throw new Error('No cuentas con permiso para editar los datos institucionales.');
    }
    const cleanName = name.trim();
    if (!cleanName) {
      throw new Error('El nombre de la empresa es obligatorio.');
    }
    const updated = await teamService.updateCompany(company.id, currentProfile.id, {
      name: cleanName,
      sector: sector.trim(),
      mission: mission.trim(),
      vision: vision.trim(),
    });
    set({ company: updated });
    get().pushToast({
      title: 'Datos institucionales actualizados',
      description: 'Identidad, misión y visión sincronizadas con todo el equipo.',
      tone: 'ok',
    });
  },

  createDepartment: async (name, description) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_company && !perms.manage_team) return;
    const created = await teamService.createDepartment(company.id, currentProfile.id, {
      name,
      description,
    });
    set((s) => ({
      departments: [...s.departments, created].sort((a, b) => a.name.localeCompare(b.name)),
    }));
    get().pushToast({ title: `Departamento "${created.name}" creado`, tone: 'ok' });
  },

  updateDepartment: async (id, patch) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_company && !perms.manage_team) return;
    const updated = await teamService.updateDepartment(company.id, currentProfile.id, id, patch);
    set((s) => ({
      departments: s.departments.map((d) => (d.id === id ? updated : d)),
    }));
    get().pushToast({ title: 'Departamento actualizado', tone: 'ok' });
  },

  deleteDepartment: async (dept) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_company && !perms.manage_team) return;
    await teamService.deleteDepartment(company.id, currentProfile.id, dept.id, dept.name);
    set((s) => ({ departments: s.departments.filter((d) => d.id !== dept.id) }));
    get().pushToast({ title: `Departamento "${dept.name}" eliminado`, tone: 'neutral' });
  },

  createCompanyRole: async (payload) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) {
      throw new Error('No hay una empresa activa.');
    }
    const sorted = sortCompanyRolesByRank(companyRoles);
    const owner = isCompanyOwner(currentProfile, company);
    const perms = resolveUserPermissions(currentProfile, sorted, company);
    if (!perms.manage_roles && !owner) {
      throw new Error('No tienes permiso para crear roles.');
    }

    const actorRank = getRoleRankOrder(currentProfile, sorted, company);
    const desiredRank = payload.rank_order ?? payload.hierarchy_level;
    if (!owner && desiredRank >= actorRank) {
      throw new Error('No puedes crear un rol con rango igual o superior al tuyo.');
    }

    // Evita escalación de permisos en creación para roles no-propietarios
    const baseDefault =
      desiredRank >= 80 ? 'gerente' : desiredRank >= 40 ? 'jefe' : 'operario';
    const baseSeed: RolePermissions = {
      ...DEFAULT_ROLE_PERMISSIONS[baseDefault],
      ...(payload.permissions ?? {}),
    };
    const sanitizedPerms: Partial<RolePermissions> = owner
      ? payload.permissions ?? baseSeed
      : (PERMISSION_KEYS.reduce<Partial<RolePermissions>>((acc, k) => {
          acc[k] = k === 'delegate_gerencia' ? false : Boolean(baseSeed[k] && perms[k]);
          return acc;
        }, {}));

    const created = await rolesService.createCompanyRole(company.id, currentProfile.id, {
      ...payload,
      rank_order: desiredRank,
      permissions: sanitizedPerms,
    });

    if (payload.insertIndex !== undefined && sorted.length > 0) {
      const clampedIdx = Math.max(0, Math.min(sorted.length, payload.insertIndex));
      const nextOrderIds = sorted.map((r) => r.id);
      nextOrderIds.splice(clampedIdx, 0, created.id);
      const nextList = [...sorted, created];
      try {
        const reordered = await rolesService.reorderCompanyRoles(
          company.id,
          currentProfile.id,
          nextOrderIds,
          nextList,
          actorRank,
          owner
        );
        set({ companyRoles: sortCompanyRolesByRank(reordered) });
      } catch {
        set((s) => ({
          companyRoles: sortCompanyRolesByRank([...s.companyRoles, created]),
        }));
      }
    } else {
      set((s) => ({
        companyRoles: sortCompanyRolesByRank([...s.companyRoles, created]),
      }));
    }

    get().pushToast({
      title: `Rol "${created.name}" creado`,
      description: 'Ya puedes configurar sus permisos y asignarlo al equipo.',
      tone: 'ok',
    });
    return created;
  },

  updateCompanyRole: async (roleId, patch) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    const target = sorted.find((r) => r.id === roleId);
    if (!target) return;

    if (!canManageRole(currentProfile, target, sorted, company)) {
      get().pushToast({
        title: 'Restricción jerárquica',
        description: 'Este rol tiene una jerarquía igual o superior a la tuya.',
        tone: 'danger',
      });
      return;
    }

    const nextPatch = { ...patch };
    if (patch.permissions) {
      for (const k of PERMISSION_KEYS) {
        if (patch.permissions[k] !== target.permissions[k]) {
          const check = canToggleRolePermission(currentProfile, target, k, sorted, company);
          if (!check.allowed) {
            get().pushToast({
              title: 'Regla anti-escalación',
              description: check.reason ?? 'No tienes autoridad para modificar este permiso.',
              tone: 'danger',
            });
            return;
          }
        }
      }
    }

    if (patch.manageable_role_ids) {
      const lowerIdSet = new Set(getLowerRankedRoles(target, sorted).map((r) => r.id));
      nextPatch.manageable_role_ids = patch.manageable_role_ids.filter((id) => lowerIdSet.has(id));
    }

    try {
      const updated = await rolesService.updateCompanyRole(
        company.id,
        currentProfile.id,
        target,
        nextPatch
      );
      set((s) => ({
        companyRoles: sortCompanyRolesByRank(
          s.companyRoles.map((r) => (r.id === roleId ? updated : r))
        ),
      }));
      get().pushToast({
        title: `Configuración de "${updated.name}" actualizada`,
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar el rol',
        description: err instanceof Error ? err.message : 'Verifica tu conexión.',
        tone: 'danger',
      });
      throw err;
    }
  },

  moveCompanyRoleRank: async (roleId, direction) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    const idx = sorted.findIndex((r) => r.id === roleId);
    if (idx < 0) return;

    if (!canReorderRole(currentProfile, sorted, idx, direction, company)) {
      get().pushToast({
        title: 'Movimiento restringido',
        description: 'No puedes mover roles por encima ni al nivel de tu propia jerarquía.',
        tone: 'danger',
      });
      return;
    }

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    const orderedIds = sorted.map((r) => r.id);
    [orderedIds[idx], orderedIds[targetIdx]] = [orderedIds[targetIdx], orderedIds[idx]];

    const owner = isCompanyOwner(currentProfile, company);
    const actorRank = getRoleRankOrder(currentProfile, sorted, company);

    try {
      const reordered = await rolesService.reorderCompanyRoles(
        company.id,
        currentProfile.id,
        orderedIds,
        sorted,
        actorRank,
        owner
      );
      set({ companyRoles: sortCompanyRolesByRank(reordered) });
      get().pushToast({
        title: 'Jerarquía de roles actualizada',
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo reordenar el rango',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  deleteCompanyRole: async (role) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    if (!canManageRole(currentProfile, role, sorted, company)) {
      get().pushToast({
        title: 'Restricción jerárquica',
        description: 'Solo puedes eliminar roles personalizados inferiores a tu rango.',
        tone: 'danger',
      });
      return;
    }
    try {
      await rolesService.deleteCompanyRole(company.id, currentProfile.id, role);
      set((s) => ({
        companyRoles: sortCompanyRolesByRank(s.companyRoles.filter((r) => r.id !== role.id)),
      }));
      await get().refreshWorkspaceData();
      get().pushToast({
        title: `Rol "${role.name}" eliminado`,
        description: 'Los colaboradores con este rol pasaron al rol Operario.',
        tone: 'neutral',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo eliminar el rol',
        description: err instanceof Error ? err.message : 'Verifica si es un rol predeterminado.',
        tone: 'danger',
      });
      throw err;
    }
  },

  deleteCompany: async (companyId) => {
    await rolesService.deleteCompany(companyId);
    teardownRealtime();
    set({
      authStatus: 'needs_onboarding',
      currentProfile: null,
      company: null,
      departments: [],
      companyRoles: [],
      profiles: [],
      objectives: [],
      tasks: [],
      taskChecklists: [],
      taskEvidences: [],
      taskComments: [],
      chatChannels: [],
      chatMembers: [],
      chatMessages: [],
      auditLogs: [],
      attendanceLogs: [],
      activeChannelId: null,
      unreadByChannel: {},
      lastDiagnosis: null,
      realtimeConnected: false,
      activeView: 'inicio',
    });
    get().pushToast({
      title: 'Empresa eliminada permanentemente',
      description: 'Se borraron los datos de la organización. Puedes crear o unirte a otra empresa.',
      tone: 'neutral',
    });
  },

  updateMemberProfile: async (userId, data) => {
    const { company, currentProfile, companyRoles, profiles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    const perms = resolveUserPermissions(currentProfile, sorted, company);
    const targetMember = profiles.find((p) => p.id === userId) ?? null;

    if (targetMember) {
      const touchesRole = data.role !== undefined || data.role_id !== undefined;
      const otherKeys = Object.keys(data).filter((k) => k !== 'role' && k !== 'role_id');

      if (touchesRole) {
        if (!canManageTargetMember(currentProfile, targetMember, sorted, company, 'assign_role')) {
          const msg = 'No tienes jerarquía suficiente para cambiar el rol de este colaborador.';
          get().pushToast({ title: 'Restricción jerárquica', description: msg, tone: 'danger' });
          throw new Error(msg);
        }
        if (sorted.length > 0) {
          const assignable = getAssignableRolesForActor(currentProfile, sorted, company);
          const nextRoleObj = data.role_id
            ? sorted.find((r) => r.id === data.role_id)
            : sorted.find((r) => r.base_type === data.role && r.is_default) ??
              sorted.find((r) => r.base_type === data.role);
          if (nextRoleObj && !assignable.some((r) => r.id === nextRoleObj.id)) {
            const msg = `No tienes permiso para otorgar el rol "${nextRoleObj.name}".`;
            get().pushToast({ title: 'Rol no permitido', description: msg, tone: 'danger' });
            throw new Error(msg);
          }
        }
      }

      if (otherKeys.length > 0) {
        const isSelfOwner = userId === currentProfile.id && isCompanyOwner(currentProfile, company);
        if (
          !isSelfOwner &&
          !canManageTargetMember(currentProfile, targetMember, sorted, company, 'team')
        ) {
          const msg = 'Este colaborador tiene una jerarquía igual o superior a la tuya.';
          get().pushToast({ title: 'Restricción jerárquica', description: msg, tone: 'danger' });
          throw new Error(msg);
        }
      }
    }

    try {
      const updated = await teamService.updateMemberProfile(
        company.id,
        currentProfile,
        userId,
        data,
        perms
      );
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === userId ? updated : p)),
        currentProfile: s.currentProfile?.id === userId ? updated : s.currentProfile,
      }));
      void get().refreshWorkspaceData();
      get().pushToast({ title: `Ficha de ${updated.full_name} guardada`, tone: 'ok' });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar la ficha',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
      throw err;
    }
  },

  updateMemberSchedule: async (userId, schedule) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      const updated = await teamService.updateMemberSchedule(
        company.id,
        currentProfile,
        userId,
        schedule,
        perms
      );
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === userId ? updated : p)),
        currentProfile: s.currentProfile?.id === userId ? updated : s.currentProfile,
      }));
      get().pushToast({
        title: `Horario actualizado (${updated.shift_start} - ${updated.shift_end})`,
        description: updated.full_name,
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo guardar el horario',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  toggleMemberStatus: async (userId, isActive) => {
    const { company, currentProfile, companyRoles, profiles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    const perms = resolveUserPermissions(currentProfile, sorted, company);
    const target = profiles.find((p) => p.id === userId) ?? null;
    if (
      target &&
      !canManageTargetMember(currentProfile, target, sorted, company, 'status')
    ) {
      get().pushToast({
        title: 'Restricción jerárquica',
        description: 'No puedes suspender ni reactivar a un superior o al creador de la empresa.',
        tone: 'danger',
      });
      return;
    }
    if (!perms.manage_team && !perms.manage_roles) return;
    try {
      const updated = await teamService.toggleMemberStatus(
        company.id,
        currentProfile,
        userId,
        isActive,
        perms
      );
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === userId ? updated : p)),
        currentProfile: s.currentProfile?.id === userId ? updated : s.currentProfile,
      }));
      get().pushToast({
        title: isActive
          ? `Cuenta de ${updated.full_name} activada`
          : `Acceso de ${updated.full_name} suspendido`,
        tone: isActive ? 'ok' : 'risk',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo cambiar el estado de acceso',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  updateProfile: async (profileId, patch) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_team && !perms.manage_roles && currentProfile.id !== profileId) return;
    const updated = await teamService.updateProfile(
      company.id,
      currentProfile.id,
      profileId,
      patch
    );
    set((s) => ({
      profiles: s.profiles.map((p) => (p.id === profileId ? updated : p)),
      currentProfile: s.currentProfile?.id === profileId ? updated : s.currentProfile,
    }));
    get().pushToast({ title: `Perfil de ${updated.full_name} actualizado`, tone: 'ok' });
  },

  updateOwnProfile: async (data) => {
    const { currentProfile } = get();
    if (!currentProfile) return;
    try {
      const updated = await teamService.updateOwnProfile(currentProfile.id, data);
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
        currentProfile: updated,
      }));
      get().pushToast({
        title: 'Datos personales guardados',
        description: 'Tu perfil se actualizó correctamente.',
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar tu perfil',
        description: err instanceof Error ? err.message : 'Verifica tu conexión.',
        tone: 'danger',
      });
      throw err;
    }
  },

  uploadOwnAvatar: async (file) => {
    const { currentProfile } = get();
    if (!currentProfile) return;
    try {
      const updated = await teamService.uploadAvatar(currentProfile.id, file);
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
        currentProfile: updated,
      }));
      get().pushToast({
        title: 'Foto de perfil actualizada',
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo subir la foto',
        description: err instanceof Error ? err.message : 'Verifica el tamaño o formato de imagen.',
        tone: 'danger',
      });
      throw err;
    }
  },

  updateOwnPassword: async (newPassword) => {
    try {
      await authService.updatePassword(newPassword);
      get().pushToast({
        title: 'Contraseña actualizada',
        description: 'Tu nueva contraseña ya está activa.',
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo cambiar la contraseña',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
        tone: 'danger',
      });
      throw err;
    }
  },

  leaveCompany: async () => {
    await teamService.leaveCompany();
    teardownRealtime();
    set({
      authStatus: 'needs_onboarding',
      currentProfile: null,
      company: null,
      departments: [],
      companyRoles: [],
      profiles: [],
      objectives: [],
      tasks: [],
      taskChecklists: [],
      taskEvidences: [],
      taskComments: [],
      chatChannels: [],
      chatMembers: [],
      chatMessages: [],
      auditLogs: [],
      attendanceLogs: [],
      activeChannelId: null,
      unreadByChannel: {},
      lastDiagnosis: null,
      realtimeConnected: false,
      activeView: 'inicio',
    });
    get().pushToast({
      title: 'Has salido de la empresa',
      description: 'Puedes crear una nueva organización o unirte con un nuevo código.',
      tone: 'neutral',
    });
  },

  deleteProfile: async (profile) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    if (!canManageTargetMember(currentProfile, profile, sorted, company, 'status')) {
      get().pushToast({
        title: 'Restricción jerárquica',
        description: 'No puedes expulsar ni eliminar al creador o a un colaborador de igual o mayor jerarquía.',
        tone: 'danger',
      });
      return;
    }
    await teamService.deleteProfile(company.id, currentProfile.id, profile.id, profile.full_name);
    set((s) => ({ profiles: s.profiles.filter((p) => p.id !== profile.id) }));
    get().pushToast({ title: `${profile.full_name} removido del equipo`, tone: 'neutral' });
  },

  createObjective: async (payload) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) {
      throw new Error('No hay sesión activa.');
    }
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!canUserCreateObjective(currentProfile, perms)) {
      throw new Error('No tienes permiso para crear metas.');
    }
    const created = await objectivesService.createObjective(company.id, currentProfile, payload, perms);
    set((s) => ({ objectives: [...s.objectives, created] }));
    get().pushToast({ title: 'Meta registrada', description: created.title, tone: 'ok' });
    return created;
  },

  updateObjective: async (id, patch) => {
    const { company, currentProfile, companyRoles, objectives, tasks, taskComments } = get();
    const target = objectives.find((o) => o.id === id);
    if (!company || !currentProfile || !target) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!canUserEditObjective(currentProfile, target, perms)) {
      return;
    }
    const updated = await objectivesService.updateObjective(
      company.id,
      currentProfile,
      target,
      patch,
      perms
    );
    set((s) => ({
      objectives: deriveObjectivesWithLiveRisk(
        s.objectives.map((o) => (o.id === id ? updated : o)),
        tasks,
        taskComments
      ),
    }));
    get().pushToast({ title: 'Meta actualizada', tone: 'ok' });
  },

  deleteObjective: async (obj) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (!perms.manage_objectives) return;
    await objectivesService.deleteObjective(company.id, currentProfile, obj.id, obj.title, perms);
    set((s) => ({
      objectives: s.objectives.filter((o) => o.id !== obj.id),
    }));
    get().pushToast({ title: 'Meta eliminada', description: obj.title, tone: 'neutral' });
  },

  insertAITasksForObjective: async (objectiveId, tasks) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const selected = tasks.filter((t) => t.selected !== false);
    if (selected.length === 0) return;

    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    const inserted = await tasksService.createTasksBatch(
      company.id,
      currentProfile,
      objectiveId,
      selected,
      perms
    );
    set((s) => ({ tasks: [...inserted, ...s.tasks] }));
    await get().refreshWorkspaceData();
    get().pushToast({
      title: `${inserted.length} tareas guardadas en PostgreSQL`,
      description: 'Asignadas automáticamente con validación obligatoria con evidencia.',
      tone: 'ok',
    });
  },

  createTask: async (payload) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    const created = await tasksService.createTask(company.id, currentProfile, payload, perms);
    set((s) => ({ tasks: [created, ...s.tasks] }));
    await get().refreshWorkspaceData();
    get().pushToast({
      title: 'Tarea registrada',
      description: 'Requiere evidencia visual y aprobación superior para cerrarse.',
      tone: 'ok',
    });
  },

  reassignTask: async (taskId, assignedTo, departmentId) => {
    const { company, currentProfile, companyRoles, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      const updated = await tasksService.updateTaskAssignment(
        currentProfile,
        task,
        assignedTo,
        departmentId,
        perms,
        profiles,
        companyRoles,
        company
      );
      const assignee = assignedTo ? profiles.find((p) => p.id === assignedTo) : null;
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)) }));
      get().pushToast({
        title: 'Tarea reasignada',
        description: assignee ? `Asignada a ${assignee.full_name}.` : 'Sin responsable asignado.',
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo reasignar',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
    }
  },

  reassignPendingTasks: async (fromUserId, toUserId) => {
    const { company, currentProfile, companyRoles, tasks, profiles } = get();
    if (!company || !currentProfile) return 0;
    const fromProfile = profiles.find((p) => p.id === fromUserId);
    const toProfile = profiles.find((p) => p.id === toUserId);
    if (!fromProfile || !toProfile) return 0;

    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    const candidateTasks = tasks.filter(
      (t) => t.assigned_to === fromUserId && (t.status === 'pendiente' || t.status === 'en_curso')
    );
    try {
      const updatedTasks = await tasksService.reassignPendingTasksBulk(
        company.id,
        currentProfile,
        candidateTasks,
        toProfile,
        perms,
        profiles,
        companyRoles,
        company
      );
      const updatedById = new Map(updatedTasks.map((t) => [t.id, t]));
      set((s) => ({
        tasks: s.tasks.map((t) => updatedById.get(t.id) ?? t),
      }));
      get().pushToast({
        title: `${updatedTasks.length} ${updatedTasks.length === 1 ? 'tarea reasignada' : 'tareas reasignadas'}`,
        description: `Transferidas de ${fromProfile.full_name} a ${toProfile.full_name}.`,
        tone: 'ok',
      });
      void get().refreshWorkspaceData();
      return updatedTasks.length;
    } catch (err) {
      get().pushToast({
        title: 'No se pudieron reasignar los pendientes',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
      return 0;
    }
  },

  transitionTaskStatus: async (taskId, nextStatus) => {
    const { company, currentProfile, companyRoles, tasks, objectives, taskComments, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === nextStatus) return;

    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    const canManage = canUserManageTask(
      currentProfile,
      task,
      profiles,
      perms,
      companyRoles,
      company
    );
    if (!canManage) {
      get().pushToast({
        title: 'Acceso jerárquico restringido',
        description: 'No puedes modificar ni validar tareas asignadas a tu mismo rango o superior.',
        tone: 'danger',
      });
      return;
    }

    const canApprove = canUserApproveTask(currentProfile, task, profiles, perms, companyRoles, company);

    if (!canApprove && nextStatus === 'completado') {
      if (task.status === 'en_validacion') {
        get().pushToast({
          title: 'Validación jerárquica requerida',
          description: 'Pendiente de validación por un superior jerárquico.',
          tone: 'risk',
        });
        return;
      }
      set({ evidenceModalTaskId: taskId });
      return;
    }

    // Interceptar entrega sin permiso de aprobación: abrir modal obligatorio de Entrega y Evidencia
    if (!canApprove && nextStatus === 'en_validacion') {
      set({ evidenceModalTaskId: taskId });
      return;
    }

    try {
      const { task: updated } = await tasksService.transitionTaskStatus(
        currentProfile,
        task,
        nextStatus,
        profiles,
        perms,
        companyRoles,
        company
      );

      const nextTasks = tasks.map((t) => (t.id === taskId ? updated : t));
      const nextObjectives = objectives.map((o) =>
        o.id === updated.objective_id
          ? objectivesService.computeSyncedObjective(
              o,
              nextTasks.filter((t) => t.objective_id === o.id),
              taskComments
            )
          : o
      );

      set({ tasks: nextTasks, objectives: nextObjectives });

      if (updated.status === 'completado') {
        get().pushToast({
          title: 'Tarea aprobada y completada',
          description: updated.objective_id
            ? 'Avance de la meta y métricas de desempeño recalculados.'
            : 'Aprobación registrada correctamente.',
          tone: 'ok',
        });
      }
      void get().refreshWorkspaceData();
    } catch (err) {
      get().pushToast({
        title: 'Operación no permitida',
        description: err instanceof Error ? err.message : 'No se pudo actualizar la tarea.',
        tone: 'danger',
      });
    }
  },

  submitTaskWithEvidence: async (taskId, files, note) => {
    const { company, currentProfile, companyRoles, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);

    const queueOffline = async () => {
      await enqueueOfflineAction({
        id: `offline-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'submit_evidence',
        companyId: company?.id ?? currentProfile.company_id,
        taskId,
        actorId: currentProfile.id,
        note,
        files: files.map((f) => ({ name: f.name, type: f.type, blob: f })),
        createdAt: new Date().toISOString(),
      });
      const count = await getPendingOfflineCount();
      set((s) => ({
        tasks: s.tasks.map((t) =>
          t.id === taskId ? { ...t, status: 'en_validacion' } : t
        ),
        evidenceModalTaskId: null,
        pendingOfflineCount: count,
      }));
      get().pushToast({
        title: 'Evidencia guardada sin conexión',
        description: `${files.length} captura(s) en cola local. Se subirán automáticamente al volver internet.`,
        tone: 'risk',
      });
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueOffline();
      return;
    }

    try {
      const { task: updated, evidences } = await tasksService.submitTaskWithEvidence(
        currentProfile,
        task,
        files,
        note,
        profiles,
        perms,
        companyRoles,
        company
      );

      const directSup = getDirectSupervisor(profiles, updated.assigned_to ?? currentProfile.id);

      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)),
        taskEvidences: [...evidences, ...s.taskEvidences],
        evidenceModalTaskId: null,
      }));

      get().pushToast({
        title: 'Evidencia enviada a validación',
        description: directSup
          ? `${evidences.length} captura(s) adjunta(s). Notificado a ${directSup.full_name}.`
          : `${evidences.length} captura(s) adjunta(s). En espera de aprobación de Jefatura/Gerencia.`,
        tone: 'ok',
      });

      void get().refreshWorkspaceData();
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        await queueOffline();
        return;
      }
      throw err;
    }
  },

  approveTask: async (taskId) => {
    await get().transitionTaskStatus(taskId, 'completado');
  },

  rejectTask: async (taskId, reason) => {
    const { company, currentProfile, companyRoles, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);

    try {
      const updated = await tasksService.rejectTask(
        currentProfile,
        task,
        reason,
        profiles,
        perms,
        companyRoles,
        company
      );
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? updated : t)) }));
      void get().refreshWorkspaceData();
      get().pushToast({
        title: 'Tarea observada y devuelta a En curso',
        description: 'El responsable deberá corregirla y adjuntar nueva evidencia.',
        tone: 'risk',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo devolver la tarea',
        description: err instanceof Error ? err.message : 'Motivo obligatorio o permiso insuficiente.',
        tone: 'danger',
      });
      throw err;
    }
  },

  deleteTask: async (task) => {
    const { company, currentProfile, companyRoles, profiles } = get();
    if (!currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      await tasksService.deleteTask(currentProfile, task, perms, profiles, companyRoles, company);
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== task.id) }));
      void get().refreshWorkspaceData();
      get().pushToast({ title: 'Tarea eliminada', tone: 'neutral' });
    } catch (err) {
      get().pushToast({
        title: 'Error al eliminar tarea',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
    }
  },

  addTaskComment: async (taskId, type, content) => {
    const { currentProfile, tasks, objectives, taskComments } = get();
    if (!currentProfile) return;

    const queueComment = async () => {
      await enqueueOfflineAction({
        id: `offline-cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'add_comment',
        taskId,
        authorId: currentProfile.id,
        commentType: type,
        content,
        createdAt: new Date().toISOString(),
      });
      const count = await getPendingOfflineCount();
      set({ pendingOfflineCount: count });
      get().pushToast({
        title: 'Comentario guardado sin conexión',
        description: 'Se publicará automáticamente al recuperar internet.',
        tone: 'risk',
      });
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueComment();
      return;
    }

    try {
      const created = await tasksService.addTaskComment(taskId, currentProfile.id, type, content);
      const nextComments = [...taskComments, created];
      const nextObjectives = deriveObjectivesWithLiveRisk(objectives, tasks, nextComments);
      set({ taskComments: nextComments, objectives: nextObjectives });

      if (type === 'bloqueo') {
        get().pushToast({
          title: 'Bloqueo reportado · Estado en riesgo',
          description: 'Se reflejó automáticamente en las alertas de Inicio.',
          tone: 'risk',
        });
        void get().refreshWorkspaceData();
      } else if (type === 'sugerencia') {
        get().pushToast({
          title: 'Sugerencia registrada',
          description: 'Visible para Jefatura, Gerencia y el resumen operativo de IA.',
          tone: 'ok',
        });
      }
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        await queueComment();
        return;
      }
      get().pushToast({
        title: 'No se pudo publicar el mensaje',
        description: err instanceof Error ? err.message : 'Error al guardar comentario.',
        tone: 'danger',
      });
    }
  },

  addChecklistItem: async (taskId, title, isRequired = true) => {
    const { taskChecklists } = get();
    const existingCount = taskChecklists.filter((c) => c.task_id === taskId).length;
    try {
      const created = await tasksService.addChecklistItem(
        taskId,
        title,
        isRequired,
        existingCount
      );
      set((s) => ({ taskChecklists: [...s.taskChecklists, created] }));
    } catch (err) {
      get().pushToast({
        title: 'No se pudo agregar paso al checklist',
        description: err instanceof Error ? err.message : 'Error de base de datos.',
        tone: 'danger',
      });
    }
  },

  toggleChecklistItem: async (itemId, isCompleted) => {
    const { currentProfile, taskChecklists } = get();
    if (!currentProfile) return;
    // Optimistic update
    set({
      taskChecklists: taskChecklists.map((it) =>
        it.id === itemId
          ? {
              ...it,
              is_completed: isCompleted,
              completed_by: isCompleted ? currentProfile.id : null,
              completed_at: isCompleted ? new Date().toISOString() : null,
            }
          : it
      ),
    });
    try {
      const updated = await tasksService.toggleChecklistItem(
        itemId,
        isCompleted,
        currentProfile.id
      );
      set((s) => ({
        taskChecklists: s.taskChecklists.map((it) => (it.id === itemId ? updated : it)),
      }));
    } catch (err) {
      // Revert on failure
      set({ taskChecklists });
      get().pushToast({
        title: 'Error actualizando checklist',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  deleteChecklistItem: async (itemId) => {
    const prev = get().taskChecklists;
    set({ taskChecklists: prev.filter((it) => it.id !== itemId) });
    try {
      await tasksService.deleteChecklistItem(itemId);
    } catch (err) {
      set({ taskChecklists: prev });
      get().pushToast({
        title: 'No se pudo eliminar paso',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
    }
  },

  checkInShift: async (notes = '') => {
    const { company, currentProfile, attendanceLogs } = get();
    if (!currentProfile) return;
    const companyId = company?.id ?? currentProfile.company_id;
    const existingOpen = getOpenShiftToday(attendanceLogs, currentProfile.id);
    if (existingOpen) {
      get().pushToast({
        title: 'Ya tienes un turno iniciado hoy',
        tone: 'neutral',
      });
      return;
    }

    const queueCheckIn = async () => {
      const nowIso = new Date().toISOString();
      await enqueueOfflineAction({
        id: `offline-in-${Date.now()}`,
        type: 'check_in',
        companyId,
        userId: currentProfile.id,
        notes,
        timestampIso: nowIso,
        createdAt: nowIso,
      });
      const count = await getPendingOfflineCount();
      const localLog: AttendanceLog = {
        id: `offline-${Date.now()}`,
        company_id: companyId,
        user_id: currentProfile.id,
        work_date: nowIso.slice(0, 10),
        check_in_at: nowIso,
        check_out_at: null,
        scheduled_start: currentProfile.shift_start,
        scheduled_end: currentProfile.shift_end,
        late_minutes: 0,
        worked_minutes: null,
        device_info: 'Sin conexión (Local)',
        notes,
        created_at: nowIso,
      };
      set((s) => ({
        attendanceLogs: [localLog, ...s.attendanceLogs],
        pendingOfflineCount: count,
      }));
      get().pushToast({
        title: 'Entrada guardada sin conexión',
        description: 'Se sincronizará automáticamente al volver internet.',
        tone: 'risk',
      });
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueCheckIn();
      return;
    }

    try {
      const created = await attendanceService.checkIn(companyId, currentProfile, notes);
      set((s) => ({ attendanceLogs: [created, ...s.attendanceLogs] }));
      get().pushToast({
        title:
          created.late_minutes > 0
            ? `Turno iniciado (+${created.late_minutes} min tardanza)`
            : 'Turno iniciado puntual',
        description: `Entrada registrada a las ${new Date(created.check_in_at).toLocaleTimeString(
          'es-PE',
          { hour: '2-digit', minute: '2-digit' }
        )}.`,
        tone: created.late_minutes > 0 ? 'risk' : 'ok',
      });
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        await queueCheckIn();
        return;
      }
      get().pushToast({
        title: 'No se pudo marcar entrada',
        description: err instanceof Error ? err.message : 'Verifica migración SQL.',
        tone: 'danger',
      });
    }
  },

  checkOutShift: async (notes = '') => {
    const { company, currentProfile, attendanceLogs } = get();
    if (!currentProfile) return;
    const companyId = company?.id ?? currentProfile.company_id;
    const openLog = getOpenShiftToday(attendanceLogs, currentProfile.id);
    if (!openLog) {
      get().pushToast({ title: 'No hay un turno abierto para finalizar hoy', tone: 'neutral' });
      return;
    }

    const queueCheckOut = async () => {
      const nowIso = new Date().toISOString();
      await enqueueOfflineAction({
        id: `offline-out-${Date.now()}`,
        type: 'check_out',
        companyId,
        userId: currentProfile.id,
        logId: openLog.id,
        notes,
        timestampIso: nowIso,
        createdAt: nowIso,
      });
      const count = await getPendingOfflineCount();
      set((s) => ({
        attendanceLogs: s.attendanceLogs.map((l) =>
          l.id === openLog.id ? { ...l, check_out_at: nowIso } : l
        ),
        pendingOfflineCount: count,
      }));
      get().pushToast({
        title: 'Salida guardada sin conexión',
        description: 'Se registrará en Supabase al recuperar señal.',
        tone: 'risk',
      });
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueCheckOut();
      return;
    }

    try {
      const updated = await attendanceService.checkOut(
        companyId,
        currentProfile,
        openLog,
        notes
      );
      set((s) => ({
        attendanceLogs: s.attendanceLogs.map((l) => (l.id === openLog.id ? updated : l)),
      }));
      get().pushToast({
        title: 'Turno finalizado',
        description: 'Tu salida fue registrada correctamente.',
        tone: 'ok',
      });
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        await queueCheckOut();
        return;
      }
      get().pushToast({
        title: 'No se pudo marcar salida',
        description: err instanceof Error ? err.message : 'Error al registrar salida.',
        tone: 'danger',
      });
    }
  },

  closeMemberShift: async (logId) => {
    const { company, currentProfile, companyRoles, attendanceLogs, profiles } = get();
    if (!company || !currentProfile) return;
    const activeLog = attendanceLogs.find((l) => l.id === logId);
    if (!activeLog || activeLog.check_out_at) return;

    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    const canClose =
      perms.manage_team || perms.view_all_kpis || isCompanyOwner(currentProfile, company);
    if (!canClose) {
      get().pushToast({
        title: 'Permiso insuficiente',
        description: 'No tienes permiso para cerrar turnos de otros colaboradores.',
        tone: 'danger',
      });
      return;
    }

    const member = profiles.find((p) => p.id === activeLog.user_id);
    try {
      const updated = await attendanceService.closeMemberShift(
        company.id,
        currentProfile,
        activeLog,
        member?.full_name ?? 'Colaborador'
      );
      set((s) => ({
        attendanceLogs: s.attendanceLogs.map((l) => (l.id === logId ? updated : l)),
      }));
      get().pushToast({
        title: 'Turno cerrado',
        description: `${member?.full_name ?? 'Colaborador'} · salida registrada.`,
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo cerrar el turno',
        description: err instanceof Error ? err.message : 'Error al actualizar asistencia.',
        tone: 'danger',
      });
    }
  },

  // ---------------------------------------------------------------------------
  // CHAT POR CANALES (SUPABASE REALTIME)
  // ---------------------------------------------------------------------------
  selectChannel: (channelId) => {
    set((s) => ({
      activeChannelId: channelId,
      unreadByChannel: { ...s.unreadByChannel, [channelId]: 0 },
    }));
  },

  createChatChannel: async (payload) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return null;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      const { channel, members } = await chatService.createChannel(
        company.id,
        currentProfile,
        payload,
        perms,
        company
      );
      set((s) => ({
        chatChannels: [...s.chatChannels, channel],
        chatMembers: [...s.chatMembers, ...members],
        activeChannelId: channel.id,
      }));
      get().pushToast({
        title: `Canal #${channel.name} creado`,
        description: `${members.length} participante(s) asignados.`,
        tone: 'ok',
      });
      return channel;
    } catch (err) {
      get().pushToast({
        title: 'Error al crear canal',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
      return null;
    }
  },

  updateChatChannel: async (channelId, patch) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      const updated = await chatService.updateChannel(
        company.id,
        currentProfile,
        channelId,
        patch,
        perms,
        company
      );
      set((s) => ({
        chatChannels: s.chatChannels.map((c) => (c.id === channelId ? updated : c)),
      }));
      get().pushToast({ title: `Canal #${updated.name} actualizado`, tone: 'ok' });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar el canal',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
    }
  },

  toggleChannelPoster: async (channelId, userId) => {
    const { company, currentProfile, chatChannels, profiles } = get();
    if (!company || !currentProfile) return;
    const channel = chatChannels.find((c) => c.id === channelId);
    if (!channel) return;

    if (!canManageAnnouncementPosters(currentProfile, channel, company)) {
      get().pushToast({
        title: 'Acceso restringido',
        description: 'Solo el creador del canal o el creador de la empresa pueden modificar quién publica anuncios.',
        tone: 'danger',
      });
      return;
    }

    const willAllow = !channel.allowed_posters.includes(userId);
    const nextPosters = willAllow
      ? [...channel.allowed_posters, userId]
      : channel.allowed_posters.filter((id) => id !== userId);

    try {
      const updated = await chatService.updateChannelAllowedPosters(
        company.id,
        currentProfile,
        channel,
        nextPosters,
        company
      );
      set((s) => ({
        chatChannels: s.chatChannels.map((c) => (c.id === channelId ? updated : c)),
      }));
      const targetUser = profiles.find((p) => p.id === userId);
      get().pushToast({
        title: willAllow
          ? `${targetUser?.full_name ?? 'Miembro'} autorizado para anunciar`
          : `Permiso de anuncio revocado a ${targetUser?.full_name ?? 'miembro'}`,
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar el permiso',
        description: err instanceof Error ? err.message : 'Error de base de datos.',
        tone: 'danger',
      });
    }
  },

  deleteChatChannel: async (channel) => {
    const { company, currentProfile, companyRoles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      await chatService.deleteChannel(company.id, currentProfile, channel, perms, company);
      set((s) => {
        const remaining = s.chatChannels.filter((c) => c.id !== channel.id);
        return {
          chatChannels: remaining,
          chatMembers: s.chatMembers.filter((m) => m.channel_id !== channel.id),
          chatMessages: s.chatMessages.filter((m) => m.channel_id !== channel.id),
          activeChannelId:
            s.activeChannelId === channel.id ? remaining[0]?.id ?? null : s.activeChannelId,
        };
      });
      get().pushToast({ title: `Canal #${channel.name} eliminado`, tone: 'neutral' });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo eliminar el canal',
        description: err instanceof Error ? err.message : 'Permiso insuficiente.',
        tone: 'danger',
      });
    }
  },

  addChatMember: async (channelId, userId) => {
    const { company, currentProfile, companyRoles, profiles } = get();
    if (!company || !currentProfile) return;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    try {
      const member = await chatService.addChannelMember(
        company.id,
        currentProfile,
        channelId,
        userId,
        perms,
        company
      );
      const user = profiles.find((p) => p.id === userId);
      set((s) => ({
        chatMembers: s.chatMembers.some(
          (m) => m.channel_id === channelId && m.user_id === userId
        )
          ? s.chatMembers
          : [...s.chatMembers, member],
      }));
      get().pushToast({
        title: `${user?.full_name ?? 'Usuario'} agregado al canal`,
        tone: 'ok',
      });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo agregar participante',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  removeChatMember: async (channelId, userId) => {
    const { company, currentProfile, companyRoles, profiles } = get();
    if (!company || !currentProfile) return;
    const sorted = sortCompanyRolesByRank(companyRoles);
    const perms = resolveUserPermissions(currentProfile, sorted, company);
    const targetMember = profiles.find((p) => p.id === userId) ?? null;
    if (
      userId !== currentProfile.id &&
      targetMember &&
      !canManageTargetMember(currentProfile, targetMember, sorted, company, 'channel_remove')
    ) {
      get().pushToast({
        title: 'Restricción jerárquica',
        description: 'No puedes expulsar del canal al creador ni a alguien con rango igual o superior.',
        tone: 'danger',
      });
      return;
    }
    try {
      await chatService.removeChannelMember(
        company.id,
        currentProfile,
        channelId,
        userId,
        perms,
        company
      );
      set((s) => ({
        chatMembers: s.chatMembers.filter(
          (m) => !(m.channel_id === channelId && m.user_id === userId)
        ),
        chatChannels: s.chatChannels.map((c) =>
          c.id === channelId
            ? { ...c, allowed_posters: c.allowed_posters.filter((id) => id !== userId) }
            : c
        ),
      }));
      get().pushToast({ title: 'Participante removido del canal', tone: 'neutral' });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo remover participante',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  sendChatMessage: async (channelId, payload) => {
    const { company, currentProfile, companyRoles, chatChannels, chatMembers } = get();
    if (!company || !currentProfile) return;

    const channel = chatChannels.find((c) => c.id === channelId) ?? null;
    const perms = resolveUserPermissions(currentProfile, companyRoles, company);
    if (channel && !canUserPostInChannel(currentProfile, channel, chatMembers, company, perms)) {
      throw new Error(
        'Canal de solo lectura · Solo administradores autorizados pueden publicar anuncios.'
      );
    }

    let attachmentUrl: string | null = null;
    if (payload.imageFile) {
      attachmentUrl = await evidenceService.uploadChatAttachment(
        company.id,
        channelId,
        payload.imageFile
      );
    }

    const created = await chatService.sendMessage(channelId, currentProfile.id, {
      content: payload.content,
      attachment_url: attachmentUrl,
      linked_task_id: payload.linkedTaskId ?? null,
    });

    set((s) => ({
      chatMessages: s.chatMessages.some((m) => m.id === created.id)
        ? s.chatMessages
        : [...s.chatMessages, created],
    }));
  },

  runControlAIDiagnosis: async () => {
    const { company, objectives, tasks, taskComments, profiles, departments, aiConfig, currentProfile } =
      get();
    if (!company || !currentProfile) return;

    const diagnosis = await aiService.analyzeBottlenecksAndSuggestions(aiConfig, {
      company,
      objectives,
      tasks,
      comments: taskComments,
      profiles,
      departments,
    });

    set({ lastDiagnosis: diagnosis });
    await teamService.logAudit(
      company.id,
      currentProfile.id,
      'Resumen operativo IA ejecutado en Inicio',
      'control',
      null
    );
    void get().refreshWorkspaceData();
  },

  createTaskFromFinding: async (finding) => {
    const due = new Date();
    due.setDate(due.getDate() + 5);
    await get().createTask({
      objective_id: finding.objective_id,
      department_id: finding.department_id,
      assigned_to: finding.suggested_owner_id,
      title: `Acción correctiva: ${finding.recommended_action.slice(0, 90)}`,
      description: `Originada desde resumen operativo IA (${finding.entity_label}). Hallazgo: ${finding.issue}`,
      priority: finding.severity === 'critical' ? 'alta' : 'media',
      requires_approval: true,
      due_date: due.toISOString().slice(0, 10),
    });
  },
}));
