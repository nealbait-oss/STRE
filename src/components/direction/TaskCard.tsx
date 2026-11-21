import React from 'react';
import { Image, Lock, MessageSquare } from 'lucide-react';
import {
  formatTaskCode,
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
  hasBlocker,
  isSelected,
  onSelect,
  onDragStart,
}) => {
  const overdue = isTaskOverdue(task);
  const dueSoon = isTaskDueSoon(task, 2);
  const atRisk = task.status !== 'completado' && (overdue || dueSoon || hasBlocker);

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
      className={`w-full cursor-pointer rounded-[6px] border p-3.5 transition-colors duration-100 ${
        isSelected
          ? 'border-white/30 bg-[#171B22]'
          : 'border-white/[0.07] bg-[#12151B] hover:border-white/15 hover:bg-[#151921]'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span
          className="truncate text-[10.5px] text-[#6B7280]"
          title={objective?.title ?? 'Tarea operativa'}
        >
          <span className="mr-1.5 font-mono text-[#9CA3AF]">{formatTaskCode(task.id)}</span>
          {objective ? objective.title : 'Operativa'}
        </span>
        <PriorityIndicator priority={task.priority} />
      </div>

      <h3 className="text-[13px] font-medium leading-snug text-[#F5F5F5]">{task.title}</h3>

      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
        <div className="flex min-w-0 items-center gap-2">
          <TaskStatusIndicator status={task.status} />
          <span className="truncate text-[#6B7280]">· {assignee?.full_name ?? 'Sin asignar'}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2 font-mono text-[10.5px]">
          {evidenceCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[#5E9E76]" title="Evidencia adjunta">
              <Image className="h-3 w-3" strokeWidth={1.6} />
              {evidenceCount}
            </span>
          )}
          {task.status === 'en_validacion' && (
            <Lock className="h-3 w-3 text-[#C4934A]" strokeWidth={1.5} />
          )}
          {commentCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[#6B7280]">
              <MessageSquare className="h-3 w-3" strokeWidth={1.5} />
              {commentCount}
            </span>
          )}
          <span className={atRisk ? 'text-[#C75B5B]' : 'text-[#6B7280]'}>{task.due_date}</span>
        </div>
      </div>
    </article>
  );
};
