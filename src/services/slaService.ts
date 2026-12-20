import { getTodayIsoLocal } from './attendanceService';
import { canUserApproveTask, formatTaskCode } from './tasksService';
import { DEFAULT_WORK_DAYS, WORK_DAY_OPTIONS } from './teamService';
import { AttendanceLog, Company, CompanyRole, RolePermissions, SlaAlert, Task, UserProfile } from '../types/stre';

function parseMinutes(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
}

export function computeSlaAlerts(params: {
  currentProfile: UserProfile | null;
  profiles: UserProfile[];
  tasks: Task[];
  attendanceLogs: AttendanceLog[];
  permissions?: RolePermissions;
  companyRoles?: CompanyRole[];
  company?: Pick<Company, 'owner_id'> | null;
  now?: Date;
}): SlaAlert[] {
  const {
    currentProfile,
    profiles,
    tasks,
    attendanceLogs,
    permissions,
    companyRoles,
    company,
    now = new Date(),
  } = params;
  if (!currentProfile) return [];

  const isGlobal = permissions
    ? permissions.view_all_kpis
    : currentProfile.role === 'gerente';
  const canLeadTasks = permissions
    ? permissions.assign_tasks || permissions.approve_tasks
    : currentProfile.role !== 'operario';
  const canApprove = permissions
    ? permissions.approve_tasks
    : currentProfile.role !== 'operario';
  const canManageTeam = permissions
    ? permissions.manage_team
    : currentProfile.role !== 'operario';

  const alerts: SlaAlert[] = [];
  const todayIso = getTodayIsoLocal(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  // 1. Alertas de vencimiento próximo (tareas abiertas que vencen hoy <= 3h o ya vencidas)
  const relevantTasks = tasks.filter((t) => {
    if (t.status === 'completado') return false;
    if (isGlobal) return true;
    if (!canLeadTasks) return t.assigned_to === currentProfile.id;
    if (t.assigned_to === currentProfile.id) return true;
    if (t.department_id === currentProfile.department_id) return true;
    const sup = t.assigned_to ? profileMap.get(t.assigned_to)?.reports_to : null;
    return sup === currentProfile.id;
  });

  for (const t of relevantTasks) {
    if (t.due_date < todayIso) {
      alerts.push({
        id: `due-over-${t.id}`,
        kind: 'due_soon',
        severity: 'danger',
        title: `Vencida ${formatTaskCode(t.id)}: ${t.title}`,
        subtitle: `Límite vencido (${t.due_date})`,
        taskId: t.id,
      });
      continue;
    }

    if (t.due_date === todayIso) {
      const targetMin = t.due_time
        ? parseMinutes(t.due_time, 18 * 60)
        : parseMinutes(
            (t.assigned_to ? profileMap.get(t.assigned_to)?.shift_end : null) ||
              currentProfile.shift_end,
            18 * 60
          );
      const diffMin = targetMin - nowMinutes;

      if (diffMin <= 180) {
        const timeStr = t.due_time ? ` a las ${t.due_time}` : ' hoy';
        alerts.push({
          id: `due-soon-${t.id}`,
          kind: 'due_soon',
          severity: diffMin <= 0 ? 'danger' : 'warn',
          title:
            diffMin <= 0
              ? `Plazo cumplido ${formatTaskCode(t.id)}: ${t.title}`
              : `Por vencer${timeStr}: ${t.title}`,
          subtitle:
            diffMin <= 0
              ? `Venció hace ${Math.abs(diffMin)} min`
              : `Restan ${Math.max(1, Math.round(diffMin / 60))} h (${formatTaskCode(t.id)})`,
          taskId: t.id,
        });
      }
    }
  }

  // 2. Cuellos de botella en validación (SLA de aprobación)
  if (canApprove) {
    for (const t of tasks) {
      if (t.status !== 'en_validacion') continue;
      if (!canUserApproveTask(currentProfile, t, profiles, permissions, companyRoles, company)) continue;
      const submittedIso = t.submitted_for_validation_at || t.created_at;
      const hoursWaiting = (now.getTime() - new Date(submittedIso).getTime()) / (1000 * 60 * 60);
      const slaThreshold = Math.min(t.sla_hours ?? 24, 4);

      if (hoursWaiting >= slaThreshold) {
        const assignee = t.assigned_to ? profileMap.get(t.assigned_to)?.full_name : 'Operario';
        alerts.push({
          id: `sla-val-${t.id}`,
          kind: 'stalled_validation',
          severity: hoursWaiting >= (t.sla_hours ?? 24) ? 'danger' : 'warn',
          title: `Validación demorada ${formatTaskCode(t.id)}: ${t.title}`,
          subtitle: `Esperando revisión hace ${hoursWaiting.toFixed(1)} h (${assignee})`,
          taskId: t.id,
        });
      }
    }
  }

  // 3. Alerta automática de turno sin marcación (> 15 min de la hora de entrada)
  if (canManageTeam || isGlobal) {
    const dayDef = WORK_DAY_OPTIONS.find((d) => d.jsDay === now.getDay());
    const todayDayCode = dayDef?.code ?? 'Lun';
    const checkedInToday = new Set(
      attendanceLogs.filter((l) => l.work_date === todayIso).map((l) => l.user_id)
    );

    for (const p of profiles) {
      if (p.is_active === false || p.role === 'gerente' || p.id === currentProfile.id) continue;
      if (
        !isGlobal &&
        p.department_id !== currentProfile.department_id &&
        p.reports_to !== currentProfile.id
      ) {
        continue;
      }

      const workDays = Array.isArray(p.work_days) && p.work_days.length > 0 ? p.work_days : DEFAULT_WORK_DAYS;
      if (!workDays.includes(todayDayCode)) continue;

      const startMin = parseMinutes(p.shift_start, 8 * 60);
      const endMin = parseMinutes(p.shift_end, 17 * 60);
      if (startMin <= endMin && nowMinutes >= startMin + 15 && nowMinutes <= endMin) {
        if (!checkedInToday.has(p.id)) {
          alerts.push({
            id: `no-checkin-${p.id}-${todayIso}`,
            kind: 'missing_checkin',
            severity: 'warn',
            title: `Sin marcación de entrada: ${p.full_name}`,
            subtitle: `Turno inició a las ${p.shift_start} (+${nowMinutes - startMin} min sin check-in)`,
            userId: p.id,
          });
        }
      }
    }
  }

  return alerts;
}
