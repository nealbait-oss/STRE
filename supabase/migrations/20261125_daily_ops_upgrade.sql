-- ============================================================================
-- STRE — Actualización Operativa Diaria (Idempotente para Supabase SQL Editor)
-- Incluye:
--   1. Tareas Recurrentes (daily/weekly/monthly) + Hora límite + SLA de validación
--   2. Checklists operativos obligatorios por tarea (task_checklists + clonado)
--   3. Control de Asistencia y Marcación de Turno (attendance_logs)
--   4. Blindaje RBAC/RLS, triggers automáticos y Realtime
-- ============================================================================

-- 1. EXTENDER TABLA PUBLIC.TASKS (Recurrencia, Hora límite y SLA)
alter table public.tasks
  add column if not exists recurrence_rule text not null default 'none';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_recurrence_rule_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_recurrence_rule_check
      check (recurrence_rule in ('none', 'daily', 'weekly', 'monthly'));
  end if;
end $$;

alter table public.tasks
  add column if not exists parent_recurring_id uuid references public.tasks(id) on delete set null;

alter table public.tasks
  add column if not exists sla_hours integer not null default 24;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_sla_hours_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_sla_hours_check
      check (sla_hours > 0);
  end if;
end $$;

alter table public.tasks
  add column if not exists due_time time;

create index if not exists idx_tasks_parent_recurring on public.tasks(parent_recurring_id);

