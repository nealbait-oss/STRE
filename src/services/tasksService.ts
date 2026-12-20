import { getSupabaseClient } from './supabaseClient';
import { getDirectSupervisor, teamService } from './teamService';
import { evidenceService } from './evidenceService';
import {
  canRoleControlRoleId,
  getRoleRankOrder,
  isCompanyOwner,
  resolveUserPermissions,
  resolveUserRole,
} from './rolesService';
import {
  CommentType,
  Company,
  CompanyRole,
  RolePermissions,
  Task,
  TaskChecklistItem,
  TaskComment,
  TaskEvidence,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  UserProfile,
} from '../types/stre';

export function formatTaskCode(taskId: string): string {
  return `#T-${taskId.slice(0, 4).toUpperCase()}`;
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRecurrenceLabel(rule?: TaskRecurrence): string | null {
  if (rule === 'daily') return 'Diaria';
  if (rule === 'weekly') return 'Semanal';
  if (rule === 'monthly') return 'Mensual';
  return null;
}

export function canAssignTaskToMember(
  actor: UserProfile,
  target: UserProfile,
  roles?: CompanyRole[],
  perms?: RolePermissions,
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (isCompanyOwner(actor, company)) return true;
  if (target.id === actor.id) return true;

  const effectivePerms = perms ?? resolveUserPermissions(actor, roles ?? [], company);
  if (!effectivePerms.assign_tasks) return false;

  // Nadie por debajo o igual puede asignar tareas sobre el propietario
  if (isCompanyOwner(target, company)) return false;

  if (roles && roles.length > 0) {
    const actorRank = getRoleRankOrder(actor, roles, company);
    const targetRank = getRoleRankOrder(target, roles, company);
    if (actorRank <= targetRank) return false;

    const actorRole = resolveUserRole(actor, roles);
    const targetRole = resolveUserRole(target, roles);
    if (
      actorRole &&
      targetRole &&
      target.reports_to !== actor.id &&
      !canRoleControlRoleId(actorRole, targetRole, false, effectivePerms, false)
    ) {
      return false;
    }
  }

  const isGlobal = effectivePerms.view_all_kpis || effectivePerms.manage_company;
  if (isGlobal) return true;

  return (
    (Boolean(actor.department_id) && target.department_id === actor.department_id) ||
    target.reports_to === actor.id
  );
}

export function canUserApproveTask(
  user: UserProfile,
  task: Task,
  profiles?: UserProfile[],
  perms?: RolePermissions,
  roles?: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  // Excepción única en la cima: el creador de la empresa (owner_id) puede validar cualquier tarea, incluso propia
  if (isCompanyOwner(user, company)) return true;

  const effectivePerms = perms ?? resolveUserPermissions(user, roles ?? [], company);
  if (!effectivePerms.approve_tasks) return false;

  // Prohibición estricta de auto-aprobación (ni Operario, ni Jefe, ni Gerente subordinado)
  if (task.assigned_to && task.assigned_to === user.id) {
    return false;
  }

  const userRank = getRoleRankOrder(user, roles ?? [], company);
  const assignee =
    profiles && task.assigned_to ? profiles.find((p) => p.id === task.assigned_to) ?? null : null;

  // Protección absoluta sobre tareas asignadas al creador o a pares/superiores jerárquicos
  if (assignee) {
    if (isCompanyOwner(assignee, company)) return false;

    const assigneeRank = getRoleRankOrder(assignee, roles ?? [], company);
    if (userRank <= assigneeRank) return false;

    if (roles && roles.length > 0) {
      const userRole = resolveUserRole(user, roles);
      const assigneeRole = resolveUserRole(assignee, roles);
      if (
        !effectivePerms.view_all_kpis &&
        userRole &&
        assigneeRole &&
        assignee.reports_to !== user.id &&
        !canRoleControlRoleId(userRole, assigneeRole, false, effectivePerms, false)
      ) {
        return false;
      }
    }
  } else if (task.assigned_to && userRank <= 10) {
    return false;
  }

  const isGlobal = effectivePerms.view_all_kpis || effectivePerms.manage_company;
  if (isGlobal) return true;
  if (userRank >= 100) return true;
  if (user.department_id && task.department_id === user.department_id) return true;

  if (profiles && task.assigned_to) {
    const supervisor = getDirectSupervisor(profiles, task.assigned_to);
    if (supervisor?.id === user.id) return true;

    if (
      assignee &&
      userRank > getRoleRankOrder(assignee, roles ?? [], company)
    ) {
      return true;
    }
  }
  return false;
}

export function canUserManageTask(
  user: UserProfile,
  task: Task,
  profiles?: UserProfile[],
  perms?: RolePermissions,
  roles?: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (task.assigned_to === user.id || isCompanyOwner(user, company)) return true;

  const effectivePerms = perms ?? resolveUserPermissions(user, roles ?? [], company);
  const hasLeadPerm = effectivePerms.assign_tasks || effectivePerms.approve_tasks;
  if (!hasLeadPerm) return false;

  const assignee =
    profiles && task.assigned_to ? profiles.find((p) => p.id === task.assigned_to) ?? null : null;

  if (assignee && assignee.id !== user.id) {
    if (isCompanyOwner(assignee, company)) return false;
    if (roles && roles.length > 0) {
      const userRank = getRoleRankOrder(user, roles, company);
      const assigneeRank = getRoleRankOrder(assignee, roles, company);
      if (userRank <= assigneeRank) return false;
    }
  }

  const isGlobal = effectivePerms.view_all_kpis || effectivePerms.manage_company;
  if (isGlobal) return true;
  if (roles && getRoleRankOrder(user, roles, company) >= 100) return true;
  if (user.department_id && task.department_id === user.department_id) return true;

  if (profiles && task.assigned_to) {
    const supervisor = getDirectSupervisor(profiles, task.assigned_to);
    if (supervisor?.id === user.id) return true;

    if (
      roles &&
      assignee &&
      getRoleRankOrder(user, roles, company) > getRoleRankOrder(assignee, roles, company)
    ) {
      return true;
    }
  }
  return false;
}

export function isTaskOverdue(
  task: Pick<Task, 'status' | 'due_date' | 'due_time'>,
  now: Date = new Date()
): boolean {
  if (task.status === 'completado') return false;
  const today = getLocalIsoDate(now);
  if (task.due_date < today) return true;
  if (task.due_date === today && task.due_time) {
    const m = task.due_time.trim().match(/^(\d{1,2}):(\d{2})/);
    if (m) {
      const hh = m[1].padStart(2, '0');
      const mm = m[2];
      const dueDateTime = new Date(`${task.due_date}T${hh}:${mm}:00`);
      if (!Number.isNaN(dueDateTime.getTime())) {
        return now.getTime() > dueDateTime.getTime();
      }
    }
  }
  return false;
}

export function isTaskDueSoon(task: Pick<Task, 'status' | 'due_date'>, withinDays = 2): boolean {
  if (task.status === 'completado') return false;
  const today = getLocalIsoDate();
  const diffDays = Math.ceil(
    (new Date(task.due_date).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
  );
  return diffDays >= 0 && diffDays <= withinDays;
}

export function isTaskAtRisk(
  task: Pick<Task, 'id' | 'status' | 'due_date' | 'due_time'>,
  comments: TaskComment[] = []
): boolean {
  if (task.status === 'completado') return false;
  if (isTaskOverdue(task) || isTaskDueSoon(task, 2)) return true;
  return comments.some((c) => c.task_id === task.id && c.type === 'bloqueo');
}

export function normalizeTaskRow(t: Record<string, unknown>): Task {
  const rawRec = t.recurrence_rule;
  const recurrence_rule: TaskRecurrence =
    rawRec === 'daily' || rawRec === 'weekly' || rawRec === 'monthly' ? rawRec : 'none';
  const rawDueTime = typeof t.due_time === 'string' ? t.due_time.slice(0, 5) : null;

  return {
    ...(t as unknown as Task),
    rejection_count: Number(t.rejection_count ?? 0),
    approved_at: (t.approved_at as string | null) ?? null,
    submitted_for_validation_at: (t.submitted_for_validation_at as string | null) ?? null,
    recurrence_rule,
    parent_recurring_id: (t.parent_recurring_id as string | null) ?? null,
    sla_hours: Number(t.sla_hours ?? 24),
    due_time: rawDueTime,
  };
}

function isMissingColumnError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    low.includes('does not exist') ||
    low.includes('schema cache') ||
    low.includes('pgrst204')
  );
}

