import { Department, Task, UserProfile } from '../types/stre';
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