-- 2. CREAR TABLA PUBLIC.TASK_CHECKLISTS (Pasos operativos verificables)
create table if not exists public.task_checklists (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  title text not null,
  is_completed boolean not null default false,
  is_required boolean not null default true,
  position integer not null default 0,
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_checklists_task on public.task_checklists(task_id, position);

create or replace function public.trg_enforce_operario_checklist_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.get_my_role() = 'operario' then
    if new.title is distinct from old.title
      or new.is_required is distinct from old.is_required
      or new.position is distinct from old.position
      or new.task_id is distinct from old.task_id
    then
      raise exception 'Los operarios solo pueden marcar o desmarcar el cumplimiento de los pasos del checklist.';
    end if;
  end if;

  if new.is_completed is distinct from old.is_completed then
    if new.is_completed then
      new.completed_by := coalesce(new.completed_by, auth.uid());
      new.completed_at := coalesce(new.completed_at, now());
    else
      new.completed_by := null;
      new.completed_at := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_task_checklists_enforce_operario on public.task_checklists;
create trigger trg_task_checklists_enforce_operario
before update on public.task_checklists
for each row execute function public.trg_enforce_operario_checklist_rules();

-- 3. ACTUALIZAR BLINDAJE DE OPERARIO EN PUBLIC.TASKS
-- Protege campos de configuración y exige completar pasos obligatorios del checklist antes de validar
create or replace function public.trg_enforce_operario_task_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evidence_count integer;
  v_pending_checklist integer;
begin
  if auth.uid() is not null and public.get_my_role() = 'operario' then
    if new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.priority is distinct from old.priority
      or new.requires_approval is distinct from old.requires_approval
      or new.assigned_to is distinct from old.assigned_to
      or new.department_id is distinct from old.department_id
      or new.objective_id is distinct from old.objective_id
      or new.due_date is distinct from old.due_date
      or new.due_time is distinct from old.due_time
      or new.recurrence_rule is distinct from old.recurrence_rule
      or new.parent_recurring_id is distinct from old.parent_recurring_id
      or new.sla_hours is distinct from old.sla_hours
      or new.approved_by is distinct from old.approved_by
      or new.approved_at is distinct from old.approved_at
      or new.rejection_count is distinct from old.rejection_count
    then
      raise exception 'Los operarios solo pueden actualizar el estado de ejecución de sus tareas asignadas.';
    end if;

    if new.status = 'completado' then
      raise exception 'Toda tarea operativa requiere evidencia visual y aprobación de Jefatura o Gerencia antes de completarse.';
    end if;

    if new.status = 'en_validacion' and old.status <> 'en_validacion' then
      select count(*) into v_pending_checklist
      from public.task_checklists
      where task_id = new.id
        and is_required = true
        and is_completed = false;

      if v_pending_checklist > 0 then
        raise exception 'Debes completar todos los pasos obligatorios del checklist antes de enviar la tarea a validación.';
      end if;

      select count(*) into v_evidence_count
      from public.task_evidences
      where task_id = new.id;

      if v_evidence_count < 1 then
        raise exception 'Debes adjuntar al menos 1 imagen de evidencia antes de enviar la tarea a validación.';
      end if;

      new.submitted_for_validation_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tasks_enforce_operario_rbac on public.tasks;
create trigger trg_tasks_enforce_operario_rbac
before update on public.tasks
for each row execute function public.trg_enforce_operario_task_rules();

-- 4. TRIGGER AUTOMÁTICO DE TAREAS RECURRENTES + CLONADO DE CHECKLISTS
create or replace function public.trg_spawn_next_recurring_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_due date;
  v_root_id uuid;
  v_new_task_id uuid;
begin
  if old.status <> 'completado'
     and new.status = 'completado'
     and new.recurrence_rule in ('daily', 'weekly', 'monthly')
  then
    if new.recurrence_rule = 'daily' then
      v_next_due := greatest(new.due_date, current_date) + 1;
    elsif new.recurrence_rule = 'weekly' then
      v_next_due := greatest(new.due_date, current_date) + 7;
    else
      v_next_due := (greatest(new.due_date, current_date) + interval '1 month')::date;
    end if;

    v_root_id := coalesce(new.parent_recurring_id, new.id);

    if not exists (
      select 1 from public.tasks
      where coalesce(parent_recurring_id, id) = v_root_id
        and due_date = v_next_due
        and id <> new.id
    ) then
      insert into public.tasks (
        company_id,
        objective_id,
        department_id,
        assigned_to,
        created_by,
        title,
        description,
        priority,
        status,
        requires_approval,
        due_date,
        due_time,
        recurrence_rule,
        parent_recurring_id,
        sla_hours
      )
      values (
        new.company_id,
        new.objective_id,
        new.department_id,
        new.assigned_to,
        new.created_by,
        new.title,
        new.description,
        new.priority,
        'pendiente',
        new.requires_approval,
        v_next_due,
        new.due_time,
        new.recurrence_rule,
        v_root_id,
        new.sla_hours
      )
      returning id into v_new_task_id;

      insert into public.task_checklists (task_id, title, is_completed, is_required, position)
      select v_new_task_id, title, false, is_required, position
      from public.task_checklists
      where task_id = new.id
      order by position asc;

      insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
      values (
        new.company_id,
        coalesce(new.approved_by, new.created_by),
        'Siguiente ciclo recurrente (' || new.recurrence_rule || ') generado: ' || new.title,
        'task',
        v_new_task_id
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tasks_spawn_recurring on public.tasks;
create trigger trg_tasks_spawn_recurring
after update of status on public.tasks
for each row execute function public.trg_spawn_next_recurring_task();

-- 5. CREAR TABLA PUBLIC.ATTENDANCE_LOGS (Marcación de Turno Real: Check-in / Check-out)
create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  work_date date not null default current_date,
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz,
  scheduled_start time,
  scheduled_end time,
  late_minutes integer not null default 0,
  worked_minutes integer,
  device_info text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_company_date on public.attendance_logs(company_id, work_date desc);
create index if not exists idx_attendance_user_date on public.attendance_logs(user_id, work_date desc);

create or replace function public.trg_enforce_operario_attendance_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.get_my_role() = 'operario' then
    if new.company_id is distinct from old.company_id
      or new.user_id is distinct from old.user_id
      or new.work_date is distinct from old.work_date
      or new.check_in_at is distinct from old.check_in_at
      or new.scheduled_start is distinct from old.scheduled_start
      or new.scheduled_end is distinct from old.scheduled_end
      or new.late_minutes is distinct from old.late_minutes
    then
      raise exception 'Los operarios solo pueden registrar la hora de salida y notas de su propia jornada.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_attendance_logs_enforce_operario on public.attendance_logs;
create trigger trg_attendance_logs_enforce_operario
before update on public.attendance_logs
for each row execute function public.trg_enforce_operario_attendance_rules();

-- 6. PRIVILEGIOS, ROW LEVEL SECURITY (RLS) Y REALTIME
grant select, insert, update, delete on table
  public.task_checklists,
  public.attendance_logs
to authenticated;

alter table public.task_checklists enable row level security;
alter table public.attendance_logs enable row level security;

-- RLS para task_checklists
drop policy if exists "task_checklists_select_company" on public.task_checklists;
create policy "task_checklists_select_company" on public.task_checklists
  for select using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and t.company_id = public.get_my_company_id()
    )
  );

