import { Department, Objective, Task, UserProfile } from '../types/stre';
import { computeObjectiveProgress } from './objectivesService';
import { isTaskOverdue } from './tasksService';

export interface OperarioPerformance {
  profile: UserProfile;
  departmentName: string;
  supervisorName: string | null;
  totalAssigned: number;
  completed: number;
  pendingOrInProgress: number;
  inValidation: number;
  overdue: number;
  complianceRate: number; // % completadas / total asignadas
  onTimeCompleted: number;
  onTimeRate: number; // % de completadas dentro de fecha límite
  firstPassApproved: number;
  firstPassRate: number; // % de completadas sin rechazos (rejection_count === 0)
  totalRejections: number;
}

export interface JefePerformance {
  profile: UserProfile;
  departmentName: string;
  teamSize: number;
  areaTotalTasks: number;
  areaCompletedTasks: number;
  areaEfficiencyRate: number; // % cumplimiento del área/equipo
  pendingValidations: number;
  overdueAreaTasks: number;
  approvedCount: number;
  avgValidationHours: number | null; // horas promedio entre entrega y aprobación
  subordinates: OperarioPerformance[];
}

export interface HierarchyPerformanceTree {
  gerentes: UserProfile[];
  jefes: JefePerformance[];
  unassignedOperarios: OperarioPerformance[];
  allOperarios: OperarioPerformance[];
}

export function computeOperarioPerformance(
  profile: UserProfile,
  allTasks: Task[],
  departments: Department[],
  allProfiles: UserProfile[]
): OperarioPerformance {
  const assigned = allTasks.filter((t) => t.assigned_to === profile.id);
  const completedTasks = assigned.filter((t) => t.status === 'completado');
  const inValidation = assigned.filter((t) => t.status === 'en_validacion').length;
  const pendingOrInProgress = assigned.filter(
    (t) => t.status === 'pendiente' || t.status === 'en_curso'
  ).length;
  const overdue = assigned.filter((t) => isTaskOverdue(t)).length;

  const onTimeCompleted = completedTasks.filter((t) => {
    const finishDate = (t.approved_at || t.completed_at)?.slice(0, 10);
    return !finishDate || finishDate <= t.due_date;
  }).length;

  const firstPassApproved = completedTasks.filter((t) => (t.rejection_count ?? 0) === 0).length;
  const totalRejections = assigned.reduce((acc, t) => acc + (t.rejection_count ?? 0), 0);

  const complianceRate =
    assigned.length > 0 ? Math.round((completedTasks.length / assigned.length) * 100) : 0;
  const onTimeRate =
    completedTasks.length > 0
      ? Math.round((onTimeCompleted / completedTasks.length) * 100)
      : 100;
  const firstPassRate =
    completedTasks.length > 0
      ? Math.round((firstPassApproved / completedTasks.length) * 100)
      : 100;

  const dept = profile.department_id
    ? departments.find((d) => d.id === profile.department_id)
    : null;
  const sup = profile.reports_to
    ? allProfiles.find((p) => p.id === profile.reports_to)
    : null;

  return {
    profile,
    departmentName: dept?.name ?? 'General',
    supervisorName: sup?.full_name ?? null,
    totalAssigned: assigned.length,
    completed: completedTasks.length,
    pendingOrInProgress,
    inValidation,
    overdue,
    complianceRate,
    onTimeCompleted,
    onTimeRate,
    firstPassApproved,
    firstPassRate,
    totalRejections,
  };
}

export function getJefeSubordinates(
  jefe: UserProfile,
  allProfiles: UserProfile[]
): UserProfile[] {
  return allProfiles.filter((p) => {
    if (p.id === jefe.id || p.role !== 'operario') return false;
    if (p.reports_to === jefe.id) return true;
    if (!p.reports_to && jefe.department_id && p.department_id === jefe.department_id) return true;
    return false;
  });
}

