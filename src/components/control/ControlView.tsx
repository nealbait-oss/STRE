import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  Repeat,
  Search,
  Sparkles,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { computeObjectiveProgress } from '../../services/objectivesService';
import { isAutoClosedLog } from '../../services/attendanceService';
import {
  canUserApproveTask,
  formatTaskCode,
  getLocalIsoDate,
  getRecurrenceLabel,
  isTaskOverdue,
} from '../../services/tasksService';
import { computeOperarioPerformance } from '../../services/performanceService';
import {
  exportAttendanceCsv,
  exportExecutivePdfReport,
  exportPerformanceCsv,
  exportTasksCsv,
} from '../../services/exportService';
import { AuditLog } from '../../types/stre';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { KpiTile } from '../ui/KpiTile';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { ExecutiveSummaryChart } from './ExecutiveSummaryChart';

const AUDIT_ENTITY_LABELS: Record<string, string> = {
  task: 'Tareas',
  objective: 'Metas',
  profile: 'Equipo',
  attendance: 'Asistencia',
  chat_channel: 'Canales',
  department: 'Departamentos',
  company_role: 'Roles',
  company: 'Empresa',
};

const AUDIT_ENTITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'Todos los módulos' },
  { value: 'task', label: 'Tareas' },
  { value: 'objective', label: 'Metas' },
  { value: 'profile', label: 'Equipo' },
  { value: 'attendance', label: 'Asistencia' },
  { value: 'chat_channel', label: 'Canales' },
  { value: 'department', label: 'Departamentos' },
  { value: 'company_role', label: 'Roles' },
  { value: 'company', label: 'Empresa' },
];

type ActivityRange = 'all' | 'today' | '7d' | '30d';

function formatAuditDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ControlView: React.FC = () => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const taskChecklists = useStreStore((s) => s.taskChecklists);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const auditLogs = useStreStore((s) => s.auditLogs);
  const attendanceLogs = useStreStore((s) => s.attendanceLogs);
  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);
  const lastDiagnosis = useStreStore((s) => s.lastDiagnosis);
  const runControlAIDiagnosis = useStreStore((s) => s.runControlAIDiagnosis);
  const createTaskFromFinding = useStreStore((s) => s.createTaskFromFinding);
  const navigateToTask = useStreStore((s) => s.navigateToTask);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);
  const {
    companyRoles,
    permissions,
    canRunAI,
    canViewAllKpis,
    canViewActivity,
    canManageTeam,
    canManageObjectives,
    canAssignTasks,
    canApproveTasks,
  } = useAuthRole();

  const [runningAI, setRunningAI] = useState(false);
  const [aiError, setAiError] = useState('');
  const [createdMap, setCreatedMap] = useState<Record<number, boolean>>({});
  const [exportOpen, setExportOpen] = useState(false);
  const [chartMode, setChartMode] = useState<'weeks' | 'areas'>('weeks');
  const [activityQuery, setActivityQuery] = useState('');
  const [activityEntityFilter, setActivityEntityFilter] = useState<string>('all');
  const [activityUserFilter, setActivityUserFilter] = useState<string>('all');
  const [activityRangeFilter, setActivityRangeFilter] = useState<ActivityRange>('all');
  const [dismissedAutoCloseId, setDismissedAutoCloseId] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !currentProfile?.id) return;
    try {
      setDismissedAutoCloseId(
        window.localStorage.getItem(`stre:dismissed-autoclose:${currentProfile.id}`)
      );
    } catch {
      // ignore storage access issues
    }
  }, [currentProfile?.id]);

  const recentAutoClosedLog = useMemo(() => {
    if (!currentProfile) return null;
    const cutoffMs = Date.now() - 3 * 24 * 60 * 60 * 1000;
    return (
      attendanceLogs.find((l) => {
        if (l.user_id !== currentProfile.id || !isAutoClosedLog(l)) return false;
        const refMs = Date.parse(l.check_out_at ?? l.check_in_at);
        return !Number.isNaN(refMs) && refMs >= cutoffMs;
      }) ?? null
    );
  }, [attendanceLogs, currentProfile]);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const activityUserOptions = useMemo(() => {
    const users = new Map<string, string>();
    let hasSystem = false;
    for (const p of profiles) {
      users.set(p.id, p.full_name);
    }
    for (const log of auditLogs) {
      if (!log.user_id) {
        hasSystem = true;
      } else if (!users.has(log.user_id)) {
        users.set(log.user_id, 'Usuario');
      }
    }
    const list = Array.from(users.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return { hasSystem, list };
  }, [profiles, auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = activityQuery.trim().toLowerCase();
    let minMs: number | null = null;
    if (activityRangeFilter === 'today') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      minMs = start.getTime();
    } else if (activityRangeFilter === '7d') {
      minMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    } else if (activityRangeFilter === '30d') {
      minMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    }

    return auditLogs.filter((log) => {
      if (activityEntityFilter !== 'all' && log.entity_type !== activityEntityFilter) {
        return false;
      }
      if (activityUserFilter === 'system') {
        if (log.user_id) return false;
      } else if (activityUserFilter !== 'all') {
        if (log.user_id !== activityUserFilter) return false;
      }
      if (minMs !== null) {
        const createdMs = Date.parse(log.created_at);
        if (Number.isNaN(createdMs) || createdMs < minMs) return false;
      }
      if (q) {
        const userName = log.user_id
          ? profileMap.get(log.user_id)?.full_name ?? 'Usuario'
          : 'Sistema';
        const entityLabel = AUDIT_ENTITY_LABELS[log.entity_type] ?? log.entity_type;
        const formattedDate = formatAuditDateTime(log.created_at);
        const haystack = `${log.action} ${userName} ${entityLabel} ${formattedDate}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    auditLogs,
    activityQuery,
    activityEntityFilter,
    activityUserFilter,
    activityRangeFilter,
    profileMap,
  ]);

  const hasActivityFilters =
    activityQuery.trim().length > 0 ||
    activityEntityFilter !== 'all' ||
    activityUserFilter !== 'all' ||
    activityRangeFilter !== 'all';

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (currentProfile && controlSection !== 'dashboard' && !canViewActivity) {
      setControlSection('dashboard');
    }
  }, [currentProfile, controlSection, canViewActivity, setControlSection]);

  const hasExecutiveControlView =
    canViewAllKpis || canManageTeam || canManageObjectives || canAssignTasks || canApproveTasks;
  const isOperario = !hasExecutiveControlView;

  const todayIso = getLocalIsoDate();

  const checklistStatsByTask = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const c of taskChecklists) {
      const prev = map.get(c.task_id) ?? { total: 0, done: 0 };
      prev.total += 1;
      if (c.is_completed) prev.done += 1;
      map.set(c.task_id, prev);
    }
    return map;
  }, [taskChecklists]);

  const scopedObjectives = useMemo(() => {
    if (!currentProfile) return [];
    if (canViewAllKpis) return objectives;
    return objectives.filter(
      (o) => !o.department_id || o.department_id === currentProfile.department_id
    );
  }, [objectives, canViewAllKpis, currentProfile]);

  const scopedTasks = useMemo(() => {
    if (!currentProfile) return [];
    if (canViewAllKpis) return tasks;
    if (!hasExecutiveControlView) {
      return tasks.filter((t) => t.assigned_to === currentProfile.id);
    }
    return tasks.filter(
      (t) =>
        t.assigned_to === currentProfile.id ||
        t.department_id === currentProfile.department_id ||
        profileMap.get(t.assigned_to ?? '')?.reports_to === currentProfile.id
    );
  }, [tasks, canViewAllKpis, hasExecutiveControlView, currentProfile, profileMap]);

  const scopedProfiles = useMemo(() => {
    if (!currentProfile) return [];
    if (canViewAllKpis) return profiles;
    return profiles.filter(
      (p) =>
        p.id === currentProfile.id ||
        p.department_id === currentProfile.department_id ||
        p.reports_to === currentProfile.id
    );
  }, [profiles, canViewAllKpis, currentProfile]);

  const dueTodayOrOverdueTasks = useMemo(() => {
    return scopedTasks.filter((t) => {
      if (t.status === 'completado') return false;
      return t.due_date <= todayIso;
    });
  }, [scopedTasks, todayIso]);

  const personalPerf = useMemo(
    () =>
      currentProfile
        ? computeOperarioPerformance(currentProfile, tasks, departments, profiles)
        : null,
    [currentProfile, tasks, departments, profiles]
  );

  const metrics = useMemo(() => {
    const pcts = scopedObjectives.map((o) => computeObjectiveProgress(o));
    const globalCompliance =
      pcts.length > 0
        ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length)
        : 0;

    const doneTasks = scopedTasks.filter((t) => t.status === 'completado');
    const activeTasks = scopedTasks.filter((t) => t.status !== 'completado');
    const overdueCount = scopedTasks.filter((t) => isTaskOverdue(t)).length;
    const pendingApproval = scopedTasks.filter((t) => t.status === 'en_validacion');
    const activeProfiles = scopedProfiles.filter((p) => p.is_active !== false);

    const activeTasksProgress =
      scopedTasks.length > 0
        ? Math.min(100, Math.round((activeTasks.length / scopedTasks.length) * 100))
        : 0;

    const teamCoverageProgress =
      scopedProfiles.length > 0
        ? Math.min(100, Math.round((activeProfiles.length / Math.max(1, scopedProfiles.length)) * 100))
        : 0;

    const completionRate =
      scopedTasks.length > 0 ? Math.round((doneTasks.length / scopedTasks.length) * 100) : globalCompliance;

    return {
      globalCompliance,
      doneCount: doneTasks.length,
      activeTasksCount: activeTasks.length,
      overdueCount,
      totalTasks: scopedTasks.length,
      activeTasksProgress,
      collaboratorsCount: scopedProfiles.length,
      teamCoverageProgress,
      completionRate,
      pendingApproval,
    };
  }, [scopedObjectives, scopedTasks, scopedProfiles]);

  if (!currentProfile || !personalPerf) return null;

  const showAutoCloseNotice = Boolean(
    recentAutoClosedLog && recentAutoClosedLog.id !== dismissedAutoCloseId
  );

  const dismissAutoCloseNotice = () => {
    if (!recentAutoClosedLog) return;
    setDismissedAutoCloseId(recentAutoClosedLog.id);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `stre:dismissed-autoclose:${currentProfile.id}`,
          recentAutoClosedLog.id
        );
      } catch {
        // ignore storage errors
      }
    }
  };

  const autoCloseNoticeBanner = showAutoCloseNotice ? (
    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-[12px] text-[#92400E]">
      <span className="truncate font-medium">
        Tu turno anterior se cerró automáticamente por falta de marcación de salida.
      </span>
      <button
        type="button"
        onClick={dismissAutoCloseNotice}
        aria-label="Descartar aviso"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#B45309] hover:bg-amber-100/70 transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  const renderOverdueIndicator = (count: number) => (
    <button
      type="button"
      onClick={() => {
        setDirectionQuickFilter('vencidas');
        setActiveView('tareas');
      }}
      className={`inline-flex min-h-[36px] items-center gap-2 rounded-full border px-3.5 py-1 text-[12px] font-medium transition-colors ${
        count > 0
          ? 'border-red-200 bg-red-50/70 text-[#DC2626] hover:bg-red-50'
          : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A]'
      }`}
    >
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${
          count > 0 ? 'bg-[#EF4444]' : 'bg-[#94A3B8]'
        }`}
      />
      <span>
        Tareas vencidas:{' '}
        <strong className="font-mono font-bold tabular-nums">{count}</strong>
      </span>
      {count > 0 && <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={2} />}
    </button>
  );

  const handleRunAI = async () => {
    setRunningAI(true);
    setAiError('');
    setCreatedMap({});
    try {
      await runControlAIDiagnosis();
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'No se pudo generar el diagnóstico con IA.'
      );
    } finally {
      setRunningAI(false);
    }
  };

  const renderExportDropdown = () => (
    <div className="relative" ref={exportMenuRef}>
      <Button
        variant="secondary"
        size="xs"
        className="min-w-[44px] md:min-w-0"
        onClick={() => setExportOpen((v) => !v)}
      >
        <Download className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.75} />
        <span className="hidden sm:inline">Exportar</span>
      </Button>

      {exportOpen && (
        <div className="absolute left-0 sm:left-auto sm:right-0 top-12 md:top-9 z-40 w-56 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-1.5 shadow-xl">
          <button
            type="button"
            onClick={() => {
              setExportOpen(false);
              exportExecutivePdfReport({
                company,
                objectives,
                tasks,
                profiles,
                departments,
                attendanceLogs,
              });
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <FileText className="h-4 w-4 text-[#2563EB]" />
            Reporte Ejecutivo (PDF)
          </button>
          <button
            type="button"
            onClick={() => {
              setExportOpen(false);
              exportPerformanceCsv({
                profiles,
                tasks,
                departments,
                attendanceLogs,
              });
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            Desempeño Equipo (CSV)
          </button>
          <button
            type="button"
            onClick={() => {
              setExportOpen(false);
              exportTasksCsv({
                tasks,
                objectives,
                profiles,
                departments,
                evidences: taskEvidences,
              });
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            Listado de Tareas (CSV)
          </button>
          <button
            type="button"
            onClick={() => {
              setExportOpen(false);
              exportAttendanceCsv({
                attendanceLogs,
                profiles,
                departments,
              });
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#10B981]" />
            Control de Turnos (CSV)
          </button>
        </div>
      )}
    </div>
  );

  // =========================================================================
  // VISTA OPERARIO ULTRA LIMPIA (Desktop + Móvil)
  // =========================================================================
  if (isOperario && (controlSection === 'dashboard' || !canViewActivity)) {
    const myTasks = tasks.filter((t) => t.assigned_to === currentProfile.id);
    const activeMyTasks = myTasks.filter((t) => t.status !== 'completado');
    const myOverdueCount = myTasks.filter((t) => isTaskOverdue(t)).length;
    const featuredTask =
      activeMyTasks.find((t) => t.status === 'en_curso') ?? activeMyTasks[0] ?? null;

    return (
      <div className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8">
        <div className="max-w-3xl space-y-6">
          {autoCloseNoticeBanner}
          {/* Mobile Greeting Header */}
          <div className="md:hidden">
            <h1 className="text-2xl font-bold leading-tight text-[#0F172A]">
              Hola, {currentProfile.full_name.split(' ')[0] || 'Operario'}
            </h1>
            {company?.name && (
              <p className="mt-0.5 truncate text-[12.5px] font-semibold text-[#334155]">
                {company.name}
                {company.sector ? ` · ${company.sector}` : ''}
              </p>
            )}
            <p
              className="mt-0.5 line-clamp-2 text-[12px] text-[#64748B]"
              title={company?.mission?.trim() || undefined}
            >
              {company?.mission?.trim() || 'Tus tareas y entregas del día.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {renderOverdueIndicator(myOverdueCount)}
          </div>

          {/* Featured "Tarea actual" Card */}
          {featuredTask ? (
            <div
              onClick={() => navigateToTask(featuredTask.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') navigateToTask(featuredTask.id);
              }}
              className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 md:p-5 hover:border-[#CBD5E1] cursor-pointer transition-colors"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#10B981] text-white">
                  <Check className="h-5 w-5" strokeWidth={2.5} />
                </div>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-bold text-[#0F172A]">Tarea actual</p>
                  <p className="truncate text-[13.5px] text-[#64748B]">{featuredTask.title}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {featuredTask.status !== 'en_validacion' && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => openEvidenceModal(featuredTask.id)}
                    className="inline-flex"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                    Entregar
                  </Button>
                )}
                <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-4 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[#10B981]">
                <Check className="h-5 w-5" strokeWidth={2.2} />
              </div>
              <div>
                <p className="text-[14.5px] font-bold text-[#0F172A]">Sin pendientes</p>
                <p className="text-[13px] text-[#64748B]">
                  Cumplimiento personal: {personalPerf.complianceRate}% ({personalPerf.completed}{' '}
                  completadas)
                </p>
              </div>
            </div>
          )}

          {/* Para hoy */}
          {dueTodayOrOverdueTasks.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-[15px] font-bold text-[#0F172A]">
                Para hoy ({dueTodayOrOverdueTasks.length})
              </h2>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] divide-y divide-[#F1F5F9]">
                {dueTodayOrOverdueTasks.slice(0, 3).map((t) => {
                  const ck = checklistStatsByTask.get(t.id);
                  const recLabel = getRecurrenceLabel(t.recurrence_rule);
                  return (
                    <div
                      key={`today-${t.id}`}
                      onClick={() => navigateToTask(t.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') navigateToTask(t.id);
                      }}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              t.due_date < todayIso ? 'bg-[#EF4444]' : 'bg-[#2563EB]'
                            }`}
                          />
                          <p className="truncate text-[13.5px] font-semibold text-[#0F172A]">
                            {t.title}
                          </p>
                          {recLabel && (
                            <Repeat className="h-3 w-3 shrink-0 text-[#2563EB]" />
                          )}
                        </div>
                        <p className="mt-0.5 pl-4 text-[12px] text-[#64748B]">
                          {t.due_date < todayIso
                            ? `Atrasada · ${t.due_date}`
                            : `Hoy${t.due_time ? ` · ${t.due_time}` : ''}`}
                          {ck && ck.total > 0 ? ` · ${ck.done}/${ck.total} pasos` : ''}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mis tareas Clean Touch List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-[#0F172A]">Mis tareas</h2>
              <button
                type="button"
                onClick={() => setActiveView('tareas')}
                className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#2563EB] hover:underline"
              >
                Ver todas
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] divide-y divide-[#F1F5F9]">
              {activeMyTasks.length === 0 ? (
                <div className="px-5 py-10 text-center text-[13px] text-[#64748B]">
                  No tienes tareas pendientes en este momento.
                </div>
              ) : (
                activeMyTasks.map((t) => {
                  const isInProgress = t.status === 'en_curso';
                  const isValidation = t.status === 'en_validacion';

                  return (
                    <div
                      key={t.id}
                      onClick={() => navigateToTask(t.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') navigateToTask(t.id);
                      }}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {isInProgress ? (
                          <span className="h-3 w-3 shrink-0 rounded-full bg-[#2563EB]" />
                        ) : isValidation ? (
                          <span className="h-3 w-3 shrink-0 rounded-full bg-[#F59E0B]" />
                        ) : (
                          <span className="h-3 w-3 shrink-0 rounded-full border-2 border-[#CBD5E1]" />
                        )}

                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-semibold text-[#0F172A]">
                            {t.title}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#64748B]">
                            {t.due_date === todayIso ? 'Hoy' : t.due_date}
                            {t.due_time ? ` · ${t.due_time}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isValidation && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-[#B45309]">
                            <Lock className="h-3 w-3" />
                            En validación
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA ACTIVIDAD (Historial Operativo y Auditoría)
  // =========================================================================
  if (controlSection !== 'dashboard' && canViewActivity) {
    const auditColumns: DataTableColumn<AuditLog>[] = [
      {
        key: 'created_at',
        header: 'Fecha',
        sortable: true,
        widthClass: 'w-40 whitespace-nowrap',
        sortAccessor: (l) => l.created_at,
        render: (l) => (
          <span className="font-mono text-[12px] text-[#64748B] whitespace-nowrap">
            {formatAuditDateTime(l.created_at)}
          </span>
        ),
      },
      {
        key: 'user',
        header: 'Usuario',
        sortable: true,
        sortAccessor: (l) =>
          l.user_id ? profileMap.get(l.user_id)?.full_name ?? 'Usuario' : 'Sistema',
        render: (l) => (
          <span className="text-[13px] font-semibold text-[#0F172A] whitespace-nowrap">
            {l.user_id ? profileMap.get(l.user_id)?.full_name ?? 'Usuario' : 'Sistema'}
          </span>
        ),
      },
      {
        key: 'entity_type',
        header: 'Módulo',
        sortable: true,
        widthClass: 'w-36 whitespace-nowrap',
        sortAccessor: (l) => AUDIT_ENTITY_LABELS[l.entity_type] ?? l.entity_type,
        render: (l) => (
          <span className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569] whitespace-nowrap">
            {AUDIT_ENTITY_LABELS[l.entity_type] ?? l.entity_type}
          </span>
        ),
      },
      {
        key: 'action',
        header: 'Movimiento',
        sortable: true,
        sortAccessor: (l) => l.action,
        render: (l) => <span className="text-[13.5px] text-[#334155]">{l.action}</span>,
      },
    ];

    return (
      <div className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8">
        <div className="space-y-4">
          {/* Header Bar + Export */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <div className="inline-flex items-center gap-2">
              <span className="text-[14px] font-semibold text-[#0F172A]">Actividad</span>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB]">
                {hasActivityFilters
                  ? `${filteredAuditLogs.length} de ${auditLogs.length}`
                  : auditLogs.length}
              </span>
            </div>

            {hasExecutiveControlView && <div>{renderExportDropdown()}</div>}
          </div>

          {/* Search & Filters Toolbar */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
                strokeWidth={1.8}
              />
              <input
                type="text"
                value={activityQuery}
                onChange={(e) => setActivityQuery(e.target.value)}
                placeholder="Buscar movimiento, usuario o módulo..."
                aria-label="Buscar en actividad"
                className="ent-input pl-9 pr-8"
              />
              {activityQuery && (
                <button
                  type="button"
                  onClick={() => setActivityQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#94A3B8] hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <select
                aria-label="Filtrar por módulo"
                value={activityEntityFilter}
                onChange={(e) => setActivityEntityFilter(e.target.value)}
                className="ent-input sm:!w-auto sm:min-w-[155px]"
              >
                {AUDIT_ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por usuario"
                value={activityUserFilter}
                onChange={(e) => setActivityUserFilter(e.target.value)}
                className="ent-input sm:!w-auto sm:min-w-[165px] sm:max-w-[220px]"
              >
                <option value="all">Todos los usuarios</option>
                {activityUserOptions.hasSystem && <option value="system">Sistema</option>}
                {activityUserOptions.list.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por periodo"
                value={activityRangeFilter}
                onChange={(e) => setActivityRangeFilter(e.target.value as ActivityRange)}
                className="ent-input sm:!w-auto sm:min-w-[150px]"
              >
                <option value="all">Todo el historial</option>
                <option value="today">Hoy</option>
                <option value="7d">Últimos 7 días</option>
                <option value="30d">Últimos 30 días</option>
              </select>

              {hasActivityFilters && (
                <Button
                  variant="tertiary"
                  size="xs"
                  onClick={() => {
                    setActivityQuery('');
                    setActivityEntityFilter('all');
                    setActivityUserFilter('all');
                    setActivityRangeFilter('all');
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Limpiar
                </Button>
              )}
            </div>
          </div>

          {/* Mobile Cards for Activity Logs (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {filteredAuditLogs.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-10 text-center">
                <p className="text-[13.5px] font-semibold text-[#334155]">
                  {hasActivityFilters ? 'Sin coincidencias' : 'Sin actividad registrada'}
                </p>
                <p className="mt-1 text-[12.5px] text-[#64748B]">
                  {hasActivityFilters
                    ? 'Prueba con otro término o ajusta los filtros activos.'
                    : 'Los movimientos sobre metas, tareas y evidencias aparecen aquí automáticamente.'}
                </p>
              </div>
            ) : (
              filteredAuditLogs.slice(0, 40).map((l) => {
                const actorName = l.user_id
                  ? profileMap.get(l.user_id)?.full_name ?? 'Usuario'
                  : 'Sistema';
                return (
                  <div
                    key={l.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
                        {AUDIT_ENTITY_LABELS[l.entity_type] ?? l.entity_type}
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {formatAuditDateTime(l.created_at)}
                      </span>
                    </div>
                    <p className="text-[13.5px] font-medium text-[#0F172A] leading-snug">
                      {l.action}
                    </p>
                    <p className="text-[12px] text-[#64748B]">Por: {actorName}</p>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop DataTable (>= 768px) */}
          <div className="hidden md:block">
            <DataTable
              data={filteredAuditLogs}
              columns={auditColumns}
              pageSize={15}
              emptyTitle={hasActivityFilters ? 'Sin coincidencias' : 'Sin actividad registrada'}
              emptyDescription={
                hasActivityFilters
                  ? 'Prueba con otro término o ajusta los filtros activos.'
                  : 'Los movimientos sobre metas, tareas y evidencias aparecen aquí automáticamente.'
              }
            />
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA INICIO GERENCIAL / JEFATURA (Ultra Limpia)
  // =========================================================================
  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8">
      <div className="space-y-5 md:space-y-6">
        {autoCloseNoticeBanner}
        {/* Mobile Greeting on small screens for Gerente/Jefe */}
        <div className="flex items-start justify-between gap-3 md:hidden">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[#0F172A]">
              Bienvenido, {currentProfile.full_name.split(' ')[0]}
            </h1>
            {company?.name && (
              <p className="mt-0.5 truncate text-[12.5px] font-semibold text-[#334155]">
                {company.name}
                {company.sector ? ` · ${company.sector}` : ''}
              </p>
            )}
            <p
              className="mt-0.5 line-clamp-2 text-[12px] text-[#64748B]"
              title={company?.mission?.trim() || undefined}
            >
              {company?.mission?.trim() || 'Resumen general de tu organización.'}
            </p>
          </div>
          {canRunAI && (
            <Button
              variant="secondary"
              size="xs"
              loading={runningAI}
              onClick={() => void handleRunAI()}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              IA
            </Button>
          )}
        </div>

        {/* Top KPI Row: 2-column clean mobile grid, 4-column desktop */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiTile
            icon={<BarChart3 className="h-4.5 w-4.5" strokeWidth={2} />}
            value={`${metrics.globalCompliance}%`}
            label="Cumplimiento de metas"
            tone="ok"
            progress={metrics.globalCompliance}
            onClick={() => setActiveView('metas')}
          />
          <KpiTile
            icon={<CheckCircle2 className="h-4.5 w-4.5" strokeWidth={2} />}
            value={metrics.activeTasksCount}
            label="Tareas activas"
            tone="blue"
            progress={metrics.activeTasksProgress}
            onClick={() => setActiveView('tareas')}
          />
          <KpiTile
            icon={<Users className="h-4.5 w-4.5" strokeWidth={2} />}
            value={metrics.collaboratorsCount}
            label="Colaboradores"
            tone="neutral"
            progress={metrics.teamCoverageProgress}
            onClick={() => setActiveView('equipo')}
          />
          <KpiTile
            icon={<TrendingUp className="h-4.5 w-4.5" strokeWidth={2} />}
            value={`${metrics.completionRate}%`}
            label={`${metrics.doneCount} tareas cerradas`}
            tone="ok"
            progress={metrics.completionRate}
            onClick={() => setActiveView('tareas')}
          />
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderOverdueIndicator(metrics.overdueCount)}
        </div>

        {aiError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-medium text-[#DC2626]">
            {aiError}
          </div>
        )}

        {/* Single Clean Executive Summary Card with Chart + Subtle Actions */}
        <Card
          title="Resumen Ejecutivo"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11.5px]"
                role="tablist"
                aria-label="Modo de gráfico ejecutivo"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartMode === 'weeks'}
                  onClick={() => setChartMode('weeks')}
                  className={`inline-flex min-h-[44px] md:min-h-0 items-center rounded-md px-3 md:px-2.5 py-1 transition-colors ${
                    chartMode === 'weeks'
                      ? 'bg-[#FFFFFF] font-semibold text-[#0F172A] shadow-sm'
                      : 'font-medium text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  8 Semanas
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartMode === 'areas'}
                  onClick={() => setChartMode('areas')}
                  className={`inline-flex min-h-[44px] md:min-h-0 items-center rounded-md px-3 md:px-2.5 py-1 transition-colors ${
                    chartMode === 'areas'
                      ? 'bg-[#FFFFFF] font-semibold text-[#0F172A] shadow-sm'
                      : 'font-medium text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Por Área
                </button>
              </div>

              {canRunAI && (
                <Button
                  variant="secondary"
                  size="xs"
                  loading={runningAI}
                  onClick={() => void handleRunAI()}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" strokeWidth={1.8} />
                  <span>Diagnóstico IA</span>
                </Button>
              )}

              {renderExportDropdown()}

              {canViewActivity && (
                <button
                  type="button"
                  onClick={() => setControlSection('logs')}
                  className="inline-flex min-h-[44px] md:min-h-0 items-center gap-1 pl-1 md:pl-2 text-[12.5px] font-semibold text-[#2563EB] hover:underline"
                >
                  Ver actividad
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          }
        >
          <div className="space-y-5">
            <ExecutiveSummaryChart
              mode={chartMode}
              tasks={scopedTasks}
              objectives={scopedObjectives}
              departments={departments}
              canViewAllKpis={canViewAllKpis}
              userDepartmentId={currentProfile.department_id}
            />

            {lastDiagnosis && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[#1E40AF]">
                    Diagnóstico Ejecutivo IA
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase text-[#1D4ED8] border border-blue-200">
                    {lastDiagnosis.overall_health}
                  </span>
                </div>

                <ol className="space-y-1.5">
                  {lastDiagnosis.executive_summary.map((line, i) => (
                    <li key={i} className="flex items-baseline gap-2.5 text-[12.5px] text-[#0F172A]">
                      <span className="font-mono text-[11px] font-bold text-[#2563EB]">
                        0{i + 1}
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ol>

                {lastDiagnosis.findings.length > 0 && (
                  <div className="divide-y divide-blue-200/60 border-t border-blue-200/60 pt-2.5">
                    {lastDiagnosis.findings.map((f, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-3 py-2 text-[12px]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#0F172A]">{f.entity_label}</p>
                          <p className="text-[#475569]">
                            {f.issue} — <span className="font-medium text-[#0F172A]">{f.recommended_action}</span>
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={Boolean(createdMap[idx])}
                          onClick={() => {
                            void createTaskFromFinding(f).then(() =>
                              setCreatedMap((p) => ({ ...p, [idx]: true }))
                            );
                          }}
                        >
                          <Plus className="h-3 w-3" />
                          {createdMap[idx] ? 'Creada' : 'Crear tarea'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Minimal Actionable Footer Strip: Pending Validations or Due Today */}
        {(metrics.pendingApproval.length > 0 || dueTodayOrOverdueTasks.length > 0) && (
          <Card
            title={
              metrics.pendingApproval.length > 0
                ? `Validaciones pendientes (${metrics.pendingApproval.length})`
                : `Para hoy (${dueTodayOrOverdueTasks.length})`
            }
            actions={
              <button
                type="button"
                onClick={() => {
                  setActiveView('tareas');
                  if (metrics.pendingApproval.length > 0) {
                    setDirectionQuickFilter('en_validacion');
                  }
                }}
                className="text-[12.5px] font-semibold text-[#2563EB] hover:underline"
              >
                Ver en Tareas →
              </button>
            }
            noPadding
          >
            <div className="divide-y divide-[#F1F5F9]">
              {(metrics.pendingApproval.length > 0
                ? metrics.pendingApproval
                : dueTodayOrOverdueTasks
              )
                .slice(0, 4)
                .map((t) => {
                  const assignee = t.assigned_to ? profileMap.get(t.assigned_to) : null;
                  const canApprove =
                    t.status === 'en_validacion' &&
                    canUserApproveTask(currentProfile, t, profiles, permissions, companyRoles, company);
                  return (
                    <div
                      key={`dash-item-${t.id}`}
                      onClick={() => navigateToTask(t.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') navigateToTask(t.id);
                      }}
                      className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-[#0F172A]">
                          {t.title}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#64748B]">
                          {assignee?.full_name ?? 'Sin asignar'} · {formatTaskCode(t.id)} ·{' '}
                          {t.due_date}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {canApprove ? (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11.5px] font-medium text-[#15803D]">
                            Revisar
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-medium text-[#475569]">
                            {t.due_date < todayIso ? 'Vencida' : 'Hoy'}
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                      </div>
                    </div>
                  );
                })}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};
