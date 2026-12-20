-- Migración idempotente: columna auto_closed en public.attendance_logs para cierre automático silencioso de turnos
alter table public.attendance_logs
  add column if not exists auto_closed boolean not null default false;
