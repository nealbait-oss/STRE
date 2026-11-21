import { create } from 'zustand';
import { RealtimeChannel, Session } from '@supabase/supabase-js';
import {
  AIBottleneckFinding,
  AIConfig,
  AIControlDiagnosis,
  AISuggestedTask,
  AuditLog,
  ChatChannel,
  ChatChannelMember,
  ChatMessage,
  CommentType,
  Company,
  ControlSection,
  Department,
  MetricUnit,
  Objective,
  ObjectiveStatus,
  OrgSection,
  StreView,
  Task,
  TaskComment,
  TaskEvidence,
  TaskPriority,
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
  CreateTeamMemberInput,
  getDirectSupervisor,
  teamService,
} from '../services/teamService';
import {
  canUserCreateObjective,
  canUserEditObjective,
  deriveObjectivesWithLiveRisk,
  objectivesService,
} from '../services/objectivesService';
import { tasksService } from '../services/tasksService';
import { evidenceService } from '../services/evidenceService';
import { chatService } from '../services/chatService';
import {
  aiService,
  getAIConfig,
  saveRuntimeAIConfig,
} from '../services/aiService';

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
  profiles: UserProfile[];
  objectives: Objective[];
  tasks: Task[];
  taskEvidences: TaskEvidence[];
  taskComments: TaskComment[];
  chatChannels: ChatChannel[];
  chatMembers: ChatChannelMember[];
  chatMessages: ChatMessage[];
  auditLogs: AuditLog[];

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
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Company & Structure Actions (Supabase PostgreSQL)
  updateMissionVision: (mission: string, vision: string) => Promise<void>;
  createDepartment: (name: string, description: string) => Promise<void>;
  updateDepartment: (id: string, patch: { name?: string; description?: string }) => Promise<void>;
  deleteDepartment: (dept: Department) => Promise<void>;
  createTeamMember: (payload: CreateTeamMemberInput) => Promise<UserProfile>;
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
  }) => Promise<void>;
  transitionTaskStatus: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  submitTaskWithEvidence: (taskId: string, files: File[], note: string) => Promise<void>;
  reassignTask: (
    taskId: string,
    assignedTo: string | null,
    departmentId: string | null
  ) => Promise<void>;
  approveTask: (taskId: string) => Promise<void>;
  rejectTask: (taskId: string, reason: string) => Promise<void>;
  deleteTask: (task: Task) => Promise<void>;
  addTaskComment: (taskId: string, type: CommentType, content: string) => Promise<void>;

  // Chat Actions (Supabase Realtime)
  selectChannel: (channelId: string) => void;
  createChatChannel: (payload: {
    name: string;
    description: string;
    department_id: string | null;
    memberIds: string[];
  }) => Promise<ChatChannel | null>;
  updateChatChannel: (
    channelId: string,
    patch: { name?: string; description?: string }
  ) => Promise<void>;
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
  profiles: [],
  objectives: [],
  tasks: [],
  taskEvidences: [],
  taskComments: [],
  chatChannels: [],
  chatMembers: [],
  chatMessages: [],
  auditLogs: [],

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
  setControlSection: (controlSection) => set({ controlSection }),

  setAIConfig: (patch) => {
    const merged = { ...get().aiConfig, ...patch };
    saveRuntimeAIConfig(merged);
    set({ aiConfig: merged });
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
        profiles: [],
        objectives: [],
        tasks: [],
        taskEvidences: [],
        taskComments: [],
        chatChannels: [],
        chatMembers: [],
        chatMessages: [],
        auditLogs: [],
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
      if (!profile) {
        teardownRealtime();
        set({
          authStatus: 'needs_onboarding',
          currentProfile: null,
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
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'departments', filter: `company_id=eq.${profile.company_id}` },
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
          scheduleRefresh
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tasks', filter: `company_id=eq.${profile.company_id}` },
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
          scheduleRefresh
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
    if (!profile) return;

    set({ loadingData: true });
    try {
      const companyId = profile.company_id;
      const [company, departments, profiles, rawObjectives, tasks, auditLogs] = await Promise.all([
        teamService.getCompany(companyId),
        teamService.listDepartments(companyId),
        teamService.getTeamMembers(companyId, profile),
        objectivesService.listObjectives(companyId),
        tasksService.listTasks(companyId),
        teamService.listAuditLogs(companyId),
      ]);

      const taskIds = tasks.map((t) => t.id);

      const [taskComments, taskEvidences, chatChannels] = await Promise.all([
        tasksService.listCompanyComments(taskIds),
        evidenceService.listCompanyEvidences(taskIds).catch(() => [] as TaskEvidence[]),
        chatService.listChannels(companyId).catch(() => [] as ChatChannel[]),
      ]);

      const channelIds = chatChannels.map((c) => c.id);
      const [chatMembers, chatMessages] = await Promise.all([
        chatService.listChannelMembers(channelIds).catch(() => [] as ChatChannelMember[]),
        chatService.listMessagesForChannels(channelIds).catch(() => [] as ChatMessage[]),
      ]);

      const objectives = deriveObjectivesWithLiveRisk(rawObjectives, tasks, taskComments);
      const refreshedMe = profiles.find((p) => p.id === profile.id) ?? profile;
      const currentActiveChannel = get().activeChannelId;
      const nextActiveChannel =
        currentActiveChannel && chatChannels.some((c) => c.id === currentActiveChannel)
          ? currentActiveChannel
          : chatChannels[0]?.id ?? null;

      set({
        company,
        departments,
        profiles,
        currentProfile: refreshedMe,
        objectives,
        tasks,
        taskEvidences,
        taskComments,
        chatChannels,
        chatMembers,
        chatMessages,
        activeChannelId: nextActiveChannel,
        auditLogs,
        loadingData: false,
      });
    } catch (err) {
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    if (currentProfile.role !== 'gerente') {
      get().pushToast({
        title: 'Acceso restringido',
        description: 'Solo la Gerencia puede editar la Visión de la empresa.',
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

  createDepartment: async (name, description) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
    const updated = await teamService.updateDepartment(company.id, currentProfile.id, id, patch);
    set((s) => ({
      departments: s.departments.map((d) => (d.id === id ? updated : d)),
    }));
    get().pushToast({ title: 'Departamento actualizado', tone: 'ok' });
  },

  deleteDepartment: async (dept) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
    await teamService.deleteDepartment(company.id, currentProfile.id, dept.id, dept.name);
    set((s) => ({ departments: s.departments.filter((d) => d.id !== dept.id) }));
    get().pushToast({ title: `Departamento "${dept.name}" eliminado`, tone: 'neutral' });
  },

  createTeamMember: async (payload) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') {
      throw new Error('Solo la Gerencia puede registrar nuevos miembros.');
    }
    const created = await teamService.createTeamMember(company.id, currentProfile, payload);
    set((s) => ({ profiles: [...s.profiles, created] }));
    get().pushToast({
      title: `Miembro registrado: ${created.full_name}`,
      description: `${created.employee_code} · ${created.job_title}`,
      tone: 'ok',
    });
    return created;
  },

  updateMemberProfile: async (userId, data) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    try {
      const updated = await teamService.updateMemberProfile(
        company.id,
        currentProfile,
        userId,
        data
      );
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === userId ? updated : p)),
        currentProfile: s.currentProfile?.id === userId ? updated : s.currentProfile,
      }));
      get().pushToast({ title: `Ficha de ${updated.full_name} guardada`, tone: 'ok' });
    } catch (err) {
      get().pushToast({
        title: 'No se pudo actualizar la ficha',
        description: err instanceof Error ? err.message : 'Verifica permisos.',
        tone: 'danger',
      });
    }
  },

  updateMemberSchedule: async (userId, schedule) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    try {
      const updated = await teamService.updateMemberSchedule(
        company.id,
        currentProfile,
        userId,
        schedule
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
    try {
      const updated = await teamService.toggleMemberStatus(
        company.id,
        currentProfile,
        userId,
        isActive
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    if (currentProfile.role !== 'gerente' && currentProfile.id !== profileId) return;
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

  deleteProfile: async (profile) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
    await teamService.deleteProfile(company.id, currentProfile.id, profile.id, profile.full_name);
    set((s) => ({ profiles: s.profiles.filter((p) => p.id !== profile.id) }));
    get().pushToast({ title: `${profile.full_name} removido del equipo`, tone: 'neutral' });
  },

  createObjective: async (payload) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile || !canUserCreateObjective(currentProfile)) {
      throw new Error('No tienes permiso para crear metas.');
    }
    const created = await objectivesService.createObjective(company.id, currentProfile, payload);
    set((s) => ({ objectives: [...s.objectives, created] }));
    get().pushToast({ title: 'Meta registrada', description: created.title, tone: 'ok' });
    return created;
  },

  updateObjective: async (id, patch) => {
    const { company, currentProfile, objectives, tasks, taskComments } = get();
    const target = objectives.find((o) => o.id === id);
    if (!company || !currentProfile || !target || !canUserEditObjective(currentProfile, target)) {
      return;
    }
    const updated = await objectivesService.updateObjective(
      company.id,
      currentProfile,
      target,
      patch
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile || currentProfile.role !== 'gerente') return;
    await objectivesService.deleteObjective(company.id, currentProfile, obj.id, obj.title);
    set((s) => ({
      objectives: s.objectives.filter((o) => o.id !== obj.id),
    }));
    get().pushToast({ title: 'Meta eliminada', description: obj.title, tone: 'neutral' });
  },

  insertAITasksForObjective: async (objectiveId, tasks) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    const selected = tasks.filter((t) => t.selected !== false);
    if (selected.length === 0) return;

    const inserted = await tasksService.createTasksBatch(
      company.id,
      currentProfile,
      objectiveId,
      selected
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    const created = await tasksService.createTask(company.id, currentProfile, payload);
    set((s) => ({ tasks: [created, ...s.tasks] }));
    await get().refreshWorkspaceData();
    get().pushToast({
      title: 'Tarea registrada',
      description: 'Requiere evidencia visual y aprobación superior para cerrarse.',
      tone: 'ok',
    });
  },

  reassignTask: async (taskId, assignedTo, departmentId) => {
    const { currentProfile, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    try {
      const updated = await tasksService.updateTaskAssignment(
        currentProfile,
        task,
        assignedTo,
        departmentId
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

  transitionTaskStatus: async (taskId, nextStatus) => {
    const { currentProfile, tasks, objectives, taskComments, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === nextStatus) return;

    // Interceptar entrega del operario: abrir modal obligatorio de Entrega y Evidencia
    if (
      currentProfile.role === 'operario' &&
      (nextStatus === 'en_validacion' || nextStatus === 'completado')
    ) {
      set({ evidenceModalTaskId: taskId });
      return;
    }

    try {
      const { task: updated } = await tasksService.transitionTaskStatus(
        currentProfile,
        task,
        nextStatus,
        profiles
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
            : 'Aprobación registrada en PostgreSQL.',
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
    const { currentProfile, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const { task: updated, evidences } = await tasksService.submitTaskWithEvidence(
      currentProfile,
      task,
      files,
      note,
      profiles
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
  },

  approveTask: async (taskId) => {
    await get().transitionTaskStatus(taskId, 'completado');
  },

  rejectTask: async (taskId, reason) => {
    const { currentProfile, tasks, profiles } = get();
    if (!currentProfile) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    try {
      const updated = await tasksService.rejectTask(currentProfile, task, reason, profiles);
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
    const { currentProfile } = get();
    if (!currentProfile) return;
    try {
      await tasksService.deleteTask(currentProfile, task);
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
      get().pushToast({
        title: 'No se pudo publicar el mensaje',
        description: err instanceof Error ? err.message : 'Error al guardar comentario.',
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return null;
    try {
      const { channel, members } = await chatService.createChannel(
        company.id,
        currentProfile,
        payload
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    try {
      const updated = await chatService.updateChannel(
        company.id,
        currentProfile,
        channelId,
        patch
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

  deleteChatChannel: async (channel) => {
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    try {
      await chatService.deleteChannel(company.id, currentProfile, channel);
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
    const { company, currentProfile, profiles } = get();
    if (!company || !currentProfile) return;
    try {
      const member = await chatService.addChannelMember(
        company.id,
        currentProfile,
        channelId,
        userId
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;
    try {
      await chatService.removeChannelMember(company.id, currentProfile, channelId, userId);
      set((s) => ({
        chatMembers: s.chatMembers.filter(
          (m) => !(m.channel_id === channelId && m.user_id === userId)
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
    const { company, currentProfile } = get();
    if (!company || !currentProfile) return;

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
