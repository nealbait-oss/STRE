import { computeObjectiveProgress } from './objectivesService';
import { computeOperarioPerformance } from './performanceService';
import { formatTaskCode, getRecurrenceLabel } from './tasksService';
import { formatWorkedDuration, getTodayIsoLocal } from './attendanceService';
import {
  AttendanceLog,
  Company,
  Department,
  Objective,
  Task,
  TaskEvidence,
  UserProfile,
} from '../types/stre';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // BOM UTF-8 para compatibilidad total con tildes y eñes en Microsoft Excel
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTasksCsv(params: {
  tasks: Task[];
  objectives: Objective[];
  profiles: UserProfile[];
  departments: Department[];
  evidences: TaskEvidence[];
}): void {
  const objMap = new Map(params.objectives.map((o) => [o.id, o.title]));
  const profMap = new Map(params.profiles.map((p) => [p.id, p.full_name]));
  const deptMap = new Map(params.departments.map((d) => [d.id, d.name]));
  const evCounts = new Map<string, number>();
  for (const ev of params.evidences) {
    evCounts.set(ev.task_id, (evCounts.get(ev.task_id) ?? 0) + 1);
  }

  const headers = [
    'Código',
    'Título',
    'Estado',
    'Prioridad',
    'Recurrencia',
    'Departamento',
    'Responsable',
    'Meta Vinculada',
    'Fecha Límite',
    'Hora Límite',
    'Evidencias',
    'Devoluciones',
    'Fecha Aprobación',
  ];

  const rows = params.tasks.map((t) => [
    formatTaskCode(t.id),
    t.title,
    t.status,
    t.priority,
    getRecurrenceLabel(t.recurrence_rule) ?? 'Única',
    t.department_id ? deptMap.get(t.department_id) ?? 'General' : 'General',
    t.assigned_to ? profMap.get(t.assigned_to) ?? 'Sin asignar' : 'Sin asignar',
    t.objective_id ? objMap.get(t.objective_id) ?? '' : '',
    t.due_date,
    t.due_time ?? '',
    evCounts.get(t.id) ?? 0,
    t.rejection_count ?? 0,
    t.approved_at ? t.approved_at.slice(0, 16).replace('T', ' ') : '',
  ]);

  downloadCsv(`STRE_Tareas_${getTodayIsoLocal()}.csv`, headers, rows);
}

export function exportPerformanceCsv(params: {
  profiles: UserProfile[];
  tasks: Task[];
  departments: Department[];
  attendanceLogs: AttendanceLog[];
}): void {
  const headers = [
    'Código',
    'Colaborador',
    'Cargo',
    'Rol',
    'Departamento',
    'Tareas Asignadas',
    'Completadas',
    'Cumplimiento (%)',
    'Puntualidad Entregas (%)',
    '1ª Aprobación (%)',
    'En Validación',
    'Atrasadas',
    'Marcaciones (30d)',
    'Tardanzas Totales (min)',
  ];

  const rows = params.profiles.map((p) => {
    const perf = computeOperarioPerformance(p, params.tasks, params.departments, params.profiles);
    const logs = params.attendanceLogs.filter((l) => l.user_id === p.id);
    const totalLate = logs.reduce((acc, l) => acc + (l.late_minutes ?? 0), 0);

    return [
      p.employee_code,
      p.full_name,
      p.job_title,
      p.role,
      perf.departmentName,
      perf.totalAssigned,
      perf.completed,
      perf.complianceRate,
      perf.onTimeRate,
      perf.firstPassRate,
      perf.inValidation,
      perf.overdue,
      logs.length,
      totalLate,
    ];
  });

  downloadCsv(`STRE_Desempeno_Equipo_${getTodayIsoLocal()}.csv`, headers, rows);
}

