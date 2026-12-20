import { getSupabaseClient } from './supabaseClient';
import { teamService } from './teamService';
import { AttendanceLog, RolePermissions, UserProfile } from '../types/stre';

export const AUTO_CLOSE_MARKER = 'Cierre automático';

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

export function getTodayIsoLocal(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function detectDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Web';
  if (window.electronAPI?.isElectron || window.streDesktop?.isElectron) {
    return 'Escritorio Windows (.exe)';
  }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.innerWidth < 768;
  return isStandalone ? 'Móvil PWA' : 'Navegador Web';
}

function parseMinutes(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
}

export function computeLateMinutes(
  profile: Pick<UserProfile, 'shift_start' | 'shift_end' | 'work_days'>,
  now: Date = new Date()
): number {
  const startMin = parseMinutes(profile.shift_start, 8 * 60);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return nowMin > startMin ? nowMin - startMin : 0;
}

export function isAutoClosedLog(log: Pick<AttendanceLog, 'auto_closed' | 'notes'>): boolean {
  return Boolean(log.auto_closed) || (log.notes || '').includes(AUTO_CLOSE_MARKER);
}

export function computeAutoCloseEndDate(
  log: Pick<AttendanceLog, 'work_date' | 'check_in_at' | 'scheduled_end'>,
  profile?: Pick<UserProfile, 'shift_end'> | null
): Date {
  const startMs = new Date(log.check_in_at).getTime();
  const safeStartMs = Number.isNaN(startMs) ? Date.now() : startMs;
  const rawEnd = (log.scheduled_end || profile?.shift_end || '').trim();
  const match = rawEnd.match(/^(\d{1,2}):(\d{2})/);

  if (match && /^\d{4}-\d{2}-\d{2}$/.test(log.work_date)) {
    const [y, m, d] = log.work_date.split('-').map(Number);
    const hh = Number(match[1]);
    const mm = Number(match[2]);
    let candidate = new Date(y, m - 1, d, hh, mm, 0, 0);
    if (candidate.getTime() <= safeStartMs) {
      candidate = new Date(candidate.getTime() + 24 * 60 * 60 * 1000);
    }
    const span = candidate.getTime() - safeStartMs;
    if (!Number.isNaN(candidate.getTime()) && span > 0 && span <= TWELVE_HOURS_MS) {
      return candidate;
    }
  }

  return new Date(safeStartMs + EIGHT_HOURS_MS);
}

export function shouldAutoCloseShift(
  log: Pick<AttendanceLog, 'work_date' | 'check_in_at' | 'check_out_at'>,
  now: Date = new Date()
): boolean {
  if (log.check_out_at) return false;
  if (log.work_date < getTodayIsoLocal(now)) return true;
  const startMs = new Date(log.check_in_at).getTime();
  if (Number.isNaN(startMs)) return false;
  return now.getTime() - startMs > TWELVE_HOURS_MS;
}

export function isShiftPastScheduledEnd(
  log: Pick<AttendanceLog, 'work_date' | 'check_in_at' | 'check_out_at' | 'scheduled_end'>,
  profile?: Pick<UserProfile, 'shift_end'> | null,
  now: Date = new Date()
): boolean {
  if (log.check_out_at) return false;
  if (log.work_date !== getTodayIsoLocal(now)) return false;
  const endDate = computeAutoCloseEndDate(log, profile);
  return now.getTime() > endDate.getTime();
}

export function getOpenShiftToday(
  logs: AttendanceLog[],
  userId: string,
  now: Date = new Date()
): AttendanceLog | null {
  const today = getTodayIsoLocal(now);
  return (
    logs.find((l) => l.user_id === userId && l.work_date === today && !l.check_out_at) ?? null
  );
}

export function getTodayLogs(
  logs: AttendanceLog[],
  now: Date = new Date()
): AttendanceLog[] {
  const today = getTodayIsoLocal(now);
  return logs.filter((l) => l.work_date === today);
}

