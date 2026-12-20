import { getSupabaseClient } from './supabaseClient';
import { teamService } from './teamService';
import {
  MetricUnit,
  Objective,
  ObjectiveStatus,
  RolePermissions,
  Task,
  TaskComment,
  UserProfile,
} from '../types/stre';

export function canUserCreateObjective(
  user: UserProfile | null,
  perms?: RolePermissions
): boolean {
  if (!user) return false;
  if (perms) {
    if (!perms.manage_objectives) return false;
    return perms.view_all_kpis || perms.manage_company || Boolean(user.department_id);
  }
  if (user.role === 'gerente') return true;
  if (user.role === 'jefe') return Boolean(user.department_id);
  return false;
}

export function canUserEditObjective(
  user: UserProfile | null,
  objective: Pick<Objective, 'department_id'>,
  perms?: RolePermissions
): boolean {
  if (!user) return false;
  if (perms) {
    if (!perms.manage_objectives) return false;
    if (perms.view_all_kpis || perms.manage_company) return true;
    return Boolean(user.department_id && objective.department_id === user.department_id);
  }
  if (user.role === 'gerente') return true;
  if (user.role === 'jefe') {
    return Boolean(user.department_id && objective.department_id === user.department_id);
  }
  return false;
}

export function computeObjectiveProgress(
  objective: Pick<Objective, 'current_value' | 'target_value'>
): number {
  const target = Number(objective.target_value);
  const current = Number(objective.current_value);
  if (!Number.isFinite(target) || !Number.isFinite(current) || target <= 0) return 0;
  return Math.max(0, Math.min(100, Number(((current / target) * 100).toFixed(1))));
}

/**
 * Detección automática de riesgo basada en progreso actual, fecha límite
 * y presencia de bloqueos operativos activos en tareas vinculadas.
 */
