import React from 'react';
import {
  CommentType,
  ObjectiveStatus,
  TaskPriority,
  TaskStatus,
  UserRole,
} from '../../types/stre';

export function getObjectiveToneColor(status: ObjectiveStatus): string {
  if (status === 'completed') return '#5E9E76';
  if (status === 'at_risk') return '#C4934A';
  return '#F5F5F5';
}

export const ObjectiveStatusIndicator: React.FC<{ status: ObjectiveStatus }> = ({ status }) => {
  const labels: Record<ObjectiveStatus, { label: string; color: string }> = {
    active: { label: 'Activa', color: '#5E9E76' },
    at_risk: { label: 'En riesgo', color: '#C4934A' },
    completed: { label: 'Completada', color: '#5E9E76' },
  };
  const item = labels[status] ?? labels.active;

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-[#D4D4D4]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: item.color }}
        aria-hidden="true"
      />
      <span>{item.label}</span>
    </span>
  );
};

export const TaskStatusIndicator: React.FC<{ status: TaskStatus }> = ({ status }) => {
  const map: Record<TaskStatus, { label: string; color: string }> = {
    pendiente: { label: 'Pendiente', color: '#707070' },
    en_curso: { label: 'En curso', color: '#F5F5F5' },
    en_validacion: { label: 'En validación', color: '#C4934A' },
    completado: { label: 'Completado', color: '#5E9E76' },
  };
  const item = map[status] ?? map.pendiente;

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-[#D4D4D4]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: item.color }}
        aria-hidden="true"
      />
      <span>{item.label}</span>
    </span>
  );
};

export const PriorityIndicator: React.FC<{ priority: TaskPriority }> = ({ priority }) => {
  const map: Record<TaskPriority, { code: string; label: string; color: string }> = {
    alta: { code: 'P1', label: 'Alta', color: '#C75B5B' },
    media: { code: 'P2', label: 'Media', color: '#C4934A' },
    baja: { code: 'P3', label: 'Baja', color: '#707070' },
  };
  const item = map[priority] ?? map.media;

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-[#A0A0A0]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: item.color }}
        aria-hidden="true"
      />
      <span className="font-mono text-[11px] text-[#D4D4D4]">{item.code}</span>
      <span className="hidden sm:inline">{item.label}</span>
    </span>
  );
};

export const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) => {
  const map: Record<UserRole, string> = {
    gerente: 'Gerente',
    jefe: 'Jefe de Área',
    operario: 'Operario',
  };
  return (
    <span className="inline-flex items-center rounded-[3px] border border-[#303030] bg-[#141414] px-1.5 py-0.5 font-mono text-[10.5px] uppercase text-[#D4D4D4] whitespace-nowrap">
      {map[role]}
    </span>
  );
};

export const CommentTypeTag: React.FC<{ type: CommentType }> = ({ type }) => {
  const map: Record<CommentType, { label: string; color: string }> = {
    comentario: { label: 'Comentario', color: '#707070' },
    sugerencia: { label: 'Sugerencia', color: '#5E9E76' },
    bloqueo: { label: 'Bloqueo', color: '#C75B5B' },
  };
  const item = map[type] ?? map.comentario;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#D4D4D4]">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: item.color }}
      />
      {item.label}
    </span>
  );
};
