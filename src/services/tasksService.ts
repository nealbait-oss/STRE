import { getSupabaseClient } from './supabaseClient';
import { getDirectSupervisor, teamService } from './teamService';
import { evidenceService } from './evidenceService';
import {
  CommentType,
  Task,
  TaskComment,
  TaskEvidence,
  TaskPriority,
  TaskStatus,
  UserProfile,
} from '../types/stre';

export function formatTaskCode(taskId: string): string {
  return `#T-${taskId.slice(0, 4).toUpperCase()}`;
}

export function canUserApproveTask(
  user: UserProfile,
  task: Task,
  profiles?: UserProfile[]
): boolean {
  if (user.role === 'gerente') return true;
  if (user.role === 'jefe') {
    if (user.department_id && task.department_id === user.department_id) return true;
    if (profiles && task.assigned_to) {
      const supervisor = getDirectSupervisor(profiles, task.assigned_to);
      if (supervisor?.id === user.id) return true;
    }
  }
  return false;
}

export function canUserManageTask(
  user: UserProfile,
  task: Task,
  profiles?: UserProfile[]
): boolean {
  if (user.role === 'gerente') return true;
  if (user.role === 'jefe') {
    if (user.department_id && task.department_id === user.department_id) return true;
    if (task.assigned_to === user.id) return true;
    if (profiles && task.assigned_to) {
      const supervisor = getDirectSupervisor(profiles, task.assigned_to);
      if (supervisor?.id === user.id) return true;
    }
    return false;
  }
  return task.assigned_to === user.id;
}

export function isTaskOverdue(task: Pick<Task, 'status' | 'due_date'>): boolean {
  if (task.status === 'completado') return false;
  const today = new Date().toISOString().slice(0, 10);
  return task.due_date < today;
}

export function isTaskDueSoon(task: Pick<Task, 'status' | 'due_date'>, withinDays = 2): boolean {
  if (task.status === 'completado') return false;
  const today = new Date().toISOString().slice(0, 10);
  const diffDays = Math.ceil(
    (new Date(task.due_date).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
  );
  return diffDays >= 0 && diffDays <= withinDays;
}

export function isTaskAtRisk(
  task: Pick<Task, 'id' | 'status' | 'due_date'>,
  comments: TaskComment[] = []
): boolean {
  if (task.status === 'completado') return false;
  if (isTaskOverdue(task) || isTaskDueSoon(task, 2)) return true;
  return comments.some((c) => c.task_id === task.id && c.type === 'bloqueo');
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
    return ((data ?? []) as Task[]).map((t) => ({
      ...t,
      rejection_count: Number(t.rejection_count ?? 0),
      approved_at: t.approved_at ?? null,
      submitted_for_validation_at: t.submitted_for_validation_at ?? null,
    }));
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
    }
  ): Promise<Task> {
    if (actor.role === 'operario') {
      throw new Error('Los operarios no tienen permiso para crear tareas.');
    }

    const effectiveDept =
      actor.role === 'jefe' ? actor.department_id : payload.department_id;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        company_id: companyId,
        objective_id: payload.objective_id,
        department_id: effectiveDept,
        assigned_to: payload.assigned_to,
        created_by: actor.id,
        title: payload.title.trim(),
        description: payload.description.trim(),
        priority: payload.priority,
        status: 'pendiente',
        requires_approval: payload.requires_approval ?? true,
        due_date: payload.due_date,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const created = data as Task;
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
    }[]
  ): Promise<Task[]> {
    if (actor.role !== 'gerente' && actor.role !== 'jefe') {
      throw new Error('Permiso insuficiente para insertar tareas en lote.');
    }

    const supabase = getSupabaseClient();
    const inserts = rows.map((r) => ({
      company_id: companyId,
      objective_id: objectiveId,
      department_id: actor.role === 'jefe' ? actor.department_id : r.department_id,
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
    const created = (data ?? []) as Task[];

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
    departmentId: string | null
  ): Promise<Task> {
    if (actor.role === 'operario') {
      throw new Error('Los operarios no pueden reasignar tareas.');
    }
    const effectiveDept = actor.role === 'jefe' ? actor.department_id : departmentId;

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
    return data as Task;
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
    profiles?: UserProfile[]
  ): Promise<{ task: Task; evidences: TaskEvidence[] }> {
    if (!canUserManageTask(actor, task, profiles)) {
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

    return { task: data as Task, evidences };
  },

  async transitionTaskStatus(
    actor: UserProfile,
    task: Task,
    requestedStatus: TaskStatus,
    profiles?: UserProfile[]
  ): Promise<{ task: Task; redirectedToValidation: boolean }> {
    if (!canUserManageTask(actor, task, profiles)) {
      throw new Error('No tienes permiso para modificar esta tarea.');
    }

    // Regla estricta: un operario NUNCA puede pasar una tarea a completado directo
    if (actor.role === 'operario' && (requestedStatus === 'completado' || requestedStatus === 'en_validacion')) {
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
      if (!canUserApproveTask(actor, task, profiles)) {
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
    const updated = data as Task;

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
    profiles?: UserProfile[]
  ): Promise<Task> {
    if (!canUserApproveTask(actor, task, profiles)) {
      throw new Error('Solo el jefe directo, Jefe del área o Gerencia puede devolver esta tarea.');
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

    return data as Task;
  },

  async deleteTask(actor: UserProfile, task: Task): Promise<void> {
    if (actor.role === 'operario') {
      throw new Error('Los operarios no pueden eliminar tareas.');
    }
    if (actor.role === 'jefe' && task.department_id !== actor.department_id) {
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
};