export function evaluateObjectiveStatus(
  progressPct: number,
  deadline: string,
  hasActiveBlockerOrOverdue = false
): ObjectiveStatus {
  if (progressPct >= 100) return 'completed';
  if (hasActiveBlockerOrOverdue) return 'at_risk';

  const today = new Date().toISOString().slice(0, 10);
  const daysLeft = Math.ceil(
    (new Date(deadline).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
  );
  if (daysLeft < 0) return 'at_risk';
  if (daysLeft <= 10 && progressPct < 75) return 'at_risk';
  if (daysLeft <= 21 && progressPct < 45) return 'at_risk';
  return 'active';
}

export function deriveObjectivesWithLiveRisk(
  objectives: Objective[],
  tasks: Task[],
  comments: TaskComment[]
): Objective[] {
  const today = new Date().toISOString().slice(0, 10);
  const blockedTaskIds = new Set(
    comments.filter((c) => c.type === 'bloqueo').map((c) => c.task_id)
  );

  return objectives.map((obj) => {
    const linked = tasks.filter((t) => t.objective_id === obj.id);
    const hasRiskTask = linked.some(
      (t) => t.status !== 'completado' && (t.due_date < today || blockedTaskIds.has(t.id))
    );
    const pct = computeObjectiveProgress(obj);
    return {
      ...obj,
      target_value: Number(obj.target_value),
      current_value: Number(obj.current_value),
      status: evaluateObjectiveStatus(pct, obj.deadline, hasRiskTask),
    };
  });
}

export const objectivesService = {
  async listObjectives(companyId: string): Promise<Objective[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('objectives')
      .select('*')
      .eq('company_id', companyId)
      .order('deadline', { ascending: true });
    if (error) throw new Error(error.message);

    return ((data ?? []) as Objective[]).map((obj) => ({
      ...obj,
      target_value: Number(obj.target_value),
      current_value: Number(obj.current_value),
      status: evaluateObjectiveStatus(computeObjectiveProgress(obj), obj.deadline),
    }));
  },

  async createObjective(
    companyId: string,
    actor: UserProfile,
    payload: {
      title: string;
      description: string;
      department_id: string | null;
      owner_id: string | null;
      metric_unit: MetricUnit;
      target_value: number;
      current_value: number;
      deadline: string;
    },
    perms?: RolePermissions
  ): Promise<Objective> {
    if (!canUserCreateObjective(actor, perms)) {
      throw new Error('No tienes permiso para crear metas.');
    }

    const isGlobalScope = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';
    const effectiveDeptId = isGlobalScope ? payload.department_id : actor.department_id;

    const supabase = getSupabaseClient();
    const pct = computeObjectiveProgress({
      current_value: payload.current_value,
      target_value: payload.target_value,
    });
    const status = evaluateObjectiveStatus(pct, payload.deadline);

    const { data, error } = await supabase
      .from('objectives')
      .insert({
        company_id: companyId,
        department_id: effectiveDeptId,
        owner_id: payload.owner_id,
        title: payload.title.trim(),
        description: payload.description.trim(),
        metric_unit: payload.metric_unit,
        target_value: payload.target_value,
        current_value: payload.current_value,
        deadline: payload.deadline,
        status,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const created = data as Objective;
    await teamService.logAudit(
      companyId,
      actor.id,
      `Meta creada: ${created.title}`,
      'objective',
      created.id
    );
    return {
      ...created,
      target_value: Number(created.target_value),
      current_value: Number(created.current_value),
    };
  },

  async updateObjective(
    companyId: string,
    actor: UserProfile,
    objective: Objective,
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
    >,
    perms?: RolePermissions
  ): Promise<Objective> {
    if (!canUserEditObjective(actor, objective, perms)) {
      throw new Error('No tienes permiso para editar esta meta.');
    }

    const nextTarget = patch.target_value ?? objective.target_value;
    const nextCurrent = patch.current_value ?? objective.current_value;
    const nextDeadline = patch.deadline ?? objective.deadline;
    const computedStatus =
      patch.status ??
      evaluateObjectiveStatus(
        computeObjectiveProgress({ current_value: nextCurrent, target_value: nextTarget }),
        nextDeadline
      );

    const isGlobalScope = perms
      ? perms.view_all_kpis || perms.manage_company
      : actor.role === 'gerente';

    const safePatch = {
      ...patch,
      department_id: !isGlobalScope
        ? actor.department_id
        : patch.department_id !== undefined
          ? patch.department_id
          : objective.department_id,
      status: computedStatus,
    };

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('objectives')
      .update(safePatch)
      .eq('id', objective.id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = data as Objective;
    await teamService.logAudit(
      companyId,
      actor.id,
      `Meta actualizada: ${updated.title}`,
      'objective',
      updated.id
    );
    return {
      ...updated,
      target_value: Number(updated.target_value),
      current_value: Number(updated.current_value),
    };
  },

  async deleteObjective(
    companyId: string,
    actor: UserProfile,
    objectiveId: string,
    title: string,
    perms?: RolePermissions
  ): Promise<void> {
    const allowed = perms ? perms.manage_objectives : actor.role === 'gerente';
    if (!allowed) {
      throw new Error('No tienes permiso para eliminar metas.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('objectives')
      .delete()
      .eq('id', objectiveId)
      .eq('company_id', companyId);
    if (error) throw new Error(error.message);
    await teamService.logAudit(
      companyId,
      actor.id,
      `Meta eliminada: ${title}`,
      'objective',
      objectiveId
    );
  },

  /**
   * Sincroniza en cliente el progreso y estado de riesgo de una meta a partir
   * de sus tareas vinculadas y comentarios tipo bloqueo.
   */
  computeSyncedObjective(
    objective: Objective,
    linkedTasks: Task[],
    comments: TaskComment[] = []
  ): Objective {
    const today = new Date().toISOString().slice(0, 10);
    const blockedTaskIds = new Set(
      comments.filter((c) => c.type === 'bloqueo').map((c) => c.task_id)
    );
    const hasRiskTask = linkedTasks.some(
      (t) => t.status !== 'completado' && (t.due_date < today || blockedTaskIds.has(t.id))
    );

    if (linkedTasks.length === 0) {
      const pct = computeObjectiveProgress(objective);
      return {
        ...objective,
        status: evaluateObjectiveStatus(pct, objective.deadline, false),
      };
    }

    const done = linkedTasks.filter((t) => t.status === 'completado').length;
    const raw = (objective.target_value * done) / linkedTasks.length;
    const isWhole =
      objective.metric_unit === 'moneda' ||
      objective.metric_unit === 'unidades' ||
      objective.target_value >= 1000;
    const current_value = isWhole ? Math.round(raw) : Number(raw.toFixed(1));
    const pct = computeObjectiveProgress({ current_value, target_value: objective.target_value });
    return {
      ...objective,
      current_value,
      status: evaluateObjectiveStatus(pct, objective.deadline, hasRiskTask),
    };
  },
};
