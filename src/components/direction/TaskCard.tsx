import React from 'react';
import { CheckSquare, ChevronRight, Image, Lock, MessageSquare, Repeat } from 'lucide-react';
import {
  formatTaskCode,
  getRecurrenceLabel,
  isTaskDueSoon,
  isTaskOverdue,
} from '../../services/tasksService';
import { Objective, Task, TaskStatus, UserProfile } from '../../types/stre';
import { PriorityIndicator, TaskStatusIndicator } from '../ui/StatusIndicator';

interface TaskCardProps {
  task: Task;
  objective?: Objective;
  assignee?: UserProfile;
  currentUser: UserProfile;
  profiles: UserProfile[];
  commentCount: number;
  evidenceCount: number;
  checklistTotal?: number;
  checklistDone?: number;
  hasBlocker: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onQuickAdvance?: (e: React.MouseEvent, nextStatus: TaskStatus) => void;
  onDragStart: (e: React.DragEvent, taskId: string) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  objective,
  assignee,
  commentCount,
  evidenceCount,
  checklistTotal = 0,
  checklistDone = 0,
  hasBlocker,
  isSelected,
  onSelect,
  onDragStart,
}) => {
  const overdue = isTaskOverdue(task);
  const dueSoon = isTaskDueSoon(task, 2);
  const atRisk = task.status !== 'completado' && (overdue || dueSoon || hasBlocker);
  const recurrenceLabel = getRecurrenceLabel(task.recurrence_rule);

  return (
    <article
      draggable
      onDragStart={(e) => onDragStart(e, task.id)}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`w-full cursor-pointer rounded-xl border p-4 transition-colors duration-150 ${
        isSelected
          ? 'border-[#2563EB] bg-blue-50/40 ring-2 ring-[#2563EB]/15'
          : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span
          className="truncate text-[11px] font-medium text-[#64748B]"
          title={objective?.title ?? 'Tarea operativa'}
        >
          <span className="mr-1.5 font-mono font-semibold text-[#2563EB]">
            {formatTaskCode(task.id)}
          </span>
          {objective ? objective.title : 'Operativa'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {recurrenceLabel && (
            <span
              className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#2563EB]"
              title={`Recurrencia: ${recurrenceLabel}`}
            >
              <Repeat className="h-2.5 w-2.5" strokeWidth={2} />
            </span>
          )}
          <PriorityIndicator priority={task.priority} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-bold leading-snug text-[#0F172A]">{task.title}</h3>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
        <div className="flex min-w-0 items-center gap-2">
          <TaskStatusIndicator status={task.status} />
          <span className="truncate">· {assignee?.full_name ?? 'Sin asignar'}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
          {checklistTotal > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${
                checklistDone === checklistTotal ? 'text-[#16A34A]' : 'text-[#475569]'
              }`}
              title="Checklist operativo"
            >
              <CheckSquare className="h-3 w-3" strokeWidth={1.8} />
              {checklistDone}/{checklistTotal}
            </span>
          )}
          {evidenceCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 font-semibold text-[#16A34A]"
              title="Evidencia adjunta"
            >
              <Image className="h-3 w-3" strokeWidth={1.8} />
              {evidenceCount}
            </span>
          )}
          {task.status === 'en_validacion' && (
            <Lock className="h-3 w-3 text-[#D97706]" strokeWidth={1.8} />
          )}
          {commentCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[#64748B]">
              <MessageSquare className="h-3 w-3" strokeWidth={1.7} />
              {commentCount}
            </span>
          )}
          <span className={atRisk ? 'font-bold text-[#DC2626]' : 'text-[#64748B]'}>
            {task.due_date}
          </span>
          {overdue && (
            <span className="rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
              Vencida
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
