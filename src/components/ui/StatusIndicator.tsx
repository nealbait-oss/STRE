import React from 'react';
import { useStreStore } from '../../store/useStreStore';
import { getRoleDisplayName } from '../../services/rolesService';
import {
  CommentType,
  ObjectiveStatus,
  TaskPriority,
  TaskStatus,
  UserRole,
} from '../../types/stre';

export function getObjectiveToneColor(status: ObjectiveStatus): string {
  if (status === 'completed') return '#10B981';
  if (status === 'at_risk') return '#F59E0B';
  return '#2563EB';
}

export const ObjectiveStatusIndicator: React.FC<{ status: ObjectiveStatus }> = ({ status }) => {
  const labels: Record<ObjectiveStatus, { label: string; color: string; pill: string }> = {
    active: {
      label: 'Activa',
      color: '#2563EB',
      pill: 'bg-blue-50 text-[#2563EB]',
    },
    at_risk: {
      label: 'En riesgo',
      color: '#F59E0B',
      pill: 'bg-amber-50 text-[#B45309]',
    },
    completed: {
      label: 'Completada',
      color: '#10B981',
      pill: 'bg-emerald-50 text-[#15803D]',
    },
  };
  const item = labels[status] ?? labels.active;

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${item.pill}`}
    >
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
  const map: Record<TaskStatus, { label: string; color: string; pill: string }> = {
    pendiente: {
      label: 'Pendiente',
      color: '#64748B',
      pill: 'bg-slate-100 text-[#475569]',
    },
    en_curso: {
      label: 'En curso',
      color: '#2563EB',
      pill: 'bg-blue-50 text-[#2563EB]',
    },
    en_validacion: {
      label: 'En validación',
      color: '#F59E0B',
      pill: 'bg-amber-50 text-[#B45309]',
    },
    completado: {
      label: 'Completado',
      color: '#10B981',
      pill: 'bg-emerald-50 text-[#15803D]',
    },
  };
  const item = map[status] ?? map.pendiente;

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${item.pill}`}
    >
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
  const map: Record<TaskPriority, { label: string; pill: string }> = {
    alta: { label: 'Alta', pill: 'bg-blue-50 text-[#2563EB]' },
    media: { label: 'Media', pill: 'bg-slate-100 text-[#475569]' },
    baja: { label: 'Baja', pill: 'bg-slate-100 text-[#64748B]' },
  };
  const item = map[priority] ?? map.media;

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${item.pill}`}
    >
      {item.label}
    </span>
  );
};

export const RoleBadge: React.FC<{
  role: UserRole;
  roleId?: string | null;
  roleName?: string;
}> = ({ role, roleId, roleName }) => {
  const companyRoles = useStreStore((s) => s.companyRoles);
  const matched = roleId ? companyRoles.find((r) => r.id === roleId) : undefined;
  const resolvedName =
    roleName || getRoleDisplayName({ role, role_id: roleId ?? null }, companyRoles);

  const isCustom = matched ? matched.base_type === 'custom' && !matched.is_default : false;
  const clsMap: Record<UserRole, string> = {
    gerente: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
    jefe: 'bg-indigo-50 text-[#4338CA] border-indigo-200',
    operario: 'bg-emerald-50 text-[#15803D] border-emerald-200',
  };
  const cls = isCustom
    ? 'bg-violet-50 text-[#6D28D9] border-violet-200'
    : clsMap[role] ?? clsMap.operario;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cls}`}
    >
      {resolvedName}
    </span>
  );
};

export const CommentTypeTag: React.FC<{ type: CommentType }> = ({ type }) => {
  const map: Record<CommentType, { label: string; color: string }> = {
    comentario: { label: 'Comentario', color: '#64748B' },
    sugerencia: { label: 'Sugerencia', color: '#22C55E' },
    bloqueo: { label: 'Bloqueo', color: '#EF4444' },
  };
  const item = map[type] ?? map.comentario;
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase text-[#334155]">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: item.color }}
      />
      {item.label}
    </span>
  );
};