export function computeJefePerformance(
  jefe: UserProfile,
  allProfiles: UserProfile[],
  allTasks: Task[],
  departments: Department[]
): JefePerformance {
  const subs = getJefeSubordinates(jefe, allProfiles);
  const subIds = new Set(subs.map((s) => s.id));

  const areaTasks = allTasks.filter((t) => {
    if (jefe.department_id && t.department_id === jefe.department_id) return true;
    if (t.assigned_to && subIds.has(t.assigned_to)) return true;
    return false;
  });

  const areaCompletedTasks = areaTasks.filter((t) => t.status === 'completado').length;
  const pendingValidations = areaTasks.filter((t) => t.status === 'en_validacion').length;
  const overdueAreaTasks = areaTasks.filter((t) => isTaskOverdue(t)).length;
  const areaEfficiencyRate =
    areaTasks.length > 0 ? Math.round((areaCompletedTasks / areaTasks.length) * 100) : 0;

  // Velocidad promedio de validación de tareas aprobadas por este jefe
  const approvedByJefe = allTasks.filter(
    (t) => t.approved_by === jefe.id && t.status === 'completado'
  );
  const durationsHours: number[] = [];
  for (const t of approvedByJefe) {
    const endIso = t.approved_at || t.completed_at;
    const startIso = t.submitted_for_validation_at || t.created_at;
    if (!endIso || !startIso) continue;
    const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
    if (ms >= 0) {
      durationsHours.push(ms / (1000 * 60 * 60));
    }
  }
  const avgValidationHours =
    durationsHours.length > 0
      ? Number((durationsHours.reduce((a, b) => a + b, 0) / durationsHours.length).toFixed(1))
      : null;

  const dept = jefe.department_id
    ? departments.find((d) => d.id === jefe.department_id)
    : null;

  return {
    profile: jefe,
    departmentName: dept?.name ?? 'General',
    teamSize: subs.length,
    areaTotalTasks: areaTasks.length,
    areaCompletedTasks,
    areaEfficiencyRate,
    pendingValidations,
    overdueAreaTasks,
    approvedCount: approvedByJefe.length,
    avgValidationHours,
    subordinates: subs.map((s) =>
      computeOperarioPerformance(s, allTasks, departments, allProfiles)
    ),
  };
}

export function buildHierarchyTree(
  profiles: UserProfile[],
  tasks: Task[],
  departments: Department[]
): HierarchyPerformanceTree {
  const gerentes = profiles.filter((p) => p.role === 'gerente');
  const jefeProfiles = profiles.filter((p) => p.role === 'jefe');
  const jefes = jefeProfiles.map((j) =>
    computeJefePerformance(j, profiles, tasks, departments)
  );

  const assignedOpIds = new Set(jefes.flatMap((j) => j.subordinates.map((s) => s.profile.id)));
  const allOperarios = profiles
    .filter((p) => p.role === 'operario')
    .map((op) => computeOperarioPerformance(op, tasks, departments, profiles));

  const unassignedOperarios = allOperarios.filter((op) => !assignedOpIds.has(op.profile.id));

  return {
    gerentes,
    jefes,
    unassignedOperarios,
    allOperarios,
  };
}

export function formatValidationSpeed(hours: number | null): string {
  if (hours === null) return 'Sin datos';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 24) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

export interface ExecutiveWeeklyPoint {
  idx: number;
  label: string;
  dateRange: string;
  value: number;
  completed: number;
  total: number;
  isCurrentWeek: boolean;
}

export interface ExecutiveAreaComplianceRow {
  id: string;
  name: string;
  doneTasks: number;
  totalTasks: number;
  pendingVal: number;
  overdue: number;
  objectivesCount: number;
  compliancePct: number;
}

function formatShortDateEs(date: Date): string {
  return date
    .toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
    .replace(/\.+$/, '')
    .trim();
}

/**
 * Calcula la evolución semanal real de cumplimiento acumulado sobre tareas (S1..S8,
 * siendo S8 la semana actual en curso). Cada corte mide:
 * (Tareas completadas hasta ese corte / Total de tareas creadas hasta ese corte) * 100.
 */