export function formatWorkedDuration(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return 'En curso';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function normalizeAttendanceRow(row: Record<string, unknown>): AttendanceLog {
  const notes = String(row.notes ?? '');
  return {
    id: String(row.id),
    company_id: String(row.company_id),
    user_id: String(row.user_id),
    work_date: String(row.work_date),
    check_in_at: String(row.check_in_at),
    check_out_at: (row.check_out_at as string | null) ?? null,
    scheduled_start: row.scheduled_start ? String(row.scheduled_start).slice(0, 5) : null,
    scheduled_end: row.scheduled_end ? String(row.scheduled_end).slice(0, 5) : null,
    late_minutes: Number(row.late_minutes ?? 0),
    worked_minutes:
      row.worked_minutes !== null && row.worked_minutes !== undefined
        ? Number(row.worked_minutes)
        : null,
    device_info: String(row.device_info ?? ''),
    notes,
    auto_closed: Boolean(row.auto_closed) || notes.includes(AUTO_CLOSE_MARKER),
    created_at: String(row.created_at),
  };
}

function isMissingAttendanceTableError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    low.includes('attendance_logs') &&
    (low.includes('does not exist') ||
      low.includes('schema cache') ||
      low.includes('pgrst205') ||
      low.includes('42p01'))
  );
}

function isMissingAutoClosedColumnError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    low.includes('auto_closed') &&
    (low.includes('42703') ||
      low.includes('does not exist') ||
      low.includes('schema cache') ||
      low.includes('pgrst204'))
  );
}

