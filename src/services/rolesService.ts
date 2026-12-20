import { getSupabaseClient } from './supabaseClient';
import {
  Company,
  CompanyRole,
  RoleBaseType,
  RolePermissions,
  UserProfile,
  UserRole,
} from '../types/stre';

export const OWNER_RANK_ORDER = 1_000_000;

export const PERMISSION_KEYS: (keyof RolePermissions)[] = [
  'manage_company',
  'manage_roles',
  'delegate_gerencia',
  'manage_team',
  'assign_roles',
  'manage_objectives',
  'assign_tasks',
  'approve_tasks',
  'manage_channels',
  'view_all_kpis',
  'view_activity',
];

export interface PermissionDefinition {
  key: keyof RolePermissions;
  label: string;
  description: string;
  ownerOnly?: boolean;
}

export interface PermissionGroupDefinition {
  id: string;
  title: string;
  items: PermissionDefinition[];
}

export const PERMISSION_GROUPS: PermissionGroupDefinition[] = [
  {
    id: 'administration',
    title: 'Administración',
    items: [
      {
        key: 'manage_company',
        label: 'Configurar Empresa y Visión',
        description: 'Editar ficha institucional, visión estratégica y áreas.',
      },
      {
        key: 'manage_roles',
        label: 'Gestionar Roles Inferiores',
        description: 'Crear, reordenar y editar roles por debajo de su rango.',
      },
      {
        key: 'delegate_gerencia',
        label: 'Otorgar Rol Gerente',
        description: 'Otorgar o revocar el rol de Gerente a otros miembros.',
        ownerOnly: true,
      },
    ],
  },
  {
    id: 'organization',
    title: 'Organización',
    items: [
      {
        key: 'manage_team',
        label: 'Gestionar Subordinados y Horarios',
        description: 'Editar fichas, cargos, turnos y notas de subordinados.',
      },
      {
        key: 'assign_roles',
        label: 'Asignar Roles Permitidos',
        description: 'Cambiar el rol de sistema dentro de su alcance.',
      },
    ],
  },
  {
    id: 'operations',
    title: 'Operación y Control',
    items: [
      {
        key: 'manage_objectives',
        label: 'Metas e Inteligencia Artificial',
        description: 'Crear metas y ejecutar análisis o desgloses con IA.',
      },
      {
        key: 'assign_tasks',
        label: 'Crear y Asignar Tareas',
        description: 'Crear tareas, checklists y asignar responsables.',
      },
      {
        key: 'approve_tasks',
        label: 'Aprobar y Observar Entregas',
        description: 'Validar evidencias enviadas o devolver con observaciones.',
      },
      {
        key: 'manage_channels',
        label: 'Administrar Canales de Chat',
        description: 'Crear canales y gestionar participantes inferiores.',
      },
      {
        key: 'view_all_kpis',
        label: 'Visibilidad Global de KPIs',
        description: 'Ver métricas, asistencia, canales y tareas globales.',
      },
      {
        key: 'view_activity',
        label: 'Ver Actividad y Auditoría',
        description: 'Acceder al módulo Actividad y al historial de movimientos.',
      },
    ],
  },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  gerente: {
    manage_company: true,
    manage_roles: true,
    delegate_gerencia: false,
    manage_team: true,
    assign_roles: true,
    manage_objectives: true,
    assign_tasks: true,
    approve_tasks: true,
    manage_channels: true,
    view_all_kpis: true,
    view_activity: true,
  },
  jefe: {
    manage_company: false,
    manage_roles: false,
    delegate_gerencia: false,
    manage_team: true,
    assign_roles: false,
    manage_objectives: true,
    assign_tasks: true,
    approve_tasks: true,
    manage_channels: true,
    view_all_kpis: false,
    view_activity: true,
  },
  operario: {
    manage_company: false,
    manage_roles: false,
    delegate_gerencia: false,
    manage_team: false,
    assign_roles: false,
    manage_objectives: false,
    assign_tasks: false,
    approve_tasks: false,
    manage_channels: false,
    view_all_kpis: false,
    view_activity: false,
  },
};

export function createFullOwnerPermissions(): RolePermissions {
  return {
    manage_company: true,
    manage_roles: true,
    delegate_gerencia: true,
    manage_team: true,
    assign_roles: true,
    manage_objectives: true,
    assign_tasks: true,
    approve_tasks: true,
    manage_channels: true,
    view_all_kpis: true,
    view_activity: true,
  };
}

