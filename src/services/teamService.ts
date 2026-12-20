import { getSupabaseClient } from './supabaseClient';
import {
  AuditLog,
  Company,
  CompanyRole,
  Department,
  RolePermissions,
  UserProfile,
} from '../types/stre';
import { isCompanyOwner } from './rolesService';

export const DEFAULT_WORK_DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];

export const WORK_DAY_OPTIONS: { code: string; short: string; label: string; jsDay: number }[] = [
  { code: 'Lun', short: 'L', label: 'Lunes', jsDay: 1 },
  { code: 'Mar', short: 'M', label: 'Martes', jsDay: 2 },
  { code: 'Mié', short: 'X', label: 'Miércoles', jsDay: 3 },
  { code: 'Jue', short: 'J', label: 'Jueves', jsDay: 4 },
  { code: 'Vie', short: 'V', label: 'Viernes', jsDay: 5 },
  { code: 'Sáb', short: 'S', label: 'Sábado', jsDay: 6 },
  { code: 'Dom', short: 'D', label: 'Domingo', jsDay: 0 },
];

export type ShiftFilterState = 'en_linea' | 'en_turno_sin_conexion' | 'fuera_de_horario';

export interface ShiftStatusInfo {
  filterState: ShiftFilterState;
  inShift: boolean;
  isOnline: boolean;
  isSuspended: boolean;
  shiftRange: string;
  shiftBadgeLabel: string;
  presenceLabel: string;
  dotColor: string;
}