export function computeExecutiveWeeklySeries(
  tasks: Task[],
  now: Date = new Date()
): ExecutiveWeeklyPoint[] {
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const currentWeekStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + diffToMonday,
    0,
    0,
    0,
    0
  );

  const parsedTasks = tasks.map((t) => {
    const createdRaw = Date.parse(t.created_at);
    const createdMs = Number.isNaN(createdRaw) ? 0 : createdRaw;
    let completedMs: number | null = null;
    if (t.status === 'completado') {
      const doneRaw = Date.parse(t.approved_at || t.completed_at || t.created_at);
      completedMs = Number.isNaN(doneRaw) ? createdMs : doneRaw;
    }
    return {
      isDone: t.status === 'completado',
      createdMs,
      completedMs,
    };
  });

  const series: ExecutiveWeeklyPoint[] = [];

  for (let i = 0; i < 8; i++) {
    const weekStart = new Date(currentWeekStart);
    weekStart.setDate(currentWeekStart.getDate() - (7 - i) * 7);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const isCurrentWeek = i === 7;
    // En S8 usamos Infinity para evitar desfases de segundos entre reloj del navegador y PostgreSQL
    const cutoffMs = isCurrentWeek ? Number.POSITIVE_INFINITY : weekEnd.getTime();

    let total = 0;
    let completed = 0;

    for (const item of parsedTasks) {
      if (item.createdMs <= cutoffMs) {
        total += 1;
        if (item.isDone && item.completedMs !== null && item.completedMs <= cutoffMs) {
          completed += 1;
        }
      }
    }

    const value =
      total > 0 ? Math.min(100, Math.max(0, Math.round((completed / total) * 100))) : 0;

    const dateRange = isCurrentWeek
      ? `${formatShortDateEs(weekStart)} – Hoy`
      : `${formatShortDateEs(weekStart)} – ${formatShortDateEs(weekEnd)}`;

    series.push({
      idx: i,
      label: `S${i + 1}`,
      dateRange,
      value,
      completed,
      total,
      isCurrentWeek,
    });
  }

  return series;
}

function buildAreaComplianceRow(
  id: string,
  name: string,
  deptTasks: Task[],
  deptObjectives: Objective[]
): ExecutiveAreaComplianceRow {
  const doneTasks = deptTasks.filter((t) => t.status === 'completado').length;
  const totalTasks = deptTasks.length;
  const pendingVal = deptTasks.filter((t) => t.status === 'en_validacion').length;
  const overdue = deptTasks.filter((t) => isTaskOverdue(t)).length;
  const objectivesCount = deptObjectives.length;

  const compliancePct =
    totalTasks > 0
      ? Math.round((doneTasks / totalTasks) * 100)
      : objectivesCount > 0
        ? Math.round(
            deptObjectives.reduce((acc, o) => acc + computeObjectiveProgress(o), 0) /
              objectivesCount
          )
        : 0;

  return {
    id,
    name,
    doneTasks,
    totalTasks,
    pendingVal,
    overdue,
    objectivesCount,
    compliancePct: Math.min(100, Math.max(0, compliancePct)),
  };
}

/**
 * Calcula el cumplimiento real por departamento para la vista comparativa "Por Área".
 */
export function computeExecutiveAreaBars(params: {
  departments: Department[];
  tasks: Task[];
  objectives: Objective[];
  canViewAllKpis: boolean;
  userDepartmentId: string | null;
}): ExecutiveAreaComplianceRow[] {
  const { departments, tasks, objectives, canViewAllKpis, userDepartmentId } = params;
  const visibleDepts =
    !canViewAllKpis && userDepartmentId
      ? departments.filter((d) => d.id === userDepartmentId)
      : departments;

  const rows: ExecutiveAreaComplianceRow[] = visibleDepts.map((dept) =>
    buildAreaComplianceRow(
      dept.id,
      dept.name,
      tasks.filter((t) => t.department_id === dept.id),
      objectives.filter((o) => o.department_id === dept.id)
    )
  );

  if (canViewAllKpis) {
    const unassignedTasks = tasks.filter((t) => !t.department_id);
    if (unassignedTasks.length > 0) {
      const unassignedObjectives = objectives.filter((o) => !o.department_id);
      rows.push(
        buildAreaComplianceRow('__general__', 'General', unassignedTasks, unassignedObjectives)
      );
    }
  }

  return rows.sort(
    (a, b) =>
      b.compliancePct - a.compliancePct ||
      b.totalTasks - a.totalTasks ||
      a.name.localeCompare(b.name)
  );
}