export function isCompanyOwner(
  profile: Pick<UserProfile, 'id'> | null | undefined,
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  return Boolean(profile?.id && company?.owner_id && profile.id === company.owner_id);
}

export function normalizePermissions(
  raw: unknown,
  fallbackBase: RoleBaseType = 'custom'
): RolePermissions {
  const baseKey: UserRole =
    fallbackBase === 'gerente' || fallbackBase === 'jefe' || fallbackBase === 'operario'
      ? fallbackBase
      : 'operario';
  const fallback = DEFAULT_ROLE_PERMISSIONS[baseKey];

  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }

  const record = raw as Record<string, unknown>;
  const result: RolePermissions = { ...fallback };
  for (const key of PERMISSION_KEYS) {
    if (typeof record[key] === 'boolean') {
      result[key] = record[key] as boolean;
    }
  }
  return result;
}

export function normalizeCompanyRole(raw: Record<string, unknown>): CompanyRole {
  const rawBase = raw.base_type;
  const base_type: RoleBaseType =
    rawBase === 'gerente' || rawBase === 'jefe' || rawBase === 'operario' || rawBase === 'custom'
      ? rawBase
      : 'custom';

  const rawRank = Number(raw.rank_order ?? raw.hierarchy_level ?? 10);
  const rank_order = Number.isFinite(rawRank) ? Math.max(0, Math.round(rawRank)) : 10;

  const rawHierarchy = Number(raw.hierarchy_level ?? rank_order);
  const hierarchy_level = Number.isFinite(rawHierarchy)
    ? Math.min(100, Math.max(0, Math.round(rawHierarchy)))
    : Math.min(100, Math.max(0, rank_order));

  const has_explicit_manageable_scope = Array.isArray(raw.manageable_role_ids);
  const manageable_role_ids = has_explicit_manageable_scope
    ? (raw.manageable_role_ids as unknown[]).map((id) => String(id).trim()).filter(Boolean)
    : [];

  return {
    id: String(raw.id ?? ''),
    company_id: String(raw.company_id ?? ''),
    name: String(raw.name ?? 'Rol'),
    base_type,
    is_default: Boolean(raw.is_default),
    hierarchy_level,
    rank_order,
    manageable_role_ids,
    has_explicit_manageable_scope,
    permissions: normalizePermissions(raw.permissions, base_type),
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

export function sortCompanyRolesByRank(roles: CompanyRole[]): CompanyRole[] {
  return [...roles].sort((a, b) => {
    const rankDiff = (b.rank_order ?? b.hierarchy_level) - (a.rank_order ?? a.hierarchy_level);
    if (rankDiff !== 0) return rankDiff;
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    return a.name.localeCompare(b.name, 'es');
  });
}

export function deriveBaseUserRole(
  role: Pick<CompanyRole, 'base_type' | 'hierarchy_level'> & { rank_order?: number }
): UserRole {
  if (role.base_type === 'gerente' || role.base_type === 'jefe' || role.base_type === 'operario') {
    return role.base_type;
  }
  const effectiveLevel = role.rank_order ?? role.hierarchy_level;
  if (effectiveLevel >= 80) return 'gerente';
  if (effectiveLevel >= 40) return 'jefe';
  return 'operario';
}

export function resolveUserRole(
  profile: UserProfile | null,
  roles: CompanyRole[]
): CompanyRole | null {
  if (!profile || roles.length === 0) return null;
  if (profile.role_id) {
    const byId = roles.find((r) => r.id === profile.role_id);
    if (byId) return byId;
  }
  return (
    roles.find((r) => r.base_type === profile.role && r.is_default) ??
    roles.find((r) => r.base_type === profile.role) ??
    null
  );
}

export function resolveUserPermissions(
  profile: UserProfile | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): RolePermissions {
  if (!profile) {
    return { ...DEFAULT_ROLE_PERMISSIONS.operario };
  }

  // Autoridad absoluta del creador (owner_id)
  if (isCompanyOwner(profile, company)) {
    return createFullOwnerPermissions();
  }

  const matched = resolveUserRole(profile, roles);
  if (matched) {
    return { ...matched.permissions };
  }

  return { ...(DEFAULT_ROLE_PERMISSIONS[profile.role] ?? DEFAULT_ROLE_PERMISSIONS.operario) };
}

export function getRoleRankOrder(
  profile: UserProfile | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): number {
  if (!profile) return 0;
  if (isCompanyOwner(profile, company)) return OWNER_RANK_ORDER;
  const matched = resolveUserRole(profile, roles);
  if (matched) return matched.rank_order ?? matched.hierarchy_level;
  if (profile.role === 'gerente') return 100;
  if (profile.role === 'jefe') return 50;
  return 10;
}

export function getRoleHierarchyLevel(
  profile: UserProfile | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): number {
  return getRoleRankOrder(profile, roles, company);
}

export function getLowerRankedRoles(role: CompanyRole, roles: CompanyRole[]): CompanyRole[] {
  const roleRank = role.rank_order ?? role.hierarchy_level;
  return sortCompanyRolesByRank(roles).filter(
    (r) => r.id !== role.id && (r.rank_order ?? r.hierarchy_level) < roleRank
  );
}

export function canRoleControlRoleId(
  actorRole: CompanyRole | null,
  targetRole: CompanyRole,
  actorIsOwner: boolean,
  actorPerms: RolePermissions,
  forAssign = false
): boolean {
  if (actorIsOwner) return true;
  if (!actorRole) return false;

  if (forAssign && targetRole.base_type === 'gerente' && actorPerms.delegate_gerencia) {
    return true;
  }

  const actorRank = actorRole.rank_order ?? actorRole.hierarchy_level;
  const targetRank = targetRole.rank_order ?? targetRole.hierarchy_level;

  // Regla estricta de techo jerárquico: no controlar roles iguales o superiores
  if (targetRank >= actorRank) return false;

  if (actorRole.manageable_role_ids.length > 0) {
    return actorRole.manageable_role_ids.includes(targetRole.id);
  }

  // Si aún no existe la columna en BD o el rol Gerente usa alcance automático
  if (actorRole.base_type === 'gerente' || actorRole.has_explicit_manageable_scope === false) {
    return true;
  }

  return false;
}

export function canManageRole(
  actor: UserProfile | null,
  targetRole: CompanyRole | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (!actor || !targetRole) return false;
  if (isCompanyOwner(actor, company)) return true;

  const perms = resolveUserPermissions(actor, roles, company);
  if (!perms.manage_roles) return false;

  const actorRank = getRoleRankOrder(actor, roles, company);
  const targetRank = targetRole.rank_order ?? targetRole.hierarchy_level;
  return targetRank < actorRank;
}

export function canToggleRolePermission(
  actor: UserProfile | null,
  targetRole: CompanyRole | null,
  permKey: keyof RolePermissions,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): { allowed: boolean; reason?: string } {
  if (!actor || !targetRole) {
    return { allowed: false, reason: 'Sin sesión activa.' };
  }

  const owner = isCompanyOwner(actor, company);
  if (!canManageRole(actor, targetRole, roles, company)) {
    return {
      allowed: false,
      reason: 'Este rol tiene una jerarquía igual o superior a la tuya.',
    };
  }

  if (owner) {
    return { allowed: true };
  }

  if (permKey === 'delegate_gerencia') {
    return {
      allowed: false,
      reason: 'Solo el creador de la empresa puede habilitar o revocar la delegación de Gerencia.',
    };
  }

  const actorPerms = resolveUserPermissions(actor, roles, company);
  if (!actorPerms[permKey]) {
    return {
      allowed: false,
      reason: 'No puedes otorgar o modificar un permiso que tu propio rol no posee.',
    };
  }

  return { allowed: true };
}

export function canReorderRole(
  actor: UserProfile | null,
  sortedRoles: CompanyRole[],
  index: number,
  direction: 'up' | 'down',
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (!actor || index < 0 || index >= sortedRoles.length) return false;
  const targetIdx = direction === 'up' ? index - 1 : index + 1;
  if (targetIdx < 0 || targetIdx >= sortedRoles.length) return false;

  if (isCompanyOwner(actor, company)) return true;

  const perms = resolveUserPermissions(actor, sortedRoles, company);
  if (!perms.manage_roles) return false;

  const actorRank = getRoleRankOrder(actor, sortedRoles, company);
  const currentRank = sortedRoles[index].rank_order ?? sortedRoles[index].hierarchy_level;
  const neighborRank = sortedRoles[targetIdx].rank_order ?? sortedRoles[targetIdx].hierarchy_level;

  return currentRank < actorRank && neighborRank < actorRank;
}

export function getAssignableRolesForActor(
  actor: UserProfile | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): CompanyRole[] {
  if (!actor || roles.length === 0) return [];
  const sorted = sortCompanyRolesByRank(roles);
  const owner = isCompanyOwner(actor, company);
  if (owner) return sorted;

  const actorPerms = resolveUserPermissions(actor, sorted, company);
  if (!actorPerms.assign_roles && !actorPerms.manage_roles) {
    return [];
  }

  const actorRole = resolveUserRole(actor, sorted);
  const actorRank = getRoleRankOrder(actor, sorted, company);

  return sorted.filter((targetRole) => {
    if (actorRole) {
      return canRoleControlRoleId(actorRole, targetRole, false, actorPerms, true);
    }
    const targetRank = targetRole.rank_order ?? targetRole.hierarchy_level;
    if (targetRole.base_type === 'gerente') return actorPerms.delegate_gerencia;
    return targetRank < actorRank;
  });
}

export type TargetManagementMode = 'team' | 'assign_role' | 'status' | 'channel_remove';

export function canManageTargetMember(
  actor: UserProfile | null,
  target: UserProfile | null,
  roles: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null,
  mode: TargetManagementMode = 'team'
): boolean {
  if (!actor || !target) return false;

  const actorIsOwner = isCompanyOwner(actor, company);
  const targetIsOwner = isCompanyOwner(target, company);

  if (actorIsOwner) {
    if (mode === 'status' || mode === 'channel_remove') {
      return target.id !== actor.id;
    }
    return true;
  }

  // Nadie (ni un Gerente designado) puede editar, degradar, suspender o expulsar al creador
  if (targetIsOwner) return false;
  if (target.id === actor.id) return false;

  const actorPerms = resolveUserPermissions(actor, roles, company);
  const hasPermission =
    mode === 'assign_role'
      ? actorPerms.assign_roles || actorPerms.manage_roles
      : mode === 'channel_remove'
        ? actorPerms.manage_channels
        : actorPerms.manage_team || actorPerms.manage_roles;

  if (!hasPermission) return false;

  // Regla estricta de techo jerárquico sobre miembros
  const actorRank = getRoleRankOrder(actor, roles, company);
  const targetRank = getRoleRankOrder(target, roles, company);
  if (actorRank <= targetRank) return false;

  if (mode === 'channel_remove') {
    return true;
  }

  const actorRole = resolveUserRole(actor, roles);
  const targetRole = resolveUserRole(target, roles);

  if (actorRole && targetRole) {
    const scopeAllowed = canRoleControlRoleId(
      actorRole,
      targetRole,
      false,
      actorPerms,
      mode === 'assign_role'
    );
    if (!scopeAllowed) return false;
  }

  // Para jefaturas de área sin visibilidad global, limitar gestión operativa a su área o subordinados directos
  if (
    mode === 'team' &&
    !actorPerms.view_all_kpis &&
    !actorPerms.manage_roles &&
    actor.department_id &&
    target.department_id &&
    target.department_id !== actor.department_id &&
    target.reports_to !== actor.id
  ) {
    return false;
  }

  return true;
}

export function computeRankOrderForInsertion(
  sortedRoles: CompanyRole[],
  insertIndex: number,
  actorRank: number,
  isOwner: boolean
): { rankOrder: number; requiresRenormalize: boolean } {
  const clampedIdx = Math.max(0, Math.min(sortedRoles.length, insertIndex));
  const above = clampedIdx > 0 ? sortedRoles[clampedIdx - 1] : null;
  const below = clampedIdx < sortedRoles.length ? sortedRoles[clampedIdx] : null;

  const maxAllowed = isOwner ? 100 : Math.min(99, Math.max(1, actorRank - 1));
  const rawUpper = above ? (above.rank_order ?? above.hierarchy_level) : maxAllowed + 1;
  const upper = Math.min(maxAllowed + 1, rawUpper);
  const lower = below ? (below.rank_order ?? below.hierarchy_level) : 0;

  if (upper - lower >= 2) {
    const candidate = Math.min(maxAllowed, Math.floor((upper + lower) / 2));
    if (candidate > lower && candidate < upper) {
      return { rankOrder: candidate, requiresRenormalize: false };
    }
  }

  const fallback = Math.max(1, Math.min(maxAllowed, below ? lower : maxAllowed));
  return { rankOrder: fallback, requiresRenormalize: true };
}

export function getRoleDisplayName(
  profile: Pick<UserProfile, 'role' | 'role_id'>,
  roles: CompanyRole[]
): string {
  if (profile.role_id) {
    const found = roles.find((r) => r.id === profile.role_id);
    if (found) return found.name;
  }
  const byBase =
    roles.find((r) => r.base_type === profile.role && r.is_default) ??
    roles.find((r) => r.base_type === profile.role);
  if (byBase) return byBase.name;

  if (profile.role === 'gerente') return 'Gerente';
  if (profile.role === 'jefe') return 'Jefe';
  return 'Operario';
}

const GENERIC_ROLE_TITLE_SET = new Set([
  'gerente',
  'gerente general',
  'jefe',
  'jefe de área',
  'jefe de area',
  'operario',
  'colaborador',
  'miembro',
  'usuario',
]);

/**
 * Indica si un cargo textual está vacío o corresponde a un nombre genérico de rol
 * (para sincronizar automáticamente el texto al cambiar el rol asignado).
 */
export function isGenericRoleJobTitle(
  jobTitle: string | null | undefined,
  roles: CompanyRole[] = []
): boolean {
  const clean = (jobTitle ?? '').trim().toLowerCase();
  if (!clean) return true;
  if (GENERIC_ROLE_TITLE_SET.has(clean)) return true;
  return roles.some((r) => r.name.trim().toLowerCase() === clean);
}

/**
 * Resuelve el título/cargo visible de un colaborador:
 * usa `job_title` cuando tiene un cargo específico válido; si está vacío, es genérico
 * ('Colaborador', 'Gerente General' en un no-gerente) o contradice su rol actual,
 * muestra dinámicamente el nombre del rol asignado (`company_roles.name` o `profile.role`).
 */
export function getMemberDisplayTitle(
  profile: Pick<UserProfile, 'job_title' | 'role' | 'role_id'>,
  roles: CompanyRole[] = []
): string {
  const roleLabel = getRoleDisplayName(profile, roles);
  const matched =
    (profile.role_id ? roles.find((r) => r.id === profile.role_id) : undefined) ??
    roles.find((r) => r.base_type === profile.role && r.is_default) ??
    roles.find((r) => r.base_type === profile.role);
  const effectiveBase: UserRole = matched
    ? deriveBaseUserRole(matched)
    : profile.role;

  const rawTitle = (profile.job_title ?? '').trim();
  const normalized = rawTitle.toLowerCase();

  if (!rawTitle) return roleLabel;
  if (normalized === 'colaborador' || normalized === 'miembro' || normalized === 'usuario') {
    return roleLabel;
  }
  if (
    (normalized === 'gerente general' || normalized === 'gerente') &&
    effectiveBase !== 'gerente'
  ) {
    return roleLabel;
  }
  if (
    (normalized === 'jefe' || normalized === 'jefe de área' || normalized === 'jefe de area') &&
    effectiveBase !== 'jefe'
  ) {
    return roleLabel;
  }
  if (normalized === 'operario' && effectiveBase !== 'operario') {
    return roleLabel;
  }
  if (
    normalized !== roleLabel.trim().toLowerCase() &&
    roles.some((r) => r.name.trim().toLowerCase() === normalized)
  ) {
    return roleLabel;
  }

  return rawTitle;
}

function isMissingTableOrFunctionError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    low.includes('does not exist') ||
    low.includes('schema cache') ||
    low.includes('could not find the table') ||
    low.includes('could not find the function') ||
    low.includes('pgrst205') ||
    low.includes('pgrst202') ||
    low.includes('42p01') ||
    low.includes('42883')
  );
}

