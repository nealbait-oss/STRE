import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, Edit2, Lock, Sparkles } from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import { Button } from '../ui/Button';
import {
  getObjectiveToneColor,
  ObjectiveStatusIndicator,
  TaskStatusIndicator,
} from '../ui/StatusIndicator';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import {
  canUserEditObjective,
  computeObjectiveProgress,
} from '../../services/objectivesService';
import { canUserApproveTask, canUserManageTask } from '../../services/tasksService';
import { Objective } from '../../types/stre';

interface ObjectiveDetailDrawerProps {
  objectiveId: string | null;
  onClose: () => void;
  onEdit: (obj: Objective) => void;
  onOpenAIBreakdown: (obj: Objective) => void;
}

export const ObjectiveDetailDrawer: React.FC<ObjectiveDetailDrawerProps> = ({
  objectiveId,
  onClose,
  onEdit,
  onOpenAIBreakdown,
}) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const transitionTaskStatus = useStreStore((s) => s.transitionTaskStatus);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const { company, companyRoles, permissions, canManageObjectives } = useAuthRole();
  const objective = objectiveId ? objectives.find((o) => o.id === objectiveId) ?? null : null;
  if (!objective || !currentProfile) return null;

  const handleTaskQuickAction = async (taskId: string, nextStatus: 'en_curso' | 'completado') => {
    if (busyTaskId) return;
    setBusyTaskId(taskId);
    try {
      await transitionTaskStatus(taskId, nextStatus);
    } finally {
      setBusyTaskId(null);
    }
  };

  const canEdit = canUserEditObjective(currentProfile, objective, permissions);
  const owner = objective.owner_id ? profiles.find((p) => p.id === objective.owner_id) : null;
  const dept = objective.department_id
    ? departments.find((d) => d.id === objective.department_id)
    : null;
  const linkedTasks = tasks.filter((t) => t.objective_id === objective.id);
  const doneCount = linkedTasks.filter((t) => t.status === 'completado').length;
  const pct = computeObjectiveProgress(objective);

  const fmtVal = (v: number) => {
    const n = v >= 1000 ? v.toLocaleString('es-PE') : Number.isInteger(v) ? String(v) : v.toFixed(1);
    if (objective.metric_unit === 'moneda') return `S/ ${n}`;
    if (objective.metric_unit === '%') return `${n}%`;
    return `${n} u.`;
  };

  return (
    <Drawer
      open={Boolean(objective)}
      onClose={onClose}
      code={`MET-${objective.id.slice(0, 4).toUpperCase()} · META`}
      title={objective.title}
      subtitle={objective.description || undefined}
      widthClass="max-w-[520px]"
      headerActions={
        canManageObjectives || canEdit ? (
          <div className="flex items-center gap-1">
            {canManageObjectives && (
              <Button variant="secondary" size="xs" onClick={() => onOpenAIBreakdown(objective)}>
                <Sparkles className="h-3 w-3" strokeWidth={1.5} />
                Desglose IA
              </Button>
            )}
            {canEdit && (
              <Button variant="secondary" size="xs" onClick={() => onEdit(objective)}>
                <Edit2 className="h-3 w-3" strokeWidth={1.5} />
                Editar
              </Button>
            )}
          </div>
        ) : undefined
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-[#64748B]">
            {doneCount}/{linkedTasks.length} tareas completadas
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onClose();
              navigateToDirectionForObjective(objective.id);
            }}
          >
            Abrir en Tareas
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>
        </div>
      }
    >
      {/* KPI Progress */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#475569]">
            Cumplimiento acumulado
          </span>
          <ObjectiveStatusIndicator status={objective.status} />
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <span className="font-mono text-[24px] font-semibold text-[#0F172A] tabular-nums">
            {pct}%
          </span>
          <span className="font-mono text-[12px] text-[#475569] tabular-nums">
            {fmtVal(objective.current_value)} / {fmtVal(objective.target_value)}
          </span>
        </div>

        <div className="ent-progress-track">
          <div
            className="ent-progress-bar"
            style={{ width: `${pct}%`, backgroundColor: getObjectiveToneColor(objective.status) }}
          />
        </div>
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2">
          <p className="text-[10.5px] uppercase tracking-[0.05em] text-[#64748B]">Responsable</p>
          <p className="mt-0.5 text-[12px] font-medium text-[#0F172A] truncate">
            {owner?.full_name ?? 'Sin asignar'}
          </p>
          <p className="text-[11px] text-[#475569] truncate">
            {owner ? getMemberDisplayTitle(owner, companyRoles) : ''}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2">
          <p className="text-[10.5px] uppercase tracking-[0.05em] text-[#64748B]">Departamento</p>
          <p className="mt-0.5 text-[12px] font-medium text-[#0F172A] truncate">
            {dept?.name ?? 'Corporativo'}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2">
          <p className="text-[10.5px] uppercase tracking-[0.05em] text-[#64748B]">Fecha límite</p>
          <p className="mt-0.5 font-mono text-[12px] font-medium text-[#0F172A]">
            {objective.deadline}
          </p>
        </div>
      </div>

      {/* Linked Tasks */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#475569]">
          Tareas vinculadas ({linkedTasks.length})
        </h3>

        {linkedTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] p-4 text-center text-[12px] text-[#64748B]">
            Sin tareas vinculadas. {canManageObjectives ? 'Usa "Desglose IA" o créalas en Tareas.' : ''}
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F9] rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]">
            {linkedTasks.map((t) => {
              const assignee = t.assigned_to ? profiles.find((p) => p.id === t.assigned_to) : null;
              const canApprove = canUserApproveTask(
                currentProfile,
                t,
                profiles,
                permissions,
                companyRoles,
                company
              );
              const canManage = canUserManageTask(
                currentProfile,
                t,
                profiles,
                permissions,
                companyRoles,
                company
              );

              return (
                <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <TaskStatusIndicator status={t.status} />
                      {t.requires_approval && t.status !== 'completado' && (
                        <span className="font-mono text-[10px] text-[#D97706]">APROBACIÓN</span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] font-medium text-[#0F172A]">
                      {t.title}
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      {assignee?.full_name ?? 'Sin asignar'} ·{' '}
                      <span className="font-mono">{t.due_date}</span>
                    </p>
                  </div>

                  {canManage && (
                    <div className="shrink-0">
                      {t.status === 'en_validacion' ? (
                        canApprove ? (
                          <Button
                            variant="primary"
                            size="xs"
                            loading={busyTaskId === t.id}
                            disabled={Boolean(busyTaskId)}
                            onClick={() => void handleTaskQuickAction(t.id, 'completado')}
                          >
                            <Check className="h-3 w-3" />
                            Aprobar
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#D97706]">
                            <Lock className="h-3 w-3" />
                            Validación
                          </span>
                        )
                      ) : t.status !== 'completado' ? (
                        <Button
                          variant="secondary"
                          size="xs"
                          loading={busyTaskId === t.id}
                          disabled={Boolean(busyTaskId)}
                          onClick={() =>
                            void handleTaskQuickAction(
                              t.id,
                              t.status === 'pendiente' ? 'en_curso' : 'completado'
                            )
                          }
                        >
                          {t.status === 'pendiente'
                            ? 'Iniciar'
                            : !canApprove
                              ? 'Entregar'
                              : 'Completar'}
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      ) : (
                        <span className="font-mono text-[10.5px] text-[#16A34A]">OK</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Drawer>
  );
};
