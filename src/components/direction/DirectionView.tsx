import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  Image,
  Kanban,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import {
  canUserApproveTask,
  formatTaskCode,
  isTaskAtRisk,
  isTaskOverdue,
} from '../../services/tasksService';
import { getDirectSupervisor } from '../../services/teamService';
import { Task, TaskPriority, TaskStatus } from '../../types/stre';
import { Button } from '../ui/Button';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { PriorityIndicator, TaskStatusIndicator } from '../ui/StatusIndicator';
import { NewTaskModal } from './NewTaskModal';
import { TaskCard } from './TaskCard';
import { TaskDrawer } from './TaskDrawer';

const COLUMNS: { id: TaskStatus; label: string; dotColor: string }[] = [
  { id: 'pendiente', label: 'Pendiente', dotColor: '#6B7280' },
  { id: 'en_curso', label: 'En curso', dotColor: '#F5F5F5' },
  { id: 'en_validacion', label: 'En validación', dotColor: '#C4934A' },
  { id: 'completado', label: 'Completado', dotColor: '#5E9E76' },
];

export const DirectionView: React.FC = () => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const taskComments = useStreStore((s) => s.taskComments);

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

  const [search, setSearch] = useState('');
  const [objFilter, setObjFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuTaskId(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (focusedTaskId) {
      setSelectedTaskId(focusedTaskId);
      setFocusedTaskId(null);
    }
  }, [focusedTaskId, setFocusedTaskId]);

  if (!currentProfile) return null;

  const canCreateTasks = currentProfile.role === 'gerente' || currentProfile.role === 'jefe';
  const isOperario = currentProfile.role === 'operario';

  const effectiveObjFilter =
    selectedObjectiveFilter || (objFilter === 'all' ? null : objFilter);

  const objectiveMap = useMemo(
    () => new Map(objectives.map((o) => [o.id, o])),
    [objectives]
  );
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const scopedTasks = useMemo(() => {
    if (currentProfile.role === 'operario') {
      return tasks.filter((t) => t.assigned_to === currentProfile.id);
    }
    if (currentProfile.role === 'jefe') {
      return tasks.filter((t) => {
        if (t.department_id === currentProfile.department_id || t.assigned_to === currentProfile.id) {
          return true;
        }
        const sup = getDirectSupervisor(profiles, t.assigned_to);
        return sup?.id === currentProfile.id;
      });
    }
    return tasks;
  }, [tasks, currentProfile, profiles]);

  const metrics = useMemo(() => {
    return {
      total: scopedTasks.length,
      inProgress: scopedTasks.filter((t) => t.status === 'en_curso').length,
      pendingVal: scopedTasks.filter((t) => t.status === 'en_validacion').length,
      overdue: scopedTasks.filter((t) => isTaskOverdue(t)).length,
      done: scopedTasks.filter((t) => t.status === 'completado').length,
    };
  }, [scopedTasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTasks.filter((t) => {
      if (effectiveObjFilter && t.objective_id !== effectiveObjFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (directionQuickFilter === 'en_validacion' && t.status !== 'en_validacion') return false;
      if (directionQuickFilter === 'vencidas' && !isTaskOverdue(t)) return false;
      if (directionQuickFilter === 'mias' && t.assigned_to !== currentProfile.id) return false;
      if (q) {
        const obj = t.objective_id ? objectiveMap.get(t.objective_id) : null;
        const assignee = t.assigned_to ? profileMap.get(t.assigned_to) : null;
        const hay = `${t.title} ${t.description} ${obj?.title ?? ''} ${
          assignee?.full_name ?? ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedTasks,
    effectiveObjFilter,
    statusFilter,
    directionQuickFilter,
    currentProfile.id,
    search,
    objectiveMap,
    profileMap,
  ]);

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

  const priorityRank: Record<TaskPriority, number> = { alta: 1, media: 2, baja: 3 };

  const columns: DataTableColumn<Task>[] = [
    {
      key: 'title',
      header: 'Tarea',
      sortable: true,
      sortAccessor: (t) => t.title,
      render: (t) => {
        const evCount = taskEvidences.filter((e) => e.task_id === t.id).length;
        const atRisk = isTaskAtRisk(t, taskComments);
        const obj = t.objective_id ? objectiveMap.get(t.objective_id) : null;
        return (
          <div className="min-w-[210px] max-w-[380px]">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10.5px] text-[#6B7280]">
                {formatTaskCode(t.id)}
              </span>
              <p className="truncate font-medium text-[#F5F5F5]">{t.title}</p>
              {evCount > 0 && (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#5E9E76]">
                  <Image className="h-2.5 w-2.5" strokeWidth={1.6} />
                  {evCount}
                </span>
              )}
              {atRisk && t.status !== 'completado' && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C75B5B]" title="En riesgo" />
              )}
            </div>
            {obj && (
              <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">{obj.title}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'assignee',
      header: 'Responsable',
      sortable: true,
      sortAccessor: (t) => (t.assigned_to ? profileMap.get(t.assigned_to)?.full_name ?? '' : ''),
      render: (t) => {
        const p = t.assigned_to ? profileMap.get(t.assigned_to) : null;
        return (
          <span className="text-[12px] text-[#D1D5DB] whitespace-nowrap">
            {p?.full_name ?? 'Sin asignar'}
          </span>
        );
      },
    },
    {
      key: 'due_date',
      header: 'Límite',
      sortable: true,
      sortAccessor: (t) => t.due_date,
      render: (t) => (
        <span
          className={`font-mono text-[11.5px] whitespace-nowrap ${
            isTaskOverdue(t) ? 'text-[#C75B5B]' : 'text-[#9CA3AF]'
          }`}
        >
          {t.due_date}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      sortable: true,
      sortAccessor: (t) => t.status,
      render: (t) => <TaskStatusIndicator status={t.status} />,
    },
    {
      key: 'priority',
      header: 'Prioridad',
      sortable: true,
      sortAccessor: (t) => priorityRank[t.priority],
      render: (t) => <PriorityIndicator priority={t.priority} />,
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      widthClass: 'w-12',
      render: (t) => {
        const canApprove = canUserApproveTask(currentProfile, t, profiles);
        const isMenuOpen = openMenuTaskId === t.id;
        return (
          <div
            className="relative inline-flex justify-end"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpenMenuTaskId(isMenuOpen ? null : t.id)}
              className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#6B7280] hover:bg-white/[0.08] hover:text-[#FFFFFF] transition-colors"
              title="Acciones de tarea"
              aria-label="Acciones de tarea"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.6} />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-8 z-40 w-48 rounded-[6px] border border-white/[0.1] bg-[#12151B] py-1 text-left shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuTaskId(null);
                    setSelectedTaskId(t.id);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                >
                  <Eye className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                  Ver detalle y evidencia
                </button>

                {t.status === 'pendiente' && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuTaskId(null);
                      void transitionTaskStatus(t.id, 'en_curso');
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                  >
                    <ArrowRight className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                    Iniciar tarea
                  </button>
                )}

                {t.status === 'en_curso' && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuTaskId(null);
                      if (isOperario) {
                        openEvidenceModal(t.id);
                      } else {
                        void transitionTaskStatus(t.id, 'completado');
                      }
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                    {isOperario ? 'Entregar con evidencia' : 'Marcar completada'}
                  </button>
                )}

                {t.status === 'en_validacion' && canApprove && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuTaskId(null);
                      setSelectedTaskId(t.id);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] text-[#5E9E76] hover:bg-white/[0.06]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Revisar y aprobar
                  </button>
                )}
              </div>
            )}
          </div>
        );
      },
    },
  ];

  const filteredObjEntity = effectiveObjFilter ? objectiveMap.get(effectiveObjFilter) ?? null : null;

  return (
    <div className="flex h-full flex-col overflow-hidden" ref={menuContainerRef}>
      {/* Command Bar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0F1217] px-5">
        <div className="flex items-center gap-2 text-[12.5px]">
          <h1 className="font-semibold text-[#F5F5F5]">
            {isOperario ? 'Mis Tareas' : 'Tareas'}
          </h1>
          <span className="font-mono text-[11px] text-[#6B7280]">{filteredTasks.length}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center rounded-[4px] bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => setDirectionViewMode('table')}
              className={`inline-flex h-6 items-center gap-1.5 rounded-[3px] px-2.5 text-[11px] font-medium transition-colors ${
                directionViewMode === 'table'
                  ? 'bg-white/[0.1] text-[#FFFFFF]'
                  : 'text-[#9CA3AF] hover:text-[#F5F5F5]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              Lista
            </button>
            <button
              type="button"
              onClick={() => setDirectionViewMode('kanban')}
              className={`inline-flex h-6 items-center gap-1.5 rounded-[3px] px-2.5 text-[11px] font-medium transition-colors ${
                directionViewMode === 'kanban'
                  ? 'bg-white/[0.1] text-[#FFFFFF]'
                  : 'text-[#9CA3AF] hover:text-[#F5F5F5]'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" strokeWidth={1.5} />
              Kanban
            </button>
          </div>

          {canCreateTasks && (
            <Button variant="primary" size="xs" onClick={() => setNewTaskOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Nueva tarea
            </Button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-4">
        {/* Clean Single-Row Segmented Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-[5px] border border-white/[0.07] bg-[#12151B] p-1">
            {[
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
                id: 'en_curso',
                label: 'En curso',
                count: metrics.inProgress,
                active: statusFilter === 'en_curso',
                onClick: () => {
                  setDirectionQuickFilter('all');
                  setStatusFilter('en_curso');
                },
              },
              {
                id: 'en_validacion',
                label: 'Validación',
                count: metrics.pendingVal,
                active: directionQuickFilter === 'en_validacion',
                onClick: () => {
                  setStatusFilter('all');
                  setDirectionQuickFilter('en_validacion');
                },
              },
              {
                id: 'vencidas',
                label: 'Vencidas',
                count: metrics.overdue,
                active: directionQuickFilter === 'vencidas',
                onClick: () => {
                  setStatusFilter('all');
                  setDirectionQuickFilter('vencidas');
                },
              },
              {
                id: 'completado',
                label: 'Completadas',
                count: metrics.done,
                active: statusFilter === 'completado',
                onClick: () => {
                  setDirectionQuickFilter('all');
                  setStatusFilter('completado');
                },
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={pill.onClick}
                className={`inline-flex h-6 items-center gap-1.5 rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors ${
                  pill.active
                    ? 'bg-white/[0.12] text-[#FFFFFF]'
                    : 'text-[#9CA3AF] hover:text-[#F5F5F5]'
                }`}
              >
                <span>{pill.label}</span>
                <span className="font-mono text-[10px] text-[#6B7280]">{pill.count}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tarea..."
                className="ent-input pl-8"
              />
            </div>

            <select
              value={effectiveObjFilter ?? 'all'}
              onChange={(e) => {
                clearObjectiveFilter();
                setObjFilter(e.target.value);
              }}
              className="ent-input w-auto"
              aria-label="Filtrar por meta"
            >
              <option value="all">Todas las metas</option>
              {objectives.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title.slice(0, 38)}
                </option>
              ))}
            </select>

            {(filteredObjEntity || directionQuickFilter !== 'all' || statusFilter !== 'all' || search) && (
              <Button
                variant="tertiary"
                size="xs"
                onClick={() => {
                  clearObjectiveFilter();
                  setObjFilter('all');
                  setStatusFilter('all');
                  setDirectionQuickFilter('all');
                  setSearch('');
                }}
              >
                <X className="h-3 w-3" />
                Limpiar
              </Button>
            )}
          </div>
        </div>

        {/* Mobile Full-Width Compact Cards (< 768px) */}
        <div className="md:hidden space-y-2.5">
          {filteredTasks.length === 0 ? (
            <div className="rounded-[6px] border border-white/[0.07] bg-[#12151B] px-4 py-10 text-center text-[12px] text-[#6B7280]">
              Sin tareas en esta vista.
            </div>
          ) : (
            filteredTasks.map((task) => {
              const cList = taskComments.filter((c) => c.task_id === task.id);
              const evCount = taskEvidences.filter((e) => e.task_id === task.id).length;
              return (
                <TaskCard
                  key={`mob-${task.id}`}
                  task={task}
                  objective={task.objective_id ? objectiveMap.get(task.objective_id) : undefined}
                  assignee={task.assigned_to ? profileMap.get(task.assigned_to) : undefined}
                  currentUser={currentProfile}
                  profiles={profiles}
                  commentCount={cList.length}
                  evidenceCount={evCount}
                  hasBlocker={cList.some((c) => c.type === 'bloqueo')}
                  isSelected={selectedTaskId === task.id}
                  onSelect={() => setSelectedTaskId(task.id)}
                  onDragStart={handleDragStart}
                />
              );
            })
          )}
        </div>

        {/* Desktop List or Kanban (>= 768px) */}
        <div className="hidden md:block">
          {directionViewMode === 'table' ? (
            <DataTable
              data={filteredTasks}
              columns={columns}
              selectedRowId={selectedTaskId}
              onRowClick={(t) => setSelectedTaskId(t.id)}
              pageSize={12}
              emptyTitle="Sin tareas registradas"
              emptyDescription={
                canCreateTasks
                  ? 'Crea una tarea o desglosa una meta con IA.'
                  : 'No tienes tareas asignadas en esta vista.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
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
                    className={`flex min-w-0 flex-col rounded-[6px] border transition-colors ${
                      isDragTarget
                        ? 'border-white/30 bg-[#161A22]'
                        : 'border-white/[0.07] bg-[#0F1217]'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: col.dotColor }}
                        />
                        <h2 className="text-[12px] font-medium text-[#F5F5F5]">{col.label}</h2>
                        <span className="font-mono text-[11px] text-[#6B7280]">
                          {colTasks.length}
                        </span>
                      </div>
                      {isValidationCol && isOperario && (
                        <Lock className="h-3 w-3 text-[#C4934A]" />
                      )}
                    </div>

                    <div className="space-y-2.5 p-2.5">
                      {colTasks.length === 0 ? (
                        <div className="py-8 text-center text-[11.5px] text-[#6B7280]">
                          Sin tareas
                        </div>
                      ) : (
                        colTasks.map((task) => {
                          const cList = taskComments.filter((c) => c.task_id === task.id);
                          const evCount = taskEvidences.filter((e) => e.task_id === task.id).length;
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