export const tasksService = {
  async listTasks(companyId: string): Promise<Task[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('company_id', companyId)
      .order('due_date', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(normalizeTaskRow);
  },

  async createTask(
    companyId: string,
    actor: UserProfile,
    payload: {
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
    },
    perms?: RolePermissions
  ): Promise<Task> {
    const canAssign = perms ? perms.assign_tasks : actor.role !== 'operario';
    if (!canAssign) {
      throw new Error('Tu rol no tiene permiso para crear tareas.');
    }

    const isGlobalScope = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';
    const effectiveDept = isGlobalScope ? payload.department_id : actor.department_id;

    const baseRow = {
      company_id: companyId,
      objective_id: payload.objective_id,
      department_id: effectiveDept,
      assigned_to: payload.assigned_to,
      created_by: actor.id,
      title: payload.title.trim(),
      description: payload.description.trim(),
      priority: payload.priority,
      status: 'pendiente' as TaskStatus,
      requires_approval: payload.requires_approval ?? true,
      due_date: payload.due_date,
    };

    const extendedRow = {
      ...baseRow,
      due_time: payload.due_time?.trim() || null,
      recurrence_rule: payload.recurrence_rule ?? 'none',
      sla_hours: payload.sla_hours && payload.sla_hours > 0 ? payload.sla_hours : 24,
    };

    const supabase = getSupabaseClient();
    let { data, error } = await supabase
      .from('tasks')
      .insert(extendedRow)
      .select('*')
      .single();

    if (error && isMissingColumnError(error.message)) {
      const retry = await supabase.from('tasks').insert(baseRow).select('*').single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw new Error(error.message);
    const created = normalizeTaskRow(data as Record<string, unknown>);

    if (payload.checklistItems && payload.checklistItems.length > 0) {
      const cleanItems = payload.checklistItems
        .map((it, idx) => ({
          task_id: created.id,
          title: it.title.trim(),
          is_completed: false,
          is_required: it.is_required,
          position: idx,
        }))
        .filter((it) => it.title.length > 0);

      if (cleanItems.length > 0) {
        try {
          await supabase.from('task_checklists').insert(cleanItems);
        } catch {
          // Graceful degradation before checklist SQL migration is run
        }
      }
    }

    await teamService.logAudit(
      companyId,
      actor.id,
      `Tarea creada: ${created.title}`,
      'task',
      created.id
    );
    return created;
  },

  async createTasksBatch(
    companyId: string,
    actor: UserProfile,
    objectiveId: string,
    rows: {
      title: string;
      description: string;
      assigned_to: string | null;
      department_id: string | null;
      priority: TaskPriority;
      requires_approval: boolean;
      due_date: string;
    }[],
    perms?: RolePermissions
  ): Promise<Task[]> {
    const canAssign = perms ? perms.assign_tasks : actor.role !== 'operario';
    if (!canAssign) {
      throw new Error('Permiso insuficiente para insertar tareas en lote.');
    }

    const isGlobalScope = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';

    const supabase = getSupabaseClient();
    const inserts = rows.map((r) => ({
      company_id: companyId,
      objective_id: objectiveId,
      department_id: isGlobalScope ? r.department_id : actor.department_id,
      assigned_to: r.assigned_to,
      created_by: actor.id,
      title: r.title.trim(),
      description: r.description.trim(),
      priority: r.priority,
      status: 'pendiente' as TaskStatus,
      requires_approval: true,
      due_date: r.due_date,
    }));

    const { data, error } = await supabase.from('tasks').insert(inserts).select('*');
    if (error) throw new Error(error.message);
    const created = ((data ?? []) as Record<string, unknown>[]).map(normalizeTaskRow);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Desglose IA insertado: ${created.length} tareas vinculadas a la meta`,
      'objective',
      objectiveId
    );
    return created;
  },

  async updateTaskAssignment(
    actor: UserProfile,
    task: Task,
    assignedTo: string | null,
    departmentId: string | null,
    perms?: RolePermissions,
    profiles?: UserProfile[],
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<Task> {
    const canAssign = perms ? perms.assign_tasks : actor.role !== 'operario';
    if (!canAssign) {
      throw new Error('Tu rol no tiene permiso para reasignar tareas.');
    }
    if (!canUserManageTask(actor, task, profiles, perms, roles, company)) {
      throw new Error('No tienes jerarquía suficiente para reasignar esta tarea.');
    }
    const isGlobalScope = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';
    const effectiveDept = isGlobalScope ? departmentId : actor.department_id;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('tasks')
      .update({
        assigned_to: assignedTo,
        department_id: effectiveDept,
      })
      .eq('id', task.id)
      .eq('company_id', task.company_id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    await teamService.logAudit(
      task.company_id,
      actor.id,
      `Tarea reasignada: ${task.title}`,
      'task',
      task.id
    );
    return normalizeTaskRow(data as Record<string, unknown>);
  },

  async reassignPendingTasksBulk(
    companyId: string,
    actor: UserProfile,
    candidateTasks: Task[],
    targetProfile: UserProfile,
    perms?: RolePermissions,
    profiles?: UserProfile[],
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<Task[]> {
    if (targetProfile.is_active === false) {
      throw new Error('El colaborador seleccionado no está activo.');
    }
    if (!canAssignTaskToMember(actor, targetProfile, roles, perms, company)) {
      throw new Error(
        'No tienes autoridad jerárquica o permiso para reasignar tareas a este colaborador.'
      );
    }

    const eligible = candidateTasks.filter(
      (t) =>
        (t.status === 'pendiente' || t.status === 'en_curso') &&
        canUserManageTask(actor, t, profiles, perms, roles, company)
    );
    if (eligible.length === 0) {
      throw new Error('No hay tareas pendientes o en curso gestionables para reasignar.');
    }

    const effectivePerms = perms ?? resolveUserPermissions(actor, roles ?? [], company);
    const isGlobalScope = effectivePerms.view_all_kpis || effectivePerms.manage_company;

    const patch: Record<string, unknown> = { assigned_to: targetProfile.id };
    if (isGlobalScope && targetProfile.department_id) {
      patch.department_id = targetProfile.department_id;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('tasks')
      .update(patch)
      .in(
        'id',
        eligible.map((t) => t.id)
      )
      .eq('company_id', companyId)
      .select('*');

    if (error) throw new Error(error.message);
    const updated = ((data ?? []) as Record<string, unknown>[]).map(normalizeTaskRow);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Reasignación masiva: ${updated.length} tarea(s) pendiente(s) transferida(s) a ${targetProfile.full_name}`,
      'task',
      updated[0]?.id ?? null
    );
    return updated;
  },

  /**
   * Flujo obligatorio de entrega con evidencia visual:
   * 1) Sube al menos 1 captura a Supabase Storage (bucket 'task-evidences').
   * 2) Registra filas en public.task_evidences.
   * 3) Cambia estado de la tarea a 'en_validacion'.
   */
  async submitTaskWithEvidence(
    actor: UserProfile,
    task: Task,
    files: File[],
    note: string,
    profiles?: UserProfile[],
    perms?: RolePermissions,
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<{ task: Task; evidences: TaskEvidence[] }> {
    if (!canUserManageTask(actor, task, profiles, perms, roles, company)) {
      throw new Error('No tienes permiso para entregar esta tarea.');
    }
    if (files.length === 0) {
      throw new Error('Debes adjuntar al menos 1 captura de evidencia para enviar a validación.');
    }

    const evidences = await evidenceService.submitTaskEvidences(
      task.company_id,
      task.id,
      actor.id,
      files,
      note
    );

    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('tasks')
      .update({
        status: 'en_validacion',
        submitted_for_validation_at: nowIso,
        approved_by: null,
        approved_at: null,
        completed_at: null,
      })
      .eq('id', task.id)
      .eq('company_id', task.company_id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);

    if (note.trim()) {
      await this.addTaskComment(
        task.id,
        actor.id,
        'comentario',
        `Entrega con ${evidences.length} captura(s): ${note.trim()}`
      );
    }

    await teamService.logAudit(
      task.company_id,
      actor.id,
      `Evidencia adjunta (${evidences.length} captura/s) y enviada a validación: ${task.title}`,
      'task',
      task.id
    );

    return { task: normalizeTaskRow(data as Record<string, unknown>), evidences };
  },

  async transitionTaskStatus(
    actor: UserProfile,
    task: Task,
    requestedStatus: TaskStatus,
    profiles?: UserProfile[],
    perms?: RolePermissions,
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<{ task: Task; redirectedToValidation: boolean }> {
    if (!canUserManageTask(actor, task, profiles, perms, roles, company)) {
      throw new Error('No tienes permiso para modificar esta tarea.');
    }

    const canApprove = canUserApproveTask(actor, task, profiles, perms, roles, company);

    if (requestedStatus === 'completado' && !canApprove) {
      if (task.assigned_to === actor.id) {
        throw new Error(
          'No puedes auto-aprobar tu propia tarea. Envíala a validación con evidencia para que la apruebe un superior jerárquico.'
        );
      }
      if (task.status === 'en_validacion') {
        throw new Error('Pendiente de validación por un superior jerárquico.');
      }
      throw new Error(
        'Solo un rango estrictamente superior con permiso de aprobación puede completar y validar esta tarea.'
      );
    }

    if (!canApprove && requestedStatus === 'en_validacion') {
      throw new Error(
        'Adjunta al menos 1 captura en el modal de Entrega y Evidencia para enviar a validación.'
      );
    }

    let nextStatus: TaskStatus = requestedStatus;
    let redirectedToValidation = false;
    let approvedBy = task.approved_by;
    let approvedAt = task.approved_at;
    const nowIso = new Date().toISOString();

    if (requestedStatus === 'completado') {
      if (!canApprove) {
        nextStatus = 'en_validacion';
        redirectedToValidation = true;
      } else {
        approvedBy = actor.id;
        approvedAt = nowIso;
      }
    }

    const completedAt = nextStatus === 'completado' ? nowIso : null;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('tasks')
      .update({
        status: nextStatus,
        approved_by: nextStatus === 'completado' ? approvedBy : null,
        approved_at: nextStatus === 'completado' ? approvedAt : null,
        submitted_for_validation_at:
          nextStatus === 'en_validacion'
            ? nowIso
            : task.submitted_for_validation_at,
        completed_at: completedAt,
      })
      .eq('id', task.id)
      .eq('company_id', task.company_id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = normalizeTaskRow(data as Record<string, unknown>);

    await teamService.logAudit(
      task.company_id,
      actor.id,
      nextStatus === 'completado'
        ? `Tarea aprobada y completada: ${task.title}`
        : `Estado actualizado (${nextStatus}): ${task.title}`,
      'task',
      task.id
    );

    return { task: updated, redirectedToValidation };
  },

  async rejectTask(
    actor: UserProfile,
    task: Task,
    reason: string,
    profiles?: UserProfile[],
    perms?: RolePermissions,
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<Task> {
    if (!canUserApproveTask(actor, task, profiles, perms, roles, company)) {
      throw new Error('No tienes permiso para observar y devolver esta tarea.');
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      throw new Error('Debes indicar el motivo de la observación para devolver la tarea.');
    }

    const supabase = getSupabaseClient();
    const nextRejections = Number(task.rejection_count ?? 0) + 1;
    const { data, error } = await supabase
      .from('tasks')
      .update({
        status: 'en_curso',
        approved_by: null,
        approved_at: null,
        completed_at: null,
        rejection_count: nextRejections,
      })
      .eq('id', task.id)
      .eq('company_id', task.company_id)
      .select('*')
      .single();

    if (error) throw new Error(error.message);

    await this.addTaskComment(
      task.id,
      actor.id,
      'comentario',
      `Observada y devuelta (#${nextRejections}): ${cleanReason}`
    );

    await teamService.logAudit(
      task.company_id,
      actor.id,
      `Tarea devuelta a en_curso con observación: ${task.title}`,
      'task',
      task.id
    );

    return normalizeTaskRow(data as Record<string, unknown>);
  },

  async deleteTask(
    actor: UserProfile,
    task: Task,
    perms?: RolePermissions,
    profiles?: UserProfile[],
    roles?: CompanyRole[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<void> {
    const canDelete = perms ? perms.assign_tasks : actor.role !== 'operario';
    if (!canDelete) {
      throw new Error('Tu rol no tiene permiso para eliminar tareas.');
    }
    if (!canUserManageTask(actor, task, profiles, perms, roles, company)) {
      throw new Error('No tienes jerarquía suficiente para eliminar esta tarea.');
    }
    const isGlobal = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';
    if (!isGlobal && task.department_id !== actor.department_id) {
      throw new Error('Solo puedes eliminar tareas de tu departamento.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', task.id)
      .eq('company_id', task.company_id);
    if (error) throw new Error(error.message);

    await teamService.logAudit(
      task.company_id,
      actor.id,
      `Tarea eliminada: ${task.title}`,
      'task',
      task.id
    );
  },

  async listCompanyComments(taskIds: string[]): Promise<TaskComment[]> {
    if (taskIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_comments')
      .select('*')
      .in('task_id', taskIds)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as TaskComment[];
  },

  async addTaskComment(
    taskId: string,
    authorId: string,
    type: CommentType,
    content: string
  ): Promise<TaskComment> {
    const trimmed = content.trim();
    if (!trimmed) throw new Error('El contenido del mensaje no puede estar vacío.');

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_comments')
      .insert({
        task_id: taskId,
        author_id: authorId,
        type,
        content: trimmed,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data as TaskComment;
  },

  // ---------------------------------------------------------------------------
  // CHECKLISTS OPERATIVOS POR TAREA (public.task_checklists)
  // ---------------------------------------------------------------------------
  async listCompanyChecklists(taskIds: string[]): Promise<TaskChecklistItem[]> {
    if (taskIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_checklists')
      .select('*')
      .in('task_id', taskIds)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as TaskChecklistItem[];
  },

  async addChecklistItem(
    taskId: string,
    title: string,
    isRequired = true,
    position = 0
  ): Promise<TaskChecklistItem> {
    const cleanTitle = title.trim();
    if (!cleanTitle) throw new Error('El paso del checklist no puede estar vacío.');

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_checklists')
      .insert({
        task_id: taskId,
        title: cleanTitle,
        is_completed: false,
        is_required: isRequired,
        position,
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingColumnError(error.message) || error.message.toLowerCase().includes('task_checklists')) {
        throw new Error(
          'Falta ejecutar la migración SQL en Supabase para habilitar checklists operativos.'
        );
      }
      throw new Error(error.message);
    }
    return data as TaskChecklistItem;
  },

  async toggleChecklistItem(
    itemId: string,
    isCompleted: boolean,
    userId: string
  ): Promise<TaskChecklistItem> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_checklists')
      .update({
        is_completed: isCompleted,
        completed_by: isCompleted ? userId : null,
        completed_at: isCompleted ? new Date().toISOString() : null,
      })
      .eq('id', itemId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data as TaskChecklistItem;
  },

  async deleteChecklistItem(itemId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('task_checklists').delete().eq('id', itemId);
    if (error) throw new Error(error.message);
  },
};