function normalizeTimeHHMM(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function normalizeUserProfile(
  raw: Record<string, unknown>,
  indexHint = 1
): UserProfile {
  const id = String(raw.id ?? '');
  const fallbackCode = `EMP-${String(indexHint).padStart(3, '0')}`;
  const rawCode = typeof raw.employee_code === 'string' ? raw.employee_code.trim() : '';

  return {
    id,
    company_id: String(raw.company_id ?? ''),
    department_id: typeof raw.department_id === 'string' ? raw.department_id : null,
    full_name: String(raw.full_name ?? 'Colaborador'),
    email: typeof raw.email === 'string' ? raw.email : '',
    employee_code: rawCode || fallbackCode,
    job_title: typeof raw.job_title === 'string' ? raw.job_title.trim() : '',
    role:
      raw.role === 'gerente' || raw.role === 'jefe' || raw.role === 'operario'
        ? raw.role
        : 'operario',
    role_id: typeof raw.role_id === 'string' ? raw.role_id : null,
    reports_to: typeof raw.reports_to === 'string' ? raw.reports_to : null,
    responsibilities: Array.isArray(raw.responsibilities)
      ? raw.responsibilities.map((r) => String(r))
      : [],
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    emergency_contact:
      typeof raw.emergency_contact === 'string' ? raw.emergency_contact : '',
    document_id: typeof raw.document_id === 'string' ? raw.document_id : '',
    hire_date: typeof raw.hire_date === 'string' ? raw.hire_date : null,
    skills: Array.isArray(raw.skills) ? raw.skills.map((s) => String(s)) : [],
    manager_notes: typeof raw.manager_notes === 'string' ? raw.manager_notes : '',
    work_days:
      Array.isArray(raw.work_days) && raw.work_days.length > 0
        ? raw.work_days.map((d) => String(d))
        : DEFAULT_WORK_DAYS,
    shift_start: normalizeTimeHHMM(raw.shift_start, '08:00'),
    shift_end: normalizeTimeHHMM(raw.shift_end, '17:00'),
    avatar_url: typeof raw.avatar_url === 'string' ? raw.avatar_url : '',
    is_active: raw.is_active !== false,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

/**
 * Permisos RBAC para ver la Ficha de Referencia sensible (teléfono, DNI, contacto
 * de emergencia, notas de gerencia):
 * - Gerente: ve toda la empresa.
 * - Jefe: ve miembros de su department_id o subordinados directos (reports_to).
 * - Operario: NO tiene acceso a la ficha de referencia ni a manager_notes.
 */
export function canViewSensitiveDossier(
  viewer: UserProfile | null,
  target: UserProfile,
  perms?: RolePermissions,
  _roles?: CompanyRole[],
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (!viewer) return false;
  if (isCompanyOwner(viewer, company)) return true;
  if (viewer.id === target.id) return true;

  // Nadie fuera del creador ve o manipula ficha sensible confidencial del propietario si no tiene view_all_kpis
  if (perms) {
    if (isCompanyOwner(target, company)) {
      return Boolean(perms.view_all_kpis && (perms.manage_team || perms.manage_roles));
    }
    if (perms.manage_roles || (perms.manage_team && perms.view_all_kpis)) return true;
    if (perms.manage_team) {
      if (viewer.department_id && target.department_id === viewer.department_id) return true;
      if (target.reports_to === viewer.id) return true;
    }
    return false;
  }
  if (viewer.role === 'gerente') return true;
  if (viewer.role === 'jefe') {
    if (viewer.department_id && target.department_id === viewer.department_id) return true;
    if (target.reports_to === viewer.id) return true;
  }
  return false;
}

export function sanitizeProfileForViewer(
  member: UserProfile,
  viewer: UserProfile | null,
  perms?: RolePermissions
): UserProfile {
  if (!viewer) return member;
  if (canViewSensitiveDossier(viewer, member, perms)) {
    return member;
  }

  const isSelf = viewer.id === member.id;
  return {
    ...member,
    phone: isSelf ? member.phone : '',
    emergency_contact: isSelf ? member.emergency_contact : '',
    document_id: isSelf ? member.document_id : '',
    manager_notes: '',
    work_days: isSelf ? member.work_days : DEFAULT_WORK_DAYS,
    shift_start: isSelf ? member.shift_start : '08:00',
    shift_end: isSelf ? member.shift_end : '17:00',
  };
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

/**
 * Calcula en tiempo real si el colaborador se encuentra dentro de su turno laboral
 * (comparando día actual con work_days y hora actual con shift_start - shift_end)
 * y cruza el resultado con su estado de conexión online.
 */
export function getShiftStatus(
  member: Pick<
    UserProfile,
    'work_days' | 'shift_start' | 'shift_end' | 'is_active'
  >,
  isOnline: boolean,
  now: Date = new Date()
): ShiftStatusInfo {
  const startStr = normalizeTimeHHMM(member.shift_start, '08:00');
  const endStr = normalizeTimeHHMM(member.shift_end, '17:00');
  const shiftRange = `${startStr} - ${endStr}`;

  if (member.is_active === false) {
    return {
      filterState: 'fuera_de_horario',
      inShift: false,
      isOnline: false,
      isSuspended: true,
      shiftRange,
      shiftBadgeLabel: 'Acceso suspendido',
      presenceLabel: 'Suspendido',
      dotColor: '#C75B5B',
    };
  }

  const currentJsDay = now.getDay();
  const dayDef = WORK_DAY_OPTIONS.find((d) => d.jsDay === currentJsDay);
  const workDays = Array.isArray(member.work_days) ? member.work_days : DEFAULT_WORK_DAYS;
  const isWorkDay = dayDef ? workDays.includes(dayDef.code) : false;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = parseMinutes(startStr);
  const endMinutes = parseMinutes(endStr);

  let inHours = false;
  if (startMinutes <= endMinutes) {
    inHours = nowMinutes >= startMinutes && nowMinutes <= endMinutes;
  } else {
    // Turno nocturno que cruza medianoche
    inHours = nowMinutes >= startMinutes || nowMinutes <= endMinutes;
  }

  const inShift = isWorkDay && inHours;

  if (isOnline) {
    return {
      filterState: 'en_linea',
      inShift,
      isOnline: true,
      isSuspended: false,
      shiftRange,
      shiftBadgeLabel: inShift
        ? `En turno · ${shiftRange}`
        : `Fuera de turno · ${shiftRange}`,
      presenceLabel: 'En línea',
      dotColor: '#5E9E76',
    };
  }

  if (inShift) {
    return {
      filterState: 'en_turno_sin_conexion',
      inShift: true,
      isOnline: false,
      isSuspended: false,
      shiftRange,
      shiftBadgeLabel: `En turno · ${shiftRange}`,
      presenceLabel: 'En turno sin conexión',
      dotColor: '#C4934A',
    };
  }

  return {
    filterState: 'fuera_de_horario',
    inShift: false,
    isOnline: false,
    isSuspended: false,
    shiftRange,
    shiftBadgeLabel: `Fuera de turno · ${shiftRange}`,
    presenceLabel: 'Fuera de horario',
    dotColor: '#707070',
  };
}

export function getDirectSupervisor(
  profiles: UserProfile[],
  profileId: string | null | undefined
): UserProfile | null {
  if (!profileId) return null;
  const member = profiles.find((p) => p.id === profileId);
  if (!member?.reports_to) return null;
  return profiles.find((p) => p.id === member.reports_to) ?? null;
}

export const teamService = {
  async getCompany(companyId: string): Promise<Company> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('companies')
      .select('*')
      .eq('id', companyId)
      .single();
    if (error) throw new Error(error.message);
    const raw = data as Record<string, unknown>;
    return {
      ...(raw as unknown as Company),
      owner_id: typeof raw.owner_id === 'string' ? raw.owner_id : null,
    };
  },

  async updateCompany(
    companyId: string,
    userId: string,
    patch: Partial<Pick<Company, 'name' | 'sector' | 'mission' | 'vision'>>
  ): Promise<Company> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('companies')
      .update(patch)
      .eq('id', companyId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    const auditLabel =
      patch.name !== undefined || patch.sector !== undefined
        ? 'Actualización de datos institucionales'
        : 'Actualización de Visión corporativa';

    await this.logAudit(
      companyId,
      userId,
      auditLabel,
      'company',
      companyId
    );
    const raw = data as Record<string, unknown>;
    return {
      ...(raw as unknown as Company),
      owner_id: typeof raw.owner_id === 'string' ? raw.owner_id : null,
    };
  },

  async listDepartments(companyId: string): Promise<Department[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('departments')
      .select('*')
      .eq('company_id', companyId)
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Department[];
  },

  async createDepartment(
    companyId: string,
    userId: string,
    payload: { name: string; description: string }
  ): Promise<Department> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('departments')
      .insert({
        company_id: companyId,
        name: payload.name.trim(),
        description: payload.description.trim(),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const created = data as Department;
    await this.logAudit(
      companyId,
      userId,
      `Departamento creado: ${created.name}`,
      'department',
      created.id
    );
    return created;
  },

  async updateDepartment(
    companyId: string,
    userId: string,
    departmentId: string,
    patch: Partial<Pick<Department, 'name' | 'description'>>
  ): Promise<Department> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('departments')
      .update(patch)
      .eq('id', departmentId)
      .eq('company_id', companyId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const updated = data as Department;
    await this.logAudit(
      companyId,
      userId,
      `Departamento actualizado: ${updated.name}`,
      'department',
      updated.id
    );
    return updated;
  },

  async deleteDepartment(
    companyId: string,
    userId: string,
    departmentId: string,
    name: string
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('departments')
      .delete()
      .eq('id', departmentId)
      .eq('company_id', companyId);
    if (error) throw new Error(error.message);
    await this.logAudit(
      companyId,
      userId,
      `Departamento eliminado: ${name}`,
      'department',
      departmentId
    );
  },

  /**
   * Obtiene los miembros de la empresa aplicando normalización y filtrado de columnas
   * sensibles según el rol del usuario autenticado.
   */
  async getTeamMembers(
    companyId: string,
    viewer: UserProfile | null = null,
    perms?: RolePermissions
  ): Promise<UserProfile[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);

    const normalized = ((data ?? []) as Record<string, unknown>[]).map((row, idx) =>
      normalizeUserProfile(row, idx + 1)
    );
    if (!viewer) return normalized;
    return normalized.map((member) => sanitizeProfileForViewer(member, viewer, perms));
  },

  async listProfiles(
    companyId: string,
    viewer: UserProfile | null = null,
    perms?: RolePermissions
  ): Promise<UserProfile[]> {
    return this.getTeamMembers(companyId, viewer, perms);
  },

  /**
   * Actualiza los datos de referencia, habilidades, notas o estructura de un miembro.
   */
  async updateMemberProfile(
    companyId: string,
    actor: UserProfile,
    userId: string,
    data: Partial<
      Pick<
        UserProfile,
        | 'full_name'
        | 'email'
        | 'employee_code'
        | 'job_title'
        | 'role'
        | 'role_id'
        | 'department_id'
        | 'reports_to'
        | 'responsibilities'
        | 'phone'
        | 'emergency_contact'
        | 'document_id'
        | 'hire_date'
        | 'skills'
        | 'manager_notes'
        | 'work_days'
        | 'shift_start'
        | 'shift_end'
      >
    >,
    perms?: RolePermissions
  ): Promise<UserProfile> {
    const payload: Record<string, unknown> = { ...data };
    if (typeof data.job_title === 'string') {
      payload.job_title = data.job_title.trim();
    }
    if (Array.isArray(data.responsibilities)) {
      payload.responsibilities = data.responsibilities
        .map((r) => r.trim())
        .filter(Boolean);
    }
    if (typeof data.shift_start === 'string') {
      payload.shift_start = normalizeTimeHHMM(data.shift_start, '08:00');
    }
    if (typeof data.shift_end === 'string') {
      payload.shift_end = normalizeTimeHHMM(data.shift_end, '17:00');
    }

    const supabase = getSupabaseClient();
    const { data: updatedRaw, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = normalizeUserProfile(updatedRaw as Record<string, unknown>);
    await this.logAudit(
      companyId,
      actor.id,
      `Ficha actualizada: ${updated.full_name}`,
      'profile',
      updated.id
    );
    return sanitizeProfileForViewer(updated, actor, perms);
  },

  /**
   * Guarda el horario laboral (días laborables + hora de entrada y salida).
   */
  async updateMemberSchedule(
    companyId: string,
    actor: UserProfile,
    userId: string,
    schedule: { work_days: string[]; shift_start: string; shift_end: string },
    perms?: RolePermissions
  ): Promise<UserProfile> {
    const allowed = perms ? perms.manage_team || perms.manage_roles : actor.role !== 'operario';
    if (!allowed) {
      throw new Error('No tienes permiso para modificar horarios de trabajo.');
    }

    const supabase = getSupabaseClient();
    const { data: updatedRaw, error } = await supabase
      .from('profiles')
      .update({
        work_days: schedule.work_days,
        shift_start: normalizeTimeHHMM(schedule.shift_start, '08:00'),
        shift_end: normalizeTimeHHMM(schedule.shift_end, '17:00'),
      })
      .eq('id', userId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = normalizeUserProfile(updatedRaw as Record<string, unknown>);
    await this.logAudit(
      companyId,
      actor.id,
      `Horario actualizado para ${updated.full_name} (${updated.shift_start} - ${updated.shift_end})`,
      'profile',
      updated.id
    );
    return sanitizeProfileForViewer(updated, actor, perms);
  },

  /**
   * Activa o suspende el acceso de un miembro.
   */
  async toggleMemberStatus(
    companyId: string,
    actor: UserProfile,
    userId: string,
    isActive: boolean,
    perms?: RolePermissions
  ): Promise<UserProfile> {
    const allowed = perms
      ? perms.manage_team || perms.manage_roles || perms.assign_roles
      : actor.role === 'gerente';
    if (!allowed) {
      throw new Error('No tienes permiso para activar o suspender cuentas de usuario.');
    }

    const supabase = getSupabaseClient();
    const { data: updatedRaw, error } = await supabase
      .from('profiles')
      .update({ is_active: isActive })
      .eq('id', userId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = normalizeUserProfile(updatedRaw as Record<string, unknown>);
    await this.logAudit(
      companyId,
      actor.id,
      `Cuenta ${isActive ? 'activada' : 'suspendida'}: ${updated.full_name}`,
      'profile',
      updated.id
    );
    return updated;
  },

  async updateProfile(
    companyId: string,
    actorId: string,
    profileId: string,
    patch: Partial<UserProfile>
  ): Promise<UserProfile> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', profileId)
      .eq('company_id', companyId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const updated = normalizeUserProfile(data as Record<string, unknown>);
    await this.logAudit(
      companyId,
      actorId,
      `Perfil actualizado: ${updated.full_name} (${updated.job_title})`,
      'profile',
      updated.id
    );
    return updated;
  },

  async deleteProfile(
    companyId: string,
    actorId: string,
    profileId: string,
    fullName: string
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .delete()
      .eq('id', profileId)
      .eq('company_id', companyId);
    if (error) throw new Error(error.message);
    await this.logAudit(
      companyId,
      actorId,
      `Usuario removido del equipo: ${fullName}`,
      'profile',
      profileId
    );
  },

  /**
   * Actualiza exclusivamente los campos personales editables por el propio usuario.
   */
  async updateOwnProfile(
    userId: string,
    data: Partial<
      Pick<
        UserProfile,
        'full_name' | 'phone' | 'emergency_contact' | 'document_id' | 'skills' | 'avatar_url'
      >
    >
  ): Promise<UserProfile> {
    const payload: Record<string, unknown> = {};
    if (typeof data.full_name === 'string') payload.full_name = data.full_name.trim();
    if (typeof data.phone === 'string') payload.phone = data.phone.trim();
    if (typeof data.emergency_contact === 'string') {
      payload.emergency_contact = data.emergency_contact.trim();
    }
    if (typeof data.document_id === 'string') payload.document_id = data.document_id.trim();
    if (Array.isArray(data.skills)) payload.skills = data.skills;
    if (typeof data.avatar_url === 'string') payload.avatar_url = data.avatar_url.trim();

    const supabase = getSupabaseClient();
    const { data: updatedRaw, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return normalizeUserProfile(updatedRaw as Record<string, unknown>);
  },

  /**
   * Sube la foto de perfil al bucket 'avatars' de Supabase Storage y guarda avatar_url.
   */
  async uploadAvatar(userId: string, file: File): Promise<UserProfile> {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      throw new Error('Formato de avatar no compatible. Usa PNG, JPG, WEBP o GIF.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('La imagen de avatar supera el límite permitido de 5 MB.');
    }

    const rawExt = file.name.split('.').pop()?.toLowerCase() || '';
    const ext =
      rawExt === 'png' || rawExt === 'jpg' || rawExt === 'jpeg' || rawExt === 'webp' || rawExt === 'gif'
        ? rawExt
        : 'png';
    const path = `${userId}/avatar-${Date.now()}.${ext}`;

    const supabase = getSupabaseClient();
    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/png',
      });

    if (uploadError) throw new Error(uploadError.message);

    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    return this.updateOwnProfile(userId, { avatar_url: urlData.publicUrl });
  },

  /**
   * Ejecuta la desvinculación voluntaria de la empresa actual mediante RPC segura.
   */
  async leaveCompany(): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('leave_company');
    if (error) throw new Error(error.message);
  },

  async listAuditLogs(companyId: string, limit = 200): Promise<AuditLog[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []) as AuditLog[];
  },

  async logAudit(
    companyId: string,
    userId: string,
    action: string,
    entityType: string,
    entityId: string | null = null
  ): Promise<void> {
    try {
      const supabase = getSupabaseClient();
      await supabase.from('audit_logs').insert({
        company_id: companyId,
        user_id: userId,
        action,
        entity_type: entityType,
        entity_id: entityId,
      });
    } catch {
      // Non-blocking audit log fallback
    }
  },
};