function isMissingColumnError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    (low.includes('column') && low.includes('does not exist')) ||
    low.includes('schema cache') ||
    low.includes('pgrst204')
  );
}

export const rolesService = {
  async listCompanyRoles(companyId: string): Promise<CompanyRole[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('company_roles')
      .select('*')
      .eq('company_id', companyId)
      .order('hierarchy_level', { ascending: false })
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      if (isMissingTableOrFunctionError(error.message)) {
        return [];
      }
      throw new Error(error.message);
    }

    const normalized = ((data ?? []) as Record<string, unknown>[]).map(normalizeCompanyRole);
    return sortCompanyRolesByRank(normalized);
  },

  async createCompanyRole(
    companyId: string,
    actorId: string,
    payload: {
      name: string;
      hierarchy_level: number;
      rank_order?: number;
      manageable_role_ids?: string[];
      permissions?: Partial<RolePermissions>;
    }
  ): Promise<CompanyRole> {
    const cleanName = payload.name.trim();
    if (!cleanName) {
      throw new Error('El nombre del rol es obligatorio.');
    }

    const effectiveRank = Math.max(
      0,
      Math.round(payload.rank_order ?? payload.hierarchy_level)
    );
    const effectiveLevel = Math.min(100, Math.max(0, Math.round(payload.hierarchy_level)));

    const baseDefault: UserRole =
      effectiveRank >= 80
        ? 'gerente'
        : effectiveRank >= 40
          ? 'jefe'
          : 'operario';

    const perms: RolePermissions = {
      ...DEFAULT_ROLE_PERMISSIONS[baseDefault],
      ...(payload.permissions ?? {}),
    };

    const insertRow: Record<string, unknown> = {
      company_id: companyId,
      name: cleanName,
      base_type: 'custom',
      is_default: false,
      hierarchy_level: effectiveLevel,
      rank_order: effectiveRank,
      manageable_role_ids: payload.manageable_role_ids ?? [],
      permissions: perms,
    };

    const supabase = getSupabaseClient();
    let res = await supabase
      .from('company_roles')
      .insert(insertRow)
      .select('*')
      .single();

    if (res.error && isMissingColumnError(res.error.message)) {
      res = await supabase
        .from('company_roles')
        .insert({
          company_id: companyId,
          name: cleanName,
          base_type: 'custom',
          is_default: false,
          hierarchy_level: effectiveLevel,
          permissions: perms,
        })
        .select('*')
        .single();
    }

    if (res.error) throw new Error(res.error.message);
    const created = normalizeCompanyRole(res.data as Record<string, unknown>);

    await supabase
      .from('audit_logs')
      .insert({
        company_id: companyId,
        user_id: actorId,
        action: `Rol personalizado creado: ${created.name} (Rango ${created.rank_order})`,
        entity_type: 'company_role',
        entity_id: created.id,
      })
      .then(() => undefined, () => undefined);

    return created;
  },

  async updateCompanyRole(
    companyId: string,
    actorId: string,
    role: CompanyRole,
    patch: {
      name?: string;
      hierarchy_level?: number;
      rank_order?: number;
      manageable_role_ids?: string[];
      permissions?: RolePermissions;
    }
  ): Promise<CompanyRole> {
    const nextPermissions: RolePermissions = patch.permissions
      ? { ...patch.permissions }
      : { ...role.permissions };

    const updatePayload: Record<string, unknown> = {
      permissions: nextPermissions,
    };
    if (patch.name !== undefined && patch.name.trim()) {
      updatePayload.name = patch.name.trim();
    }
    if (patch.rank_order !== undefined) {
      const cleanRank = Math.max(0, Math.round(patch.rank_order));
      updatePayload.rank_order = cleanRank;
      updatePayload.hierarchy_level = Math.min(100, Math.max(0, cleanRank));
    } else if (patch.hierarchy_level !== undefined) {
      const cleanLevel = Math.min(100, Math.max(0, Math.round(patch.hierarchy_level)));
      updatePayload.hierarchy_level = cleanLevel;
      updatePayload.rank_order = cleanLevel;
    }
    if (patch.manageable_role_ids !== undefined) {
      const lowerIds = new Set(
        patch.manageable_role_ids.filter((id) => id && id !== role.id)
      );
      updatePayload.manageable_role_ids = Array.from(lowerIds);
    }

    const supabase = getSupabaseClient();
    let res = await supabase
      .from('company_roles')
      .update(updatePayload)
      .eq('id', role.id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (res.error && isMissingColumnError(res.error.message)) {
      const legacyPayload: Record<string, unknown> = {
        permissions: nextPermissions,
      };
      if (updatePayload.name) legacyPayload.name = updatePayload.name;
      if (updatePayload.hierarchy_level !== undefined) {
        legacyPayload.hierarchy_level = updatePayload.hierarchy_level;
      }
      res = await supabase
        .from('company_roles')
        .update(legacyPayload)
        .eq('id', role.id)
        .eq('company_id', companyId)
        .select('*')
        .single();
    }

    if (res.error) throw new Error(res.error.message);
    const updated = normalizeCompanyRole(res.data as Record<string, unknown>);

    await supabase
      .from('audit_logs')
      .insert({
        company_id: companyId,
        user_id: actorId,
        action: `Permisos o alcance actualizados para rol: ${updated.name}`,
        entity_type: 'company_role',
        entity_id: updated.id,
      })
      .then(() => undefined, () => undefined);

    return updated;
  },

  async reorderCompanyRoles(
    companyId: string,
    actorId: string,
    orderedRoleIds: string[],
    currentRoles: CompanyRole[],
    actorRank: number,
    isOwner: boolean
  ): Promise<CompanyRole[]> {
    const supabase = getSupabaseClient();
    const rpcRes = await supabase.rpc('reorder_company_roles', {
      p_company_id: companyId,
      p_ordered_role_ids: orderedRoleIds,
    });

    if (!rpcRes.error) {
      if (Array.isArray(rpcRes.data)) {
        return sortCompanyRolesByRank(
          (rpcRes.data as Record<string, unknown>[]).map(normalizeCompanyRole)
        );
      }
      return this.listCompanyRoles(companyId);
    }

    if (!isMissingTableOrFunctionError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    // Fallback cuando la función RPC aún no se ejecutó en Supabase
    const roleMap = new Map(currentRoles.map((r) => [r.id, r]));
    const ordered = orderedRoleIds
      .map((id) => roleMap.get(id))
      .filter((r): r is CompanyRole => Boolean(r));

    const editableRoles = ordered.filter((r) =>
      isOwner ? true : (r.rank_order ?? r.hierarchy_level) < actorRank
    );
    const topCap = isOwner ? 100 : Math.min(99, Math.max(1, actorRank - 1));
    const bottomFloor = editableRoles.length > 10 ? 1 : 10;
    const span = Math.max(editableRoles.length - 1, 1);

    for (let i = 0; i < editableRoles.length; i++) {
      const r = editableRoles[i];
      const computed =
        editableRoles.length === 1
          ? topCap
          : Math.max(
              1,
              Math.round(topCap - ((topCap - bottomFloor) * i) / span)
            );
      const nextRank = Math.min(
        topCap,
        Math.max(1, computed === topCap && i > 0 ? topCap - i : computed)
      );

      let upd = await supabase
        .from('company_roles')
        .update({
          rank_order: nextRank,
          hierarchy_level: Math.min(100, Math.max(0, nextRank)),
        })
        .eq('id', r.id)
        .eq('company_id', companyId);

      if (upd.error && isMissingColumnError(upd.error.message)) {
        upd = await supabase
          .from('company_roles')
          .update({ hierarchy_level: Math.min(100, Math.max(0, nextRank)) })
          .eq('id', r.id)
          .eq('company_id', companyId);
      }
      if (upd.error) throw new Error(upd.error.message);
    }

    await supabase
      .from('audit_logs')
      .insert({
        company_id: companyId,
        user_id: actorId,
        action: 'Jerarquía de roles reordenada',
        entity_type: 'company_role',
        entity_id: null,
      })
      .then(() => undefined, () => undefined);

    return this.listCompanyRoles(companyId);
  },

  async deleteCompanyRole(
    companyId: string,
    actorId: string,
    role: CompanyRole
  ): Promise<void> {
    if (role.is_default) {
      throw new Error('Los roles predeterminados (Gerente, Jefe, Operario) no pueden eliminarse.');
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('company_roles')
      .delete()
      .eq('id', role.id)
      .eq('company_id', companyId);

    if (error) throw new Error(error.message);

    await supabase
      .from('audit_logs')
      .insert({
        company_id: companyId,
        user_id: actorId,
        action: `Rol personalizado eliminado: ${role.name}`,
        entity_type: 'company_role',
        entity_id: role.id,
      })
      .then(() => undefined, () => undefined);
  },

  async deleteCompany(companyId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_company', {
      p_company_id: companyId,
    });
    if (error) throw new Error(error.message);
  },
};
