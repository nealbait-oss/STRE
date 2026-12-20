import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  CheckSquare,
  ChevronRight,
  Image,
  Kanban,
  List,
  Lock,
  Plus,
  Repeat,
  Search,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import {
  canAssignTaskToMember,
  canUserApproveTask,
  canUserManageTask,
  formatTaskCode,
  getLocalIsoDate,
  getRecurrenceLabel,
  isTaskOverdue,
} from '../../services/tasksService';
import { getDirectSupervisor } from '../../services/teamService';
import { TaskStatus } from '../../types/stre';
import { Button } from '../ui/Button';
import { PriorityIndicator, TaskStatusIndicator } from '../ui/StatusIndicator';
import { NewTaskModal } from './NewTaskModal';
import { TaskCard } from './TaskCard';
import { TaskDrawer } from './TaskDrawer';

const COLUMNS: { id: TaskStatus; label: string; dotColor: string }[] = [
  { id: 'pendiente', label: 'Pendiente', dotColor: '#64748B' },
  { id: 'en_curso', label: 'En curso', dotColor: '#2563EB' },
  { id: 'en_validacion', label: 'En validación', dotColor: '#F59E0B' },
  { id: 'completado', label: 'Completado', dotColor: '#10B981' },
];

export const DirectionView: React.FC = () => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const taskComments = useStreStore((s) => s.taskComments);
  const taskChecklists = useStreStore((s) => s.taskChecklists);

  const directionViewMode = useStreStore((s) => s.directionViewMode);
  const setDirectionViewMode = useStreStore((s) => s.setDirectionViewMode);
  const directionQuickFilter = useStreStore((s) => s.directionQuickFilter);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);
  const selectedObjectiveFilter = useStreStore((s) => s.selectedObjectiveFilter);
  const clearObjectiveFilter = useStreStore((s) => s.clearObjectiveFilter);
  const focusedTaskId = useStreStore((s) => s.focusedTaskId);
  const setFocusedTaskId = useStreStore((s) => s.setFocusedTaskId);
  const transitionTaskStatus = useStreStore((s) => s.transitionTaskStatus);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const reassignPendingTasks = useStreStore((s) => s.reassignPendingTasks);

  const [search, setSearch] = useState('');
  const [objFilter, setObjFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [reassigning, setReassigning] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusedTaskId) {
      setSelectedTaskId(focusedTaskId);
      setFocusedTaskId(null);
    }
  }, [focusedTaskId, setFocusedTaskId]);

  const { company, companyRoles, permissions, canAssignTasks, canApproveTasks, canViewAllKpis } =
    useAuthRole();
  const canCreateTasks = canAssignTasks;
  const isOperario = !canViewAllKpis && !canAssignTasks && !canApproveTasks;
  const todayIso = getLocalIsoDate();

  const effectiveObjFilter =
    selectedObjectiveFilter || (objFilter === 'all' ? null : objFilter);

  const objectiveMap = useMemo(
    () => new Map(objectives.map((o) => [o.id, o])),
    [objectives]
  );
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const checklistStatsByTask = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const item of taskChecklists) {
      const current = map.get(item.task_id) ?? { total: 0, done: 0 };
      current.total += 1;
      if (item.is_completed) current.done += 1;
      map.set(item.task_id, current);
    }
    return map;
  }, [taskChecklists]);

  const scopedTasks = useMemo(() => {
    if (!currentProfile) return [];
    if (canViewAllKpis) {
      return tasks;
    }
    if (canAssignTasks || canApproveTasks) {
      return tasks.filter((t) => {
        if (t.department_id === currentProfile.department_id || t.assigned_to === currentProfile.id) {
          return true;
        }
        const sup = getDirectSupervisor(profiles, t.assigned_to);
        return sup?.id === currentProfile.id;
      });
    }
    return tasks.filter((t) => t.assigned_to === currentProfile.id);
  }, [tasks, currentProfile, profiles, canViewAllKpis, canAssignTasks, canApproveTasks]);

  const metrics = useMemo(() => {
    return {
      total: scopedTasks.length,
      pending: scopedTasks.filter((t) => t.status === 'pendiente').length,
      inProgress: scopedTasks.filter((t) => t.status === 'en_curso').length,
      pendingVal: scopedTasks.filter((t) => t.status === 'en_validacion').length,
      done: scopedTasks.filter((t) => t.status === 'completado').length,
      overdue: scopedTasks.filter((t) => isTaskOverdue(t)).length,
    };
  }, [scopedTasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTasks.filter((t) => {
      if (effectiveObjFilter && t.objective_id !== effectiveObjFilter) return false;
      if (assigneeFilter !== 'all' && t.assigned_to !== assigneeFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (directionQuickFilter === 'en_validacion' && t.status !== 'en_validacion') return false;
      if (directionQuickFilter === 'vencidas' && !isTaskOverdue(t)) return false;
      if (directionQuickFilter === 'mias' && t.assigned_to !== currentProfile?.id) return false;
      if (q) {
        const obj = t.objective_id ? objectiveMap.get(t.objective_id) : null;
        const assignee = t.assigned_to ? profileMap.get(t.assigned_to) : null;
        const dept = t.department_id ? deptMap.get(t.department_id) : null;
        const hay = `${formatTaskCode(t.id)} ${t.title} ${t.description} ${obj?.title ?? ''} ${
          assignee?.full_name ?? ''
        } ${dept?.name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedTasks,
    effectiveObjFilter,
    assigneeFilter,
    statusFilter,
    directionQuickFilter,
    currentProfile?.id,
    search,
    objectiveMap,
    profileMap,
    deptMap,
  ]);

  if (!currentProfile) return null;

  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData('text/plain', taskId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnColumn = (e: React.DragEvent, targetStatus: TaskStatus) => {
    e.preventDefault();
    setDragOverCol(null);
    const taskId = e.dataTransfer.getData('text/plain');
    if (taskId) void transitionTaskStatus(taskId, targetStatus);
  };

  const formatDueSubtitle = (dueDate: string, dueTime?: string | null) => {
    const dateLabel = dueDate === todayIso ? 'Hoy' : dueDate;
    return dueTime ? `${dateLabel}, ${dueTime.slice(0, 5)}` : dateLabel;
  };

  const filteredObjEntity = effectiveObjFilter ? objectiveMap.get(effectiveObjFilter) ?? null : null;

  const tabs = [
    {
      id: 'all',
      label: 'Todas',
      count: metrics.total,
      active: directionQuickFilter === 'all' && statusFilter === 'all',
      onClick: () => {
        setDirectionQuickFilter('all');
        setStatusFilter('all');
      },
    },
    {
      id: 'pendiente',
      label: 'Pendientes',
      count: metrics.pending,
      active: directionQuickFilter === 'all' && statusFilter === 'pendiente',
      onClick: () => {
        setDirectionQuickFilter('all');
        setStatusFilter('pendiente');
      },
    },
    {
      id: 'en_curso',
      label: 'En curso',
      count: metrics.inProgress,
      active: directionQuickFilter === 'all' && statusFilter === 'en_curso',
      onClick: () => {
        setDirectionQuickFilter('all');
        setStatusFilter('en_curso');
      },
    },
    {
      id: 'en_validacion',
      label: 'En validación',
      count: metrics.pendingVal,
      active:
        directionQuickFilter === 'en_validacion' ||
        (directionQuickFilter === 'all' && statusFilter === 'en_validacion'),
      onClick: () => {
        setDirectionQuickFilter('all');
        setStatusFilter('en_validacion');
      },
    },
    {
      id: 'vencidas',
      label: 'Vencidas',
      count: metrics.overdue,
      tone: 'danger' as const,
      active: directionQuickFilter === 'vencidas',
      onClick: () => {
        setDirectionQuickFilter('vencidas');
        setStatusFilter('all');
      },
    },
    {
      id: 'completado',
      label: 'Completadas',
      count: metrics.done,
      active: directionQuickFilter === 'all' && statusFilter === 'completado',
      onClick: () => {
        setDirectionQuickFilter('all');
        setStatusFilter('completado');
      },
    },
  ];

  const selectedAssigneeProfile =
    !isOperario && assigneeFilter !== 'all' ? profileMap.get(assigneeFilter) ?? null : null;
  const selectedMemberPending = selectedAssigneeProfile
    ? scopedTasks.filter(
        (t) =>
          t.assigned_to === selectedAssigneeProfile.id &&
          (t.status === 'pendiente' || t.status === 'en_curso') &&
          canUserManageTask(currentProfile, t, profiles, permissions, companyRoles, company)
      )
    : [];
  const memberReassignCandidates = selectedAssigneeProfile
    ? profiles.filter(
        (p) =>
          p.id !== selectedAssigneeProfile.id &&
          p.is_active !== false &&
          canAssignTaskToMember(currentProfile, p, companyRoles, permissions, company)
      )
    : [];

  const handleConfirmMemberReassign = async () => {
    if (!selectedAssigneeProfile || !reassignTargetId || reassigning) return;
    setReassigning(true);
    try {
      const moved = await reassignPendingTasks(selectedAssigneeProfile.id, reassignTargetId);
      if (moved > 0) {
        setReassignOpen(false);
        setReassignTargetId('');
      }
    } finally {
      setReassigning(false);
    }
  };

  const hasFilters = Boolean(
    filteredObjEntity ||
      assigneeFilter !== 'all' ||
      directionQuickFilter !== 'all' ||
      statusFilter !== 'all' ||
      search
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8" ref={containerRef}>
      <div className="space-y-5">
        {/* Top Row: Underline Tabs + Right Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                className={`relative inline-flex min-h-[44px] md:min-h-0 items-center shrink-0 pb-2 md:pb-3 text-[13.5px] transition-colors ${
                  tab.active
                    ? 'font-semibold text-[#0F172A]'
                    : 'font-medium text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        tab.tone === 'danger'
                          ? 'bg-red-50 text-[#DC2626]'
                          : tab.active
                            ? 'bg-blue-50 text-[#2563EB]'
                            : 'bg-slate-100 text-[#64748B]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </span>
                {tab.active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#2563EB]" />
                )}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pb-2">
            {/* Compact List / Kanban Switch on Desktop */}
            <div className="hidden md:flex items-center rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-0.5">
              <button
                type="button"
                onClick={() => setDirectionViewMode('table')}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                  directionViewMode === 'table'
                    ? 'bg-[#2563EB] text-[#FFFFFF]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
                title="Vista de lista"
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDirectionViewMode('kanban')}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                  directionViewMode === 'kanban'
                    ? 'bg-[#2563EB] text-[#FFFFFF]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
                title="Tablero Kanban"
              >
                <Kanban className="h-3.5 w-3.5" />
              </button>
            </div>

            {canCreateTasks && (
              <Button variant="primary" size="xs" onClick={() => setNewTaskOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Nueva tarea
              </Button>
            )}
          </div>
        </div>

        {/* Clean Compact Search + Goal Filter Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tarea o responsable..."
              className="ent-input h-9 pl-9 text-[13px]"
            />
          </div>

          {objectives.length > 0 && (
            <select
              value={effectiveObjFilter ?? 'all'}
              onChange={(e) => {
                clearObjectiveFilter();
                setObjFilter(e.target.value);
              }}
              className="ent-input h-9 w-auto text-[12.5px]"
              aria-label="Filtrar por meta"
            >
              <option value="all">Todas las metas</option>
              {objectives.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title.slice(0, 38)}
                </option>
              ))}
            </select>
          )}

          {!isOperario && profiles.length > 1 && (
            <select
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setReassignOpen(false);
                setReassignTargetId('');
              }}
              className="ent-input h-9 w-auto text-[12.5px]"
              aria-label="Filtrar por responsable"
            >
              <option value="all">Todos los responsables</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          )}

          {selectedMemberPending.length > 0 && memberReassignCandidates.length > 0 && !reassignOpen && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setReassignTargetId(memberReassignCandidates[0]?.id ?? '');
                setReassignOpen(true);
              }}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
              Reasignar pendientes ({selectedMemberPending.length})
            </Button>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                clearObjectiveFilter();
                setObjFilter('all');
                setAssigneeFilter('all');
                setStatusFilter('all');
                setDirectionQuickFilter('all');
                setSearch('');
                setReassignOpen(false);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium text-[#64748B] hover:bg-white hover:text-[#0F172A] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              Limpiar
            </button>
          )}
        </div>

        {reassignOpen &&
          selectedAssigneeProfile &&
          selectedMemberPending.length > 0 &&
          memberReassignCandidates.length > 0 && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12.5px] font-medium text-[#334155]">
                Transferir {selectedMemberPending.length}{' '}
                {selectedMemberPending.length === 1 ? 'pendiente' : 'pendientes'} de{' '}
                <strong className="text-[#0F172A]">{selectedAssigneeProfile.full_name}</strong> a:
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  className="ent-input sm:w-64"
                  aria-label="Seleccionar reemplazo"
                >
                  {memberReassignCandidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="primary"
                    size="xs"
                    loading={reassigning}
                    disabled={!reassignTargetId || reassigning}
                    onClick={() => void handleConfirmMemberReassign()}
                  >
                    Transferir
                  </Button>
                  <Button
                    variant="tertiary"
                    size="xs"
                    disabled={reassigning}
                    onClick={() => setReassignOpen(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            </div>
          )}

        {/* Mobile View (< 768px) OR Desktop Clean List View */}
        <div className={directionViewMode === 'kanban' ? 'md:hidden space-y-2.5' : 'space-y-2.5'}>
          {filteredTasks.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-12 text-center space-y-3">
              <div>
                <p className="text-[14px] font-semibold text-[#334155]">Sin tareas en esta vista</p>
                <p className="mt-1 text-[12.5px] text-[#64748B]">
                  {hasFilters
                    ? 'No hay coincidencias con los filtros seleccionados.'
                    : canCreateTasks
                      ? 'Crea tu primera tarea operativa para comenzar a dar seguimiento.'
                      : 'No tienes tareas pendientes asignadas en este momento.'}
                </p>
              </div>
              {hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    clearObjectiveFilter();
                    setObjFilter('all');
                    setAssigneeFilter('all');
                    setStatusFilter('all');
                    setDirectionQuickFilter('all');
                    setSearch('');
                    setReassignOpen(false);
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : (
                canCreateTasks && (
                  <Button variant="primary" size="sm" onClick={() => setNewTaskOpen(true)}>
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    Crear primera tarea
                  </Button>
                )
              )}
            </div>
          ) : (
            filteredTasks.map((task) => {
              const dept = task.department_id ? deptMap.get(task.department_id) : null;
              const assignee = task.assigned_to ? profileMap.get(task.assigned_to) : null;
              const evCount = taskEvidences.filter((e) => e.task_id === task.id).length;
              const ck = checklistStatsByTask.get(task.id);
              const recLabel = getRecurrenceLabel(task.recurrence_rule);
              const overdue = isTaskOverdue(task);
              const isSelected = selectedTaskId === task.id;
              const isDone = task.status === 'completado';
              const isInProgress = task.status === 'en_curso';
              const isValidation = task.status === 'en_validacion';
              const canManageThis = canUserManageTask(
                currentProfile,
                task,
                profiles,
                permissions,
                companyRoles,
                company
              );
              const canApproveThis = canUserApproveTask(
                currentProfile,
                task,
                profiles,
                permissions,
                companyRoles,
                company
              );

              return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTaskId(task.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTaskId(task.id);
                    }
                  }}
                  className={`flex items-center justify-between gap-4 rounded-xl border bg-[#FFFFFF] px-4 py-3.5 sm:px-5 sm:py-4 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/10'
                      : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                  }`}
                >
                  {/* Left Checkbox / Status Indicator + Center Title/Subtitle */}
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!canManageThis) {
                          setSelectedTaskId(task.id);
                          return;
                        }
                        if (task.status === 'pendiente') {
                          void transitionTaskStatus(task.id, 'en_curso');
                        } else if (task.status === 'en_curso') {
                          if (!canApproveThis) {
                            openEvidenceModal(task.id);
                          } else {
                            void transitionTaskStatus(task.id, 'completado');
                          }
                        } else {
                          setSelectedTaskId(task.id);
                        }
                      }}
                      title={
                        !canManageThis
                          ? 'Ver detalle'
                          : task.status === 'pendiente'
                            ? 'Iniciar tarea'
                            : task.status === 'en_curso'
                              ? !canApproveThis
                                ? 'Entregar con evidencia'
                                : 'Marcar completada'
                              : 'Ver detalle'
                      }
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
                        isDone
                          ? 'border-[#10B981] bg-[#10B981] text-white'
                          : isInProgress
                            ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                            : isValidation
                              ? 'border-[#F59E0B] bg-amber-50 text-[#D97706]'
                              : 'border-[#CBD5E1] bg-white hover:border-[#2563EB]'
                      }`}
                    >
                      {isDone && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                      {isInProgress && <span className="h-2 w-2 rounded-full bg-[#2563EB]" />}
                      {isValidation && <Lock className="h-3 w-3" strokeWidth={2.2} />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p
                          className={`truncate text-[14px] sm:text-[14.5px] font-semibold ${
                            isDone ? 'text-[#64748B] line-through' : 'text-[#0F172A]'
                          }`}
                        >
                          {task.title}
                        </p>
                        {recLabel && (
                          <Repeat
                            className="h-3.5 w-3.5 shrink-0 text-[#2563EB]"
                            aria-label={`Recurrente ${recLabel}`}
                          />
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#64748B]">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-[#94A3B8]" strokeWidth={1.75} />
                          {dept?.name ?? 'General'}
                        </span>
                        <span>·</span>
                        <span className={overdue ? 'font-medium text-[#DC2626]' : ''}>
                          {formatDueSubtitle(task.due_date, task.due_time)}
                        </span>
                        {overdue && (
                          <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#DC2626]">
                            Vencida
                          </span>
                        )}
                        {!isOperario && assignee && (
                          <>
                            <span className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline">{assignee.full_name}</span>
                          </>
                        )}
                        {ck && ck.total > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                              <CheckSquare className="h-3 w-3 text-[#64748B]" />
                              {ck.done}/{ck.total}
                            </span>
                          </>
                        )}
                        {evCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#10B981]">
                              <Image className="h-3 w-3" />
                              {evCount}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Pill + Arrow */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    {isOperario || task.status === 'en_validacion' ? (
                      <TaskStatusIndicator status={task.status} />
                    ) : (
                      <PriorityIndicator priority={task.priority} />
                    )}
                    <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Kanban Board (when user toggles to Kanban mode) */}
        {directionViewMode === 'kanban' && (
          <div className="hidden md:grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COLUMNS.map((col) => {
              const colTasks = filteredTasks.filter((t) => t.status === col.id);
              const isValidationCol = col.id === 'en_validacion';
              const isDragTarget = dragOverCol === col.id;

              return (
                <section
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverCol(col.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === col.id) setDragOverCol(null);
                  }}
                  onDrop={(e) => handleDropOnColumn(e, col.id)}
                  className={`flex min-w-0 flex-col rounded-xl border transition-colors ${
                    isDragTarget
                      ? 'border-[#2563EB] bg-blue-50/40'
                      : 'border-[#E2E8F0] bg-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#F1F5F9] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: col.dotColor }}
                      />
                      <h2 className="text-[13px] font-semibold text-[#0F172A]">{col.label}</h2>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#64748B]">
                        {colTasks.length}
                      </span>
                    </div>
                    {isValidationCol && !canApproveTasks && (
                      <Lock className="h-3.5 w-3.5 text-[#D97706]" />
                    )}
                  </div>

                  <div className="space-y-3 p-3">
                    {colTasks.length === 0 ? (
                      <div className="py-8 text-center text-[12px] text-[#64748B]">
                        Sin tareas
                      </div>
                    ) : (
                      colTasks.map((task) => {
                        const cList = taskComments.filter((c) => c.task_id === task.id);
                        const evCount = taskEvidences.filter((e) => e.task_id === task.id).length;
                        const ck = checklistStatsByTask.get(task.id);
                        return (
                          <TaskCard
                            key={task.id}
                            task={task}
                            objective={
                              task.objective_id ? objectiveMap.get(task.objective_id) : undefined
                            }
                            assignee={
                              task.assigned_to ? profileMap.get(task.assigned_to) : undefined
                            }
                            currentUser={currentProfile}
                            profiles={profiles}
                            commentCount={cList.length}
                            evidenceCount={evCount}
                            checklistTotal={ck?.total ?? 0}
                            checklistDone={ck?.done ?? 0}
                            hasBlocker={cList.some((c) => c.type === 'bloqueo')}
                            isSelected={selectedTaskId === task.id}
                            onSelect={() => setSelectedTaskId(task.id)}
                            onDragStart={handleDragStart}
                          />
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Drawers & Modals */}
      <TaskDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
      {canCreateTasks && (
        <NewTaskModal
          open={newTaskOpen}
          defaultObjectiveId={effectiveObjFilter}
          onClose={() => setNewTaskOpen(false)}
        />
      )}
    </div>
  );
};