export const attendanceService = {
  async listAttendanceLogs(companyId: string, daysBack = 30): Promise<AttendanceLog[]> {
    const supabase = getSupabaseClient();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysBack);
    const cutoffIso = getTodayIsoLocal(cutoff);

    const { data, error } = await supabase
      .from('attendance_logs')
      .select('*')
      .eq('company_id', companyId)
      .gte('work_date', cutoffIso)
      .order('check_in_at', { ascending: false });

    if (error) {
      if (isMissingAttendanceTableError(error.message)) {
        return [];
      }
      throw new Error(error.message);
    }

    return ((data ?? []) as Record<string, unknown>[]).map(normalizeAttendanceRow);
  },

  async autoCloseStaleShifts(
    companyId: string,
    logs: AttendanceLog[],
    profiles: UserProfile[],
    actor: UserProfile,
    perms?: RolePermissions
  ): Promise<AttendanceLog[]> {
    const stale = logs.filter((l) => shouldAutoCloseShift(l));
    if (stale.length === 0) return logs;

    const supabase = getSupabaseClient();
    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const updatedById = new Map<string, AttendanceLog>();

    for (const log of stale) {
      const canUpdate =
        log.user_id === actor.id || Boolean(perms?.view_all_kpis || perms?.manage_team);
      if (!canUpdate) continue;

      const member = profileMap.get(log.user_id) ?? null;
      const endDate = computeAutoCloseEndDate(log, member);
      const startMs = new Date(log.check_in_at).getTime();
      const workedMinutes = Number.isNaN(startMs)
        ? 480
        : Math.max(0, Math.round((endDate.getTime() - startMs) / 60000));
      const endLabel = endDate.toLocaleTimeString('es-PE', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const markerText = `${AUTO_CLOSE_MARKER} (${endLabel})`;
      const mergedNotes = (log.notes || '').includes(AUTO_CLOSE_MARKER)
        ? log.notes
        : [log.notes, markerText].filter(Boolean).join(' · ');

      try {
        const basePayload = {
          check_out_at: endDate.toISOString(),
          worked_minutes: workedMinutes,
          notes: mergedNotes,
        };

        let res = await supabase
          .from('attendance_logs')
          .update({ ...basePayload, auto_closed: true })
          .eq('id', log.id)
          .eq('company_id', companyId)
          .select('*')
          .single();

        if (res.error && isMissingAutoClosedColumnError(res.error.message)) {
          res = await supabase
            .from('attendance_logs')
            .update(basePayload)
            .eq('id', log.id)
            .eq('company_id', companyId)
            .select('*')
            .single();
        }

        if (!res.error && res.data) {
          const normalized = normalizeAttendanceRow(res.data as Record<string, unknown>);
          updatedById.set(log.id, { ...normalized, auto_closed: true });
          void teamService
            .logAudit(
              companyId,
              actor.id,
              `Cierre automático de turno (${member?.full_name ?? 'Colaborador'})`,
              'attendance',
              log.id
            )
            .catch(() => {});
        }
      } catch {
        // Silencioso: nunca interrumpir la carga del workspace por restricciones RLS por fila
      }
    }

    if (updatedById.size === 0) return logs;
    return logs.map((l) => updatedById.get(l.id) ?? l);
  },

  async checkIn(
    companyId: string,
    profile: UserProfile,
    notes = '',
    customTimestampIso?: string
  ): Promise<AttendanceLog> {
    const supabase = getSupabaseClient();
    const now = customTimestampIso ? new Date(customTimestampIso) : new Date();
    const workDate = getTodayIsoLocal(now);
    const lateMinutes = computeLateMinutes(profile, now);

    const { data, error } = await supabase
      .from('attendance_logs')
      .insert({
        company_id: companyId,
        user_id: profile.id,
        work_date: workDate,
        check_in_at: now.toISOString(),
        scheduled_start: profile.shift_start || '08:00',
        scheduled_end: profile.shift_end || '17:00',
        late_minutes: lateMinutes,
        device_info: detectDeviceLabel(),
        notes: notes.trim(),
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingAttendanceTableError(error.message)) {
        throw new Error(
          'Falta ejecutar la migración SQL en Supabase para habilitar la tabla attendance_logs.'
        );
      }
      throw new Error(error.message);
    }

    const row = normalizeAttendanceRow(data as Record<string, unknown>);
    await teamService.logAudit(
      companyId,
      profile.id,
      lateMinutes > 0
        ? `Inicio de turno marcado (${lateMinutes} min de tardanza)`
        : 'Inicio de turno marcado puntual',
      'attendance',
      row.id
    );
    return row;
  },

  async checkOut(
    companyId: string,
    profile: UserProfile,
    activeLog: AttendanceLog,
    notes = '',
    customTimestampIso?: string
  ): Promise<AttendanceLog> {
    const supabase = getSupabaseClient();
    const now = customTimestampIso ? new Date(customTimestampIso) : new Date();
    const startMs = new Date(activeLog.check_in_at).getTime();
    const workedMinutes = Math.max(0, Math.round((now.getTime() - startMs) / 60000));
    const mergedNotes = [activeLog.notes, notes.trim()].filter(Boolean).join(' · ');

    const { data, error } = await supabase
      .from('attendance_logs')
      .update({
        check_out_at: now.toISOString(),
        worked_minutes: workedMinutes,
        notes: mergedNotes,
      })
      .eq('id', activeLog.id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) {
      if (isMissingAttendanceTableError(error.message)) {
        throw new Error(
          'Falta ejecutar la migración SQL en Supabase para habilitar la tabla attendance_logs.'
        );
      }
      throw new Error(error.message);
    }

    await teamService.logAudit(
      companyId,
      profile.id,
      `Cierre de turno marcado (${formatWorkedDuration(workedMinutes)})`,
      'attendance',
      activeLog.id
    );

    return normalizeAttendanceRow(data as Record<string, unknown>);
  },

  async closeMemberShift(
    companyId: string,
    actor: UserProfile,
    activeLog: AttendanceLog,
    targetName: string
  ): Promise<AttendanceLog> {
    const supabase = getSupabaseClient();
    const now = new Date();
    const startMs = new Date(activeLog.check_in_at).getTime();
    const workedMinutes = Number.isNaN(startMs)
      ? 0
      : Math.max(0, Math.round((now.getTime() - startMs) / 60000));
    const manualTag = `Cerrado manualmente por ${actor.full_name}`;
    const mergedNotes = [activeLog.notes, manualTag].filter(Boolean).join(' · ');

    const { data, error } = await supabase
      .from('attendance_logs')
      .update({
        check_out_at: now.toISOString(),
        worked_minutes: workedMinutes,
        notes: mergedNotes,
      })
      .eq('id', activeLog.id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await teamService.logAudit(
      companyId,
      actor.id,
      `Cierre manual de turno para ${targetName} (${formatWorkedDuration(workedMinutes)})`,
      'attendance',
      activeLog.id
    );

    return normalizeAttendanceRow(data as Record<string, unknown>);
  },
};