export function exportAttendanceCsv(params: {
  attendanceLogs: AttendanceLog[];
  profiles: UserProfile[];
  departments: Department[];
}): void {
  const profMap = new Map(params.profiles.map((p) => [p.id, p]));
  const deptMap = new Map(params.departments.map((d) => [d.id, d.name]));

  const headers = [
    'Fecha',
    'Código',
    'Colaborador',
    'Departamento',
    'Turno Programado',
    'Hora Entrada',
    'Hora Salida',
    'Tardanza (min)',
    'Tiempo Trabajado',
    'Dispositivo',
    'Notas',
  ];

  const rows = params.attendanceLogs.map((l) => {
    const p = profMap.get(l.user_id);
    const dept = p?.department_id ? deptMap.get(p.department_id) ?? 'General' : 'General';
    const inTime = new Date(l.check_in_at).toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const outTime = l.check_out_at
      ? new Date(l.check_out_at).toLocaleTimeString('es-PE', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'En turno';

    return [
      l.work_date,
      p?.employee_code ?? '',
      p?.full_name ?? 'Colaborador',
      dept,
      `${l.scheduled_start ?? p?.shift_start ?? '08:00'} - ${
        l.scheduled_end ?? p?.shift_end ?? '17:00'
      }`,
      inTime,
      outTime,
      l.late_minutes,
      formatWorkedDuration(l.worked_minutes),
      l.device_info,
      l.notes,
    ];
  });

  downloadCsv(`STRE_Asistencia_${getTodayIsoLocal()}.csv`, headers, rows);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportExecutivePdfReport(params: {
  company: Company | null;
  objectives: Objective[];
  tasks: Task[];
  profiles: UserProfile[];
  departments: Department[];
  attendanceLogs: AttendanceLog[];
}): void {
  const { company, objectives, tasks, profiles, departments, attendanceLogs } = params;
  const today = getTodayIsoLocal();
  const objPcts = objectives.map((o) => computeObjectiveProgress(o));
  const avgGoalCompliance =
    objPcts.length > 0 ? Math.round(objPcts.reduce((a, b) => a + b, 0) / objPcts.length) : 0;
  const doneTasks = tasks.filter((t) => t.status === 'completado').length;
  const inValTasks = tasks.filter((t) => t.status === 'en_validacion').length;
  const todayAttendance = attendanceLogs.filter((l) => l.work_date === today).length;

  const objectivesHtml = objectives
    .map((o) => {
      const pct = computeObjectiveProgress(o);
      const badge =
        o.status === 'completed'
          ? 'Completada'
          : o.status === 'at_risk'
            ? 'En riesgo'
            : 'Activa';
      return `<tr>
        <td>${escapeHtml(o.title)}</td>
        <td>${escapeHtml(o.deadline)}</td>
        <td><strong>${pct}%</strong></td>
        <td>${badge}</td>
      </tr>`;
    })
    .join('');

  const teamHtml = profiles
    .filter((p) => p.role !== 'gerente')
    .map((p) => {
      const perf = computeOperarioPerformance(p, tasks, departments, profiles);
      return `<tr>
        <td>${escapeHtml(p.employee_code)}</td>
        <td>${escapeHtml(p.full_name)}</td>
        <td>${escapeHtml(perf.departmentName)}</td>
        <td>${perf.completed}/${perf.totalAssigned}</td>
        <td><strong>${perf.complianceRate}%</strong></td>
        <td>${perf.onTimeRate}%</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Reporte Ejecutivo STRE — ${escapeHtml(company?.name ?? 'Empresa')}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 16px; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: 0.12em; color: #111827; }
  .meta { text-align: right; font-size: 11px; color: #475569; }
  h1 { font-size: 16px; margin: 0 0 4px 0; }
  .vision { background: #f8fafc; border-left: 3px solid #2563eb; padding: 8px 12px; margin-bottom: 16px; font-size: 11.5px; color: #334155; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .kpi .val { font-size: 20px; font-weight: 800; color: #0f172a; }
  .kpi .lbl { font-size: 11px; color: #64748b; margin-top: 2px; }
  h2 { font-size: 13px; margin: 16px 0 8px; color: #111827; text-transform: uppercase; letter-spacing: 0.04em; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; font-size: 11.5px; }
  th { background: #f1f5f9; font-weight: 700; color: #475569; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">STRE</div>
      <div>${escapeHtml(company?.name ?? 'Organización')} · Reporte Ejecutivo Operativo</div>
    </div>
    <div class="meta">
      <div>Fecha de emisión: <strong>${today}</strong></div>
      <div>Sector: ${escapeHtml(company?.sector ?? 'Operaciones')}</div>
    </div>
  </div>
  ${
    company?.vision
      ? `<div class="vision"><strong>Visión Estratégica:</strong> ${escapeHtml(company.vision)}</div>`
      : ''
  }
  <div class="kpis">
    <div class="kpi"><div class="val">${avgGoalCompliance}%</div><div class="lbl">Cumplimiento de Metas</div></div>
    <div class="kpi"><div class="val">${doneTasks}/${tasks.length}</div><div class="lbl">Tareas Completadas</div></div>
    <div class="kpi"><div class="val">${inValTasks}</div><div class="lbl">En Validación</div></div>
    <div class="kpi"><div class="val">${todayAttendance}</div><div class="lbl">Marcaciones Hoy</div></div>
  </div>
  <h2>Estado de Metas Estratégicas (${objectives.length})</h2>
  <table>
    <thead><tr><th>Meta</th><th>Fecha Límite</th><th>Avance</th><th>Estado</th></tr></thead>
    <tbody>${objectivesHtml || '<tr><td colspan="4">Sin metas registradas</td></tr>'}</tbody>
  </table>
  <h2>Desempeño por Colaborador (${profiles.filter((p) => p.role !== 'gerente').length})</h2>
  <table>
    <thead><tr><th>Código</th><th>Nombre</th><th>Área</th><th>Tareas</th><th>Cumpl.</th><th>Puntualidad</th></tr></thead>
    <tbody>${teamHtml || '<tr><td colspan="6">Sin colaboradores registrados</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (doc && iframe.contentWindow) {
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 2500);
      }
    }, 200);
  }
}
