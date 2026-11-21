import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Image, Lock, Plus, Sparkles, Upload } from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { computeObjectiveProgress } from '../../services/objectivesService';
import {
  canUserApproveTask,
  formatTaskCode,
  isTaskAtRisk,
  isTaskOverdue,
} from '../../services/tasksService';
import {
  buildHierarchyTree,
  computeJefePerformance,
  computeOperarioPerformance,
} from '../../services/performanceService';
import { AuditLog, ControlSection, Objective } from '../../types/stre';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { KpiTile } from '../ui/KpiTile';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import {
  CommentTypeTag,
  getObjectiveToneColor,
  ObjectiveStatusIndicator,
  TaskStatusIndicator,
} from '../ui/StatusIndicator';

export const ControlView: React.FC = () => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const taskComments = useStreStore((s) => s.taskComments);
  const auditLogs = useStreStore((s) => s.auditLogs);
  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);
  const lastDiagnosis = useStreStore((s) => s.lastDiagnosis);
  const runControlAIDiagnosis = useStreStore((s) => s.runControlAIDiagnosis);
  const createTaskFromFinding = useStreStore((s) => s.createTaskFromFinding);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );
  const navigateToTask = useStreStore((s) => s.navigateToTask);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);

  const [runningAI, setRunningAI] = useState(false);
  const [aiError, setAiError] = useState('');
  const [createdMap, setCreatedMap] = useState<Record<number, boolean>>({});

  if (!currentProfile) return null;

  const isOperario = currentProfile.role === 'operario';
  const isJefe = currentProfile.role === 'jefe';
  const isGerente = currentProfile.role === 'gerente';
  const canRunAI = isGerente || isJefe;

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const personalPerf = useMemo(
    () => computeOperarioPerformance(currentProfile, tasks, departments, profiles),
    [currentProfile, tasks, departments, profiles]
  );

  const jefePerf = useMemo(
    () =>
      isJefe
        ? computeJefePerformance(currentProfile, profiles, tasks, departments)
        : null,
    [isJefe, currentProfile, profiles, tasks, departments]
  );

  const hierarchyTree = useMemo(
    () => (isGerente ? buildHierarchyTree(profiles, tasks, departments) : null),
    [isGerente, profiles, tasks, departments]
  );

  const metrics = useMemo(() => {
    const pcts = objectives.map((o) => computeObjectiveProgress(o));
    const globalCompliance =
      pcts.length > 0
        ? Number((pcts.reduce((a, b) => a + b, 0) / pcts.length).toFixed(1))
        : 0;

    const doneTasks = tasks.filter((t) => t.status === 'completado');
    const onTimeDone = doneTasks.filter((t) => {
      const fin = (t.approved_at || t.completed_at)?.slice(0, 10);
      return !fin || fin <= t.due_date;
    });
    const onTimeRate =
      doneTasks.length > 0 ? Math.round((onTimeDone.length / doneTasks.length) * 100) : 100;

    const pendingApproval = tasks.filter((t) => t.status === 'en_validacion');
    const atRiskTasks = tasks.filter((t) => isTaskAtRisk(t, taskComments));
    const atRiskGoals = objectives.filter((o) => o.status === 'at_risk');
    const blockers = taskComments.filter((c) => c.type === 'bloqueo');

    return {
      globalCompliance,
      doneCount: doneTasks.length,
      totalTasks: tasks.length,
      onTimeRate,
      onTimeCount: onTimeDone.length,
      pendingApproval,
      pendingApprovalCount: pendingApproval.length,
      atRiskTasksCount: atRiskTasks.length,
      atRiskGoalsCount: atRiskGoals.length,
      blockerCount: blockers.length,
    };
  }, [objectives, tasks, taskComments]);

  const teamSignals = useMemo(() => {
    return taskComments
      .filter((c) => c.type === 'bloqueo' || c.type === 'sugerencia')
      .slice()
      .reverse()
      .slice(0, 6);
  }, [taskComments]);

  const areaRows = useMemo(() => {
    return departments.map((dept) => {
      const deptTasks = tasks.filter((t) => t.department_id === dept.id);
      const done = deptTasks.filter((t) => t.status === 'completado').length;
      const pendingVal = deptTasks.filter((t) => t.status === 'en_validacion').length;
      const overdue = deptTasks.filter((t) => isTaskOverdue(t)).length;
      const deptObjectives = objectives.filter((o) => o.department_id === dept.id);
      const avgPct =
        deptObjectives.length > 0
          ? Math.round(
              deptObjectives.reduce((acc, o) => acc + computeObjectiveProgress(o), 0) /
                deptObjectives.length
            )
          : deptTasks.length > 0
            ? Math.round((done / deptTasks.length) * 100)
            : 0;

      return {
        id: dept.id,
        name: dept.name,
        totalTasks: deptTasks.length,
        doneTasks: done,
        pendingVal,
        overdue,
        avgPct,
      };
    });
  }, [departments, tasks, objectives]);

  const handleRunAI = async () => {
    setRunningAI(true);
    setAiError('');
    setCreatedMap({});
    try {
      await runControlAIDiagnosis();
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'No se pudo generar el resumen operativo con IA.'
      );
    } finally {
      setRunningAI(false);
    }
  };

  // =========================================================================
  // VISTA MINIMALISTA PARA OPERARIO
  // =========================================================================
  if (isOperario) {
    const myTasks = tasks.filter((t) => t.assigned_to === currentProfile.id);
    const activeMyTasks = myTasks.filter((t) => t.status !== 'completado');

    return (
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0F1217] px-5">
          <h1 className="text-[12.5px] font-semibold text-[#F5F5F5]">Mi Rendimiento</h1>
          <Button variant="secondary" size="xs" onClick={() => setActiveView('tareas')}>
            Mis tareas
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile
              label="Cumplimiento"
              value={`${personalPerf.complianceRate}%`}
              tone={personalPerf.complianceRate >= 75 ? 'ok' : 'warn'}
            />
            <KpiTile
              label="Pendientes"
              value={personalPerf.pendingOrInProgress}
            />
            <KpiTile
              label="En validación"
              value={personalPerf.inValidation}
              tone={personalPerf.inValidation > 0 ? 'warn' : 'ok'}
            />
            <KpiTile
              label="Atrasadas"
              value={personalPerf.overdue}
              tone={personalPerf.overdue > 0 ? 'danger' : 'ok'}
            />
          </section>

          <Card
            title="Tareas activas"
            meta={`${activeMyTasks.length}`}
            noPadding
          >
            {activeMyTasks.length === 0 ? (
              <div className="px-5 py-10 text-center text-[12px] text-[#6B7280]">
                Sin tareas pendientes.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {activeMyTasks.map((t) => {
                  const evCount = taskEvidences.filter((e) => e.task_id === t.id).length;
                  return (
                    <div
                      key={t.id}
                      onClick={() => navigateToTask(t.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') navigateToTask(t.id);
                      }}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10.5px] text-[#6B7280]">
                            {formatTaskCode(t.id)}
                          </span>
                          <p className="truncate text-[13px] font-medium text-[#F5F5F5]">
                            {t.title}
                          </p>
                          {evCount > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#5E9E76]">
                              <Image className="h-2.5 w-2.5" />
                              {evCount}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-[#9CA3AF]">
                          <TaskStatusIndicator status={t.status} />
                          <span className="font-mono text-[#6B7280]">{t.due_date}</span>
                        </div>
                      </div>

                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                        {t.status === 'en_validacion' ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#C4934A]">
                            <Lock className="h-3 w-3" />
                            Validación
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => openEvidenceModal(t.id)}
                          >
                            <Upload className="h-3 w-3" />
                            Entregar
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA EJECUTIVA COMPACTA PARA GERENTE Y JEFE
  // =========================================================================
  const auditColumns: DataTableColumn<AuditLog>[] = [
    {
      key: 'created_at',
      header: 'Fecha',
      sortable: true,
      widthClass: 'w-32 whitespace-nowrap',
      sortAccessor: (l) => l.created_at,
      render: (l) => (
        <span className="font-mono text-[11px] text-[#9CA3AF] whitespace-nowrap">
          {new Date(l.created_at).toLocaleString('es-PE', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'user',
      header: 'Usuario',
      render: (l) => (
        <span className="text-[12px] text-[#D1D5DB] whitespace-nowrap">
          {l.user_id ? profileMap.get(l.user_id)?.full_name ?? 'Usuario' : 'Sistema'}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Movimiento',
      render: (l) => <span className="text-[12.5px] text-[#F5F5F5]">{l.action}</span>,
    },
  ];

  const sectionTitle: Record<ControlSection, string> = {
    dashboard: 'Resumen Ejecutivo',
    areas: 'Desempeño por Área',
    logs: 'Actividad Reciente',
  };

  const teamMembersSummary = isGerente
    ? hierarchyTree?.allOperarios ?? []
    : jefePerf?.subordinates ?? [];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sub-Header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0F1217] px-5">
        <div className="flex items-center gap-3">
          <h1 className="text-[12.5px] font-semibold text-[#F5F5F5]">
            {sectionTitle[controlSection]}
          </h1>
          <div className="flex items-center rounded-[4px] bg-white/[0.04] p-0.5">
            {(
              [
                { id: 'dashboard', label: 'Resumen' },
                { id: 'areas', label: 'Áreas' },
                { id: 'logs', label: 'Actividad' },
              ] as { id: ControlSection; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setControlSection(tab.id)}
                className={`h-6 rounded-[3px] px-2.5 text-[11px] font-medium transition-colors ${
                  controlSection === tab.id
                    ? 'bg-white/[0.1] text-[#FFFFFF]'
                    : 'text-[#9CA3AF] hover:text-[#F5F5F5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {canRunAI && (
          <Button
            variant="secondary"
            size="xs"
            loading={runningAI}
            onClick={() => void handleRunAI()}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Diagnóstico IA</span>
          </Button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5">
        {/* 4 Essential Single-Line KPIs */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile
            label="Cumplimiento"
            value={`${metrics.globalCompliance}%`}
            tone={
              metrics.globalCompliance >= 70
                ? 'ok'
                : metrics.globalCompliance >= 45
                  ? 'warn'
                  : 'danger'
            }
            onClick={() => setActiveView('metas')}
          />
          <KpiTile
            label="A tiempo"
            value={`${metrics.onTimeRate}%`}
            tone="ok"
            onClick={() => setActiveView('tareas')}
          />
          <KpiTile
            label="Validación"
            value={metrics.pendingApprovalCount}
            tone={metrics.pendingApprovalCount > 0 ? 'warn' : 'ok'}
            onClick={() => {
              setActiveView('tareas');
              setDirectionQuickFilter('en_validacion');
            }}
          />
          <KpiTile
            label="En riesgo"
            value={metrics.atRiskGoalsCount + metrics.atRiskTasksCount}
            tone={
              metrics.atRiskGoalsCount + metrics.atRiskTasksCount > 0 ? 'danger' : 'ok'
            }
            onClick={() => {
              setActiveView('tareas');
              setDirectionQuickFilter('vencidas');
            }}
          />
        </section>

        {aiError && (
          <div className="rounded-[6px] border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[12px] text-[#C75B5B]">
            {aiError}
          </div>
        )}

        {/* Compact AI Executive Summary */}
        {lastDiagnosis && (
          <Card
            title="Diagnóstico Ejecutivo IA"
            meta={new Date(lastDiagnosis.generated_at).toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })}
            actions={
              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[#D1D5DB]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      lastDiagnosis.overall_health === 'critico'
                        ? '#C75B5B'
                        : lastDiagnosis.overall_health === 'atencion'
                          ? '#C4934A'
                          : '#5E9E76',
                  }}
                />
                {lastDiagnosis.overall_health}
              </span>
            }
          >
            <div className="space-y-4">
              <ol className="space-y-2">
                {lastDiagnosis.executive_summary.map((line, i) => (
                  <li key={i} className="flex items-baseline gap-3 text-[12.5px]">
                    <span className="font-mono text-[11px] text-[#6B7280]">0{i + 1}</span>
                    <span className="text-[#F5F5F5]">{line}</span>
                  </li>
                ))}
              </ol>

              {lastDiagnosis.findings.length > 0 && (
                <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] pt-3">
                  {lastDiagnosis.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-[12px]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#F5F5F5]">{f.entity_label}</p>
                        <p className="mt-0.5 text-[11.5px] text-[#9CA3AF]">
                          {f.issue} — <span className="text-[#D1D5DB]">{f.recommended_action}</span>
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
          </Card>
        )}

        {/* Executive Dashboard Summary */}
        {controlSection === 'dashboard' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left column: Metas & Validations */}
            <div className="xl:col-span-7 space-y-5">
              {metrics.pendingApproval.length > 0 && (
                <Card
                  title="Validaciones pendientes"
                  meta={`${metrics.pendingApproval.length}`}
                  noPadding
                >
                  <div className="divide-y divide-white/[0.05]">
                    {metrics.pendingApproval.slice(0, 5).map((t) => {
                      const assignee = t.assigned_to ? profileMap.get(t.assigned_to) : null;
                      const evCount = taskEvidences.filter((e) => e.task_id === t.id).length;
                      const canApprove = canUserApproveTask(currentProfile, t, profiles);
                      return (
                        <div
                          key={t.id}
                          onClick={() => navigateToTask(t.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') navigateToTask(t.id);
                          }}
                          className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px] hover:bg-white/[0.03] cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10.5px] text-[#6B7280]">
                                {formatTaskCode(t.id)}
                              </span>
                              <span className="truncate font-medium text-[#F5F5F5]">
                                {t.title}
                              </span>
                              {evCount > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#5E9E76]">
                                  <Image className="h-2.5 w-2.5" />
                                  {evCount}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                              {assignee?.full_name ?? 'Sin asignar'} ·{' '}
                              <span className="font-mono text-[#6B7280]">{t.due_date}</span>
                            </p>
                          </div>
                          {canApprove && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#D1D5DB]">
                              <Check className="h-3 w-3 text-[#5E9E76]" />
                              Revisar
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              <Card
                title="Avance de Metas"
                meta={`${objectives.length}`}
                actions={
                  <button
                    type="button"
                    onClick={() => setActiveView('metas')}
                    className="inline-flex items-center gap-1 text-[11.5px] text-[#9CA3AF] hover:text-[#FFFFFF] transition-colors"
                  >
                    Ver todas
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                }
                noPadding
              >
                {objectives.length === 0 ? (
                  <div className="px-5 py-10 text-center text-[12px] text-[#6B7280]">
                    Sin metas registradas.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {objectives.slice(0, 6).map((o: Objective) => {
                      const pct = computeObjectiveProgress(o);
                      return (
                        <div
                          key={o.id}
                          onClick={() => navigateToDirectionForObjective(o.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              navigateToDirectionForObjective(o.id);
                            }
                          }}
                          className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2.5">
                              <p className="truncate text-[13px] font-medium text-[#F5F5F5]">
                                {o.title}
                              </p>
                              <ObjectiveStatusIndicator status={o.status} />
                            </div>
                            <div className="mt-2 max-w-md ent-progress-track">
                              <div
                                className="ent-progress-bar"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: getObjectiveToneColor(o.status),
                                }}
                              />
                            </div>
                          </div>

                          <div className="shrink-0 text-right font-mono">
                            <span className="text-[14px] font-semibold text-[#FFFFFF] tabular-nums">
                              {pct}%
                            </span>
                            <p className="text-[10.5px] text-[#6B7280]">{o.deadline}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>

            {/* Right column: Compact Team Efficiency & Signals */}
            <div className="xl:col-span-5 space-y-5">
              <Card
                title="Rendimiento del Equipo"
                meta={`${teamMembersSummary.length}`}
                actions={
                  <button
                    type="button"
                    onClick={() => setActiveView('equipo')}
                    className="inline-flex items-center gap-1 text-[11.5px] text-[#9CA3AF] hover:text-[#FFFFFF] transition-colors"
                  >
                    Equipo
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                }
                noPadding
              >
                {teamMembersSummary.length === 0 ? (
                  <div className="px-5 py-8 text-center text-[12px] text-[#6B7280]">
                    Sin integrantes operativos asignados.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {teamMembersSummary.slice(0, 6).map((stat) => {
                      const barColor =
                        stat.complianceRate >= 75
                          ? '#5E9E76'
                          : stat.complianceRate >= 45
                            ? '#C4934A'
                            : '#C75B5B';
                      return (
                        <div
                          key={stat.profile.id}
                          className="flex items-center justify-between gap-4 px-5 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12.5px] font-medium text-[#F5F5F5]">
                              {stat.profile.full_name}
                            </p>
                            <p className="truncate text-[11px] text-[#6B7280]">
                              {stat.departmentName} · {stat.completed}/{stat.totalAssigned} tareas
                            </p>
                          </div>
                          <div className="flex w-28 shrink-0 items-center gap-2.5">
                            <div className="ent-progress-track flex-1">
                              <div
                                className="ent-progress-bar"
                                style={{
                                  width: `${stat.complianceRate}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>
                            <span className="w-9 text-right font-mono text-[12px] font-semibold text-[#FFFFFF] tabular-nums">
                              {stat.complianceRate}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card
                title="Alertas y Bloqueos"
                meta={`${teamSignals.length}`}
                noPadding
              >
                {teamSignals.length === 0 ? (
                  <div className="px-5 py-8 text-center text-[12px] text-[#6B7280]">
                    Sin bloqueos reportados.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {teamSignals.map((c) => {
                      const author = profileMap.get(c.author_id);
                      const task = taskMap.get(c.task_id);
                      return (
                        <div key={c.id} className="px-5 py-3 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <CommentTypeTag type={c.type} />
                            <span className="font-mono text-[10px] text-[#6B7280]">
                              {new Date(c.created_at).toLocaleDateString('es-PE', {
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                          </div>
                          <p className="mt-1 text-[#F5F5F5] leading-snug">{c.content}</p>
                          <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">
                            {author?.full_name ?? 'Colaborador'}
                            {task ? ` · ${task.title}` : ''}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {controlSection === 'areas' && (
          <Card title="Desempeño por Departamento" meta={`${areaRows.length}`} noPadding>
            {areaRows.length === 0 ? (
              <p className="py-10 text-center text-[12px] text-[#6B7280]">
                Sin departamentos registrados.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {areaRows.map((area) => {
                  const tone =
                    area.avgPct >= 70 ? '#5E9E76' : area.avgPct >= 45 ? '#C4934A' : '#C75B5B';
                  return (
                    <div key={area.id} className="px-5 py-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                        <span className="font-medium text-[#F5F5F5]">{area.name}</span>
                        <div className="flex items-center gap-3 font-mono text-[11.5px]">
                          <span className="text-[#9CA3AF]">
                            {area.doneTasks}/{area.totalTasks} tareas
                          </span>
                          {area.pendingVal > 0 && (
                            <span className="text-[#C4934A]">{area.pendingVal} valid.</span>
                          )}
                          {area.overdue > 0 && (
                            <span className="text-[#C75B5B]">{area.overdue} venc.</span>
                          )}
                          <span className="font-semibold text-[#FFFFFF]">{area.avgPct}%</span>
                        </div>
                      </div>
                      <div className="ent-progress-track">
                        <div
                          className="ent-progress-bar"
                          style={{ width: `${area.avgPct}%`, backgroundColor: tone }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        )}

        {controlSection === 'logs' && (
          <DataTable
            data={auditLogs}
            columns={auditColumns}
            pageSize={15}
            emptyTitle="Sin actividad registrada"
            emptyDescription="Los movimientos sobre metas, tareas y evidencias aparecen aquí automáticamente."
          />
        )}
      </div>
    </div>
  );
};