drop policy if exists "task_checklists_insert_manager" on public.task_checklists;
create policy "task_checklists_insert_manager" on public.task_checklists
  for insert with check (
    public.get_my_role() in ('gerente', 'jefe')
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
        and (
          public.get_my_role() = 'gerente'
          or t.department_id = public.get_my_department_id()
          or t.assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = t.assigned_to and p.reports_to = auth.uid()
          )
        )
    )
  );

drop policy if exists "task_checklists_update_rbac" on public.task_checklists;
create policy "task_checklists_update_rbac" on public.task_checklists
  for update using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
        and (
          public.get_my_role() = 'gerente'
          or (
            public.get_my_role() = 'jefe'
            and (
              t.department_id = public.get_my_department_id()
              or t.assigned_to = auth.uid()
              or exists (
                select 1 from public.profiles p
                where p.id = t.assigned_to and p.reports_to = auth.uid()
              )
            )
          )
          or t.assigned_to = auth.uid()
        )
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
    )
  );

drop policy if exists "task_checklists_delete_manager" on public.task_checklists;
create policy "task_checklists_delete_manager" on public.task_checklists
  for delete using (
    public.get_my_role() in ('gerente', 'jefe')
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
        and (
          public.get_my_role() = 'gerente'
          or t.department_id = public.get_my_department_id()
          or t.assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = t.assigned_to and p.reports_to = auth.uid()
          )
        )
    )
  );

-- RLS para attendance_logs
drop policy if exists "attendance_logs_select_rbac" on public.attendance_logs;
create policy "attendance_logs_select_rbac" on public.attendance_logs
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or user_id = auth.uid()
      or (
        public.get_my_role() = 'jefe'
        and exists (
          select 1 from public.profiles p
          where p.id = attendance_logs.user_id
            and (
              p.department_id = public.get_my_department_id()
              or p.reports_to = auth.uid()
            )
        )
      )
    )
  );

drop policy if exists "attendance_logs_insert_own" on public.attendance_logs;
create policy "attendance_logs_insert_own" on public.attendance_logs
  for insert with check (
    company_id = public.get_my_company_id()
    and user_id = auth.uid()
  );

drop policy if exists "attendance_logs_update_rbac" on public.attendance_logs;
create policy "attendance_logs_update_rbac" on public.attendance_logs
  for update using (
    company_id = public.get_my_company_id()
    and (
      user_id = auth.uid()
      or public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and exists (
          select 1 from public.profiles p
          where p.id = attendance_logs.user_id
            and (
              p.department_id = public.get_my_department_id()
              or p.reports_to = auth.uid()
            )
        )
      )
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      user_id = auth.uid()
      or public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and exists (
          select 1 from public.profiles p
          where p.id = attendance_logs.user_id
            and (
              p.department_id = public.get_my_department_id()
              or p.reports_to = auth.uid()
            )
        )
      )
    )
  );

-- Realtime Publication
do $$ begin alter publication supabase_realtime add table public.task_checklists; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.attendance_logs; exception when duplicate_object then null; end $$;
