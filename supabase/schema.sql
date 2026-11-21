-- ============================================================================
-- STRE (Strategic Task & Resource Engine) — Production PostgreSQL Schema
-- Multi-tenant architecture for Supabase (PostgreSQL + Auth + Storage + RLS + Realtime)
-- 100% idempotente: seguro para instalación nueva o actualización en producción
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. COMPANIES
-- ----------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sector text not null default 'Operaciones y Servicios',
  mission text not null default '',
  vision text not null default '',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. DEPARTMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_departments_company on public.departments(company_id);

-- ----------------------------------------------------------------------------
-- 3. PROFILES (vinculada a auth.users + ficha de referencia y horario laboral)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  full_name text not null,
  email text not null default '',
  employee_code text not null default '',
  job_title text not null,
  role text not null check (role in ('gerente', 'jefe', 'operario')),
  reports_to uuid references public.profiles(id) on delete set null,
  responsibilities text[] not null default '{}',
  phone text not null default '',
  emergency_contact text not null default '',
  document_id text not null default '',
  hire_date date default current_date,
  skills text[] not null default '{}',
  manager_notes text not null default '',
  work_days text[] not null default array['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  shift_start time not null default '08:00',
  shift_end time not null default '17:00',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Migración idempotente para extender tabla profiles existente en producción
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists employee_code text not null default '';
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists emergency_contact text not null default '';
alter table public.profiles add column if not exists document_id text not null default '';
alter table public.profiles add column if not exists hire_date date default current_date;
alter table public.profiles add column if not exists skills text[] not null default '{}';
alter table public.profiles add column if not exists manager_notes text not null default '';
alter table public.profiles add column if not exists work_days text[] not null default array['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
alter table public.profiles add column if not exists shift_start time not null default '08:00';
alter table public.profiles add column if not exists shift_end time not null default '17:00';
alter table public.profiles add column if not exists is_active boolean not null default true;

create index if not exists idx_profiles_company on public.profiles(company_id);
create index if not exists idx_profiles_department on public.profiles(department_id);
create index if not exists idx_profiles_reports_to on public.profiles(reports_to);

-- ----------------------------------------------------------------------------
-- 4. OBJECTIVES (Metas)
-- ----------------------------------------------------------------------------
create table if not exists public.objectives (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  owner_id uuid references public.profiles(id) on delete set null,
  title text not null,
  description text not null default '',
  metric_unit text not null default '%' check (metric_unit in ('%', 'unidades', 'moneda')),
  target_value numeric not null check (target_value > 0),
  current_value numeric not null default 0,
  deadline date not null,
  status text not null default 'active' check (status in ('active', 'at_risk', 'completed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_objectives_company on public.objectives(company_id);
create index if not exists idx_objectives_department on public.objectives(department_id);
create index if not exists idx_objectives_owner on public.objectives(owner_id);
create index if not exists idx_objectives_status on public.objectives(status);

-- ----------------------------------------------------------------------------
-- 5. TASKS (con validación obligatoria, historial de aprobaciones y rechazos)
-- ----------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  objective_id uuid references public.objectives(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  description text not null default '',
  priority text not null default 'media' check (priority in ('baja', 'media', 'alta')),
  status text not null default 'pendiente' check (status in ('pendiente', 'en_curso', 'en_validacion', 'completado')),
  requires_approval boolean not null default true,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  submitted_for_validation_at timestamptz,
  rejection_count integer not null default 0,
  due_date date not null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Migraciones idempotentes sobre tabla tasks existente
alter table public.tasks alter column requires_approval set default true;
alter table public.tasks add column if not exists approved_at timestamptz;
alter table public.tasks add column if not exists submitted_for_validation_at timestamptz;
alter table public.tasks add column if not exists rejection_count integer not null default 0;

create index if not exists idx_tasks_company on public.tasks(company_id);
create index if not exists idx_tasks_objective on public.tasks(objective_id);
create index if not exists idx_tasks_department on public.tasks(department_id);
create index if not exists idx_tasks_assigned_to on public.tasks(assigned_to);
create index if not exists idx_tasks_status on public.tasks(status);

-- ----------------------------------------------------------------------------
-- 6. TASK_EVIDENCES (Evidencia visual obligatoria para validación de tareas)
-- ----------------------------------------------------------------------------
create table if not exists public.task_evidences (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  image_url text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_task_evidences_task on public.task_evidences(task_id);
create index if not exists idx_task_evidences_created on public.task_evidences(created_at desc);

-- ----------------------------------------------------------------------------
-- 7. TASK_COMMENTS (comentarios, sugerencias de mejora, bloqueos y observaciones)
-- ----------------------------------------------------------------------------
create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'comentario' check (type in ('comentario', 'sugerencia', 'bloqueo')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_comments_task on public.task_comments(task_id);
create index if not exists idx_task_comments_created on public.task_comments(created_at asc);

-- ----------------------------------------------------------------------------
-- 8. CHAT_CHANNELS, CHAT_CHANNEL_MEMBERS, CHAT_MESSAGES (Chat por Jerarquía)
-- ----------------------------------------------------------------------------
create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  name text not null,
  description text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_channels_company on public.chat_channels(company_id);

create table if not exists public.chat_channel_members (
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create index if not exists idx_chat_members_user on public.chat_channel_members(user_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  attachment_url text,
  linked_task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_channel on public.chat_messages(channel_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 9. AUDIT_LOGS (Trazabilidad operativa real)
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_company on public.audit_logs(company_id);
create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

-- ============================================================================
-- HELPER FUNCTIONS (SECURITY DEFINER para evitar recursión en RLS)
-- ============================================================================

create or replace function public.get_my_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.get_my_department_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select department_id from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.is_channel_member(p_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_channel_members
    where channel_id = p_channel_id and user_id = auth.uid()
  );
$$;

create or replace function public.get_channel_company_id(p_channel_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.chat_channels where id = p_channel_id limit 1;
$$;

-- ============================================================================
-- ONBOARDING RPCs (Registro inicial de empresa y unión de miembros)
-- ============================================================================

create or replace function public.bootstrap_company(
  p_company_name text,
  p_sector text,
  p_mission text,
  p_vision text,
  p_full_name text,
  p_job_title text,
  p_department_name text default 'Dirección General'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_dept_id uuid;
  v_channel_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'El usuario ya pertenece a una empresa registrada.';
  end if;

  insert into public.companies (name, sector, mission, vision)
  values (
    trim(p_company_name),
    coalesce(nullif(trim(p_sector), ''), 'Operaciones y Servicios'),
    coalesce(trim(p_mission), ''),
    coalesce(trim(p_vision), '')
  )
  returning id into v_company_id;

  insert into public.departments (company_id, name, description)
  values (
    v_company_id,
    coalesce(nullif(trim(p_department_name), ''), 'Dirección General'),
    'Área principal creada durante la configuración inicial.'
  )
  returning id into v_dept_id;

  insert into public.profiles (
    id, company_id, department_id, full_name, job_title, role, responsibilities
  )
  values (
    v_uid,
    v_company_id,
    v_dept_id,
    trim(p_full_name),
    coalesce(nullif(trim(p_job_title), ''), 'Gerente General'),
    'gerente',
    array[
      'Definir visión y metas corporativas de la empresa.',
      'Aprobar estructura organizacional, canales y entregas críticas.'
    ]
  );

  -- Canal inicial #General para Gerencia (el gerente añade participantes luego)
  insert into public.chat_channels (company_id, department_id, name, description, created_by)
  values (
    v_company_id,
    null,
    'General',
    'Canal principal de coordinación ejecutiva y anuncios operativos.',
    v_uid
  )
  returning id into v_channel_id;

  insert into public.chat_channel_members (channel_id, user_id, added_by)
  values (v_channel_id, v_uid, v_uid);

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
  values (v_company_id, v_uid, 'Empresa registrada e inicializada', 'company', v_company_id);

  return v_company_id;
end;
$$;

create or replace function public.join_company_as_member(
  p_company_id uuid,
  p_full_name text,
  p_job_title text,
  p_role text default 'operario',
  p_department_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dept_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'Código de empresa no encontrado.';
  end if;

  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'El usuario ya tiene un perfil activo.';
  end if;

  if p_role not in ('jefe', 'operario') then
    p_role := 'operario';
  end if;

  if p_department_name is not null and trim(p_department_name) <> '' then
    select id into v_dept_id
    from public.departments
    where company_id = p_company_id
      and lower(name) = lower(trim(p_department_name))
    limit 1;
  end if;

  if v_dept_id is null then
    select id into v_dept_id
    from public.departments
    where company_id = p_company_id
    order by created_at asc
    limit 1;
  end if;

  insert into public.profiles (id, company_id, department_id, full_name, job_title, role)
  values (
    v_uid,
    p_company_id,
    v_dept_id,
    trim(p_full_name),
    coalesce(nullif(trim(p_job_title), ''), 'Colaborador'),
    p_role
  );

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
  values (p_company_id, v_uid, 'Usuario incorporado a la empresa (' || p_role || ')', 'profile', v_uid);

  return p_company_id;
end;
$$;

-- Privilegios explícitos para el rol authenticated (RLS controla el aislamiento real)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.companies,
  public.departments,
  public.profiles,
  public.objectives,
  public.tasks,
  public.task_evidences,
  public.task_comments,
  public.chat_channels,
  public.chat_channel_members,
  public.chat_messages,
  public.audit_logs
to authenticated;
grant execute on function public.get_my_company_id() to authenticated;
grant execute on function public.get_my_role() to authenticated;
grant execute on function public.get_my_department_id() to authenticated;
grant execute on function public.is_channel_member(uuid) to authenticated;
grant execute on function public.get_channel_company_id(uuid) to authenticated;
grant execute on function public.bootstrap_company(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.join_company_as_member(uuid, text, text, text, text) to authenticated;

-- ============================================================================
-- TRIGGERS AUTOMÁTICOS: AVANCE DE METAS, RIESGO POR BLOQUEO Y EVIDENCIA OBLIGATORIA
-- ============================================================================

create or replace function public.recalculate_objective_from_tasks(p_objective_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer;
  v_done integer;
  v_overdue_open integer;
  v_blocker_open integer;
  v_target numeric;
  v_current numeric;
  v_unit text;
  v_deadline date;
  v_new_val numeric;
  v_pct numeric;
  v_days_left integer;
  v_status text;
begin
  if p_objective_id is null then
    return;
  end if;

  select target_value, current_value, metric_unit, deadline
  into v_target, v_current, v_unit, v_deadline
  from public.objectives
  where id = p_objective_id;

  if not found then
    return;
  end if;

  select
    count(*),
    count(*) filter (where status = 'completado'),
    count(*) filter (where status <> 'completado' and due_date < current_date)
  into v_total, v_done, v_overdue_open
  from public.tasks
  where objective_id = p_objective_id;

  select count(*)
  into v_blocker_open
  from public.task_comments tc
  join public.tasks t on t.id = tc.task_id
  where t.objective_id = p_objective_id
    and t.status <> 'completado'
    and tc.type = 'bloqueo';

  if v_total > 0 then
    v_pct := (v_done::numeric / v_total::numeric) * 100;
    if v_unit in ('moneda', 'unidades') or v_target >= 1000 then
      v_new_val := round((v_target * v_done::numeric) / v_total::numeric, 0);
    else
      v_new_val := round((v_target * v_done::numeric) / v_total::numeric, 1);
    end if;
  else
    v_new_val := v_current;
    v_pct := case when v_target > 0 then (v_current / v_target) * 100 else 0 end;
  end if;

  v_days_left := (v_deadline - current_date);

  if v_pct >= 100 then
    v_status := 'completed';
  elsif v_blocker_open > 0
     or v_overdue_open > 0
     or v_days_left < 0
     or (v_days_left <= 10 and v_pct < 75)
     or (v_days_left <= 21 and v_pct < 45)
  then
    v_status := 'at_risk';
  else
    v_status := 'active';
  end if;

  update public.objectives
  set current_value = v_new_val,
      status = v_status
  where id = p_objective_id;
end;
$$;

create or replace function public.trg_sync_objective_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.recalculate_objective_from_tasks(old.objective_id);
    return old;
  elsif tg_op = 'UPDATE' then
    if old.objective_id is distinct from new.objective_id then
      perform public.recalculate_objective_from_tasks(old.objective_id);
    end if;
    perform public.recalculate_objective_from_tasks(new.objective_id);
    return new;
  else
    perform public.recalculate_objective_from_tasks(new.objective_id);
    return new;
  end if;
end;
$$;

drop trigger if exists trg_tasks_sync_objective on public.tasks;
create trigger trg_tasks_sync_objective
after insert or update of status, objective_id, due_date or delete on public.tasks
for each row execute function public.trg_sync_objective_progress();

create or replace function public.trg_sync_objective_on_blocker()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task_id uuid;
  v_obj_id uuid;
begin
  v_task_id := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  if (tg_op = 'DELETE' and old.type <> 'bloqueo')
     or (tg_op <> 'DELETE' and new.type <> 'bloqueo')
  then
    return coalesce(new, old);
  end if;

  select objective_id into v_obj_id from public.tasks where id = v_task_id;
  if v_obj_id is not null then
    perform public.recalculate_objective_from_tasks(v_obj_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_task_comments_sync_objective on public.task_comments;
create trigger trg_task_comments_sync_objective
after insert or delete on public.task_comments
for each row execute function public.trg_sync_objective_on_blocker();

-- Blindaje DB: ningún operario puede completar directo ni enviar a validación sin evidencia
create or replace function public.trg_enforce_operario_task_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evidence_count integer;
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

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ESTRICTO POR COMPANY_ID Y ROL (RBAC)
-- ============================================================================

alter table public.companies enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.objectives enable row level security;
alter table public.tasks enable row level security;
alter table public.task_evidences enable row level security;
alter table public.task_comments enable row level security;
alter table public.chat_channels enable row level security;
alter table public.chat_channel_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_logs enable row level security;

-- COMPANIES
drop policy if exists "companies_select_own" on public.companies;
create policy "companies_select_own" on public.companies
  for select using (id = public.get_my_company_id());

drop policy if exists "companies_update_gerente" on public.companies;
create policy "companies_update_gerente" on public.companies
  for update using (id = public.get_my_company_id() and public.get_my_role() = 'gerente')
  with check (id = public.get_my_company_id() and public.get_my_role() = 'gerente');

-- DEPARTMENTS
drop policy if exists "departments_select_company" on public.departments;
create policy "departments_select_company" on public.departments
  for select using (company_id = public.get_my_company_id());

drop policy if exists "departments_write_gerente" on public.departments;
create policy "departments_write_gerente" on public.departments
  for all using (company_id = public.get_my_company_id() and public.get_my_role() = 'gerente')
  with check (company_id = public.get_my_company_id() and public.get_my_role() = 'gerente');

-- PROFILES (RLS + Blindaje de campos sensibles y horarios por rol)
drop policy if exists "profiles_select_company" on public.profiles;
create policy "profiles_select_company" on public.profiles
  for select using (company_id = public.get_my_company_id() or id = auth.uid());

drop policy if exists "profiles_insert_gerente" on public.profiles;
create policy "profiles_insert_gerente" on public.profiles
  for insert with check (
    company_id = public.get_my_company_id()
    and public.get_my_role() = 'gerente'
  );

drop policy if exists "profiles_update_gerente_or_self" on public.profiles;
drop policy if exists "profiles_update_rbac" on public.profiles;
create policy "profiles_update_rbac" on public.profiles
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and (
          department_id = public.get_my_department_id()
          or reports_to = auth.uid()
          or id = auth.uid()
        )
      )
      or id = auth.uid()
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and role <> 'gerente'
        and (
          department_id = public.get_my_department_id()
          or reports_to = auth.uid()
          or id = auth.uid()
        )
      )
      or (
        id = auth.uid()
        and role = public.get_my_role()
        and department_id is not distinct from public.get_my_department_id()
      )
    )
  );

create or replace function public.trg_enforce_profile_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.get_my_role();
begin
  if auth.uid() is null or v_role = 'gerente' then
    return new;
  end if;

  if v_role = 'jefe' then
    if new.is_active is distinct from old.is_active
      or new.role is distinct from old.role
      or new.company_id is distinct from old.company_id
    then
      raise exception 'Solo la Gerencia puede modificar el rol o estado de activación (is_active) de una cuenta.';
    end if;
    return new;
  end if;

  -- Operario: no puede alterar horario, notas de gerencia, estado activo ni jerarquía
  if new.work_days is distinct from old.work_days
    or new.shift_start is distinct from old.shift_start
    or new.shift_end is distinct from old.shift_end
    or new.manager_notes is distinct from old.manager_notes
    or new.is_active is distinct from old.is_active
    or new.role is distinct from old.role
    or new.department_id is distinct from old.department_id
    or new.reports_to is distinct from old.reports_to
  then
    raise exception 'Los operarios tienen su horario y estructura en modo lectura.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_enforce_rbac on public.profiles;
create trigger trg_profiles_enforce_rbac
before update on public.profiles
for each row execute function public.trg_enforce_profile_update_rules();

drop policy if exists "profiles_delete_gerente" on public.profiles;
create policy "profiles_delete_gerente" on public.profiles
  for delete using (
    company_id = public.get_my_company_id()
    and public.get_my_role() = 'gerente'
    and id <> auth.uid()
  );

-- OBJECTIVES
drop policy if exists "objectives_select_company" on public.objectives;
create policy "objectives_select_company" on public.objectives
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() in ('gerente', 'jefe')
      or department_id is null
      or department_id = public.get_my_department_id()
      or exists (
        select 1 from public.tasks t
        where t.objective_id = objectives.id and t.assigned_to = auth.uid()
      )
    )
  );

drop policy if exists "objectives_write_gerente" on public.objectives;
create policy "objectives_write_gerente" on public.objectives
  for all using (company_id = public.get_my_company_id() and public.get_my_role() = 'gerente')
  with check (company_id = public.get_my_company_id() and public.get_my_role() = 'gerente');

drop policy if exists "objectives_insert_jefe" on public.objectives;
create policy "objectives_insert_jefe" on public.objectives
  for insert with check (
    company_id = public.get_my_company_id()
    and public.get_my_role() = 'jefe'
    and department_id = public.get_my_department_id()
  );

drop policy if exists "objectives_update_jefe" on public.objectives;
create policy "objectives_update_jefe" on public.objectives
  for update using (
    company_id = public.get_my_company_id()
    and public.get_my_role() = 'jefe'
    and department_id = public.get_my_department_id()
  )
  with check (
    company_id = public.get_my_company_id()
    and public.get_my_role() = 'jefe'
    and department_id = public.get_my_department_id()
  );

-- TASKS
drop policy if exists "tasks_select_rbac" on public.tasks;
create policy "tasks_select_rbac" on public.tasks
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and (
          department_id = public.get_my_department_id()
          or assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = tasks.assigned_to and p.reports_to = auth.uid()
          )
        )
      )
      or (public.get_my_role() = 'operario' and assigned_to = auth.uid())
    )
  );

drop policy if exists "tasks_insert_rbac" on public.tasks;
create policy "tasks_insert_rbac" on public.tasks
  for insert with check (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (public.get_my_role() = 'jefe' and department_id = public.get_my_department_id())
    )
  );

drop policy if exists "tasks_update_rbac" on public.tasks;
create policy "tasks_update_rbac" on public.tasks
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and (
          department_id = public.get_my_department_id()
          or assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = tasks.assigned_to and p.reports_to = auth.uid()
          )
        )
      )
      or (public.get_my_role() = 'operario' and assigned_to = auth.uid())
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (
        public.get_my_role() = 'jefe'
        and (
          department_id = public.get_my_department_id()
          or assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = tasks.assigned_to and p.reports_to = auth.uid()
          )
        )
      )
      or (
        public.get_my_role() = 'operario'
        and assigned_to = auth.uid()
        and status <> 'completado'
      )
    )
  );

drop policy if exists "tasks_delete_rbac" on public.tasks;
create policy "tasks_delete_rbac" on public.tasks
  for delete using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (public.get_my_role() = 'jefe' and department_id = public.get_my_department_id())
    )
  );

-- TASK_EVIDENCES
drop policy if exists "task_evidences_select_company" on public.task_evidences;
create policy "task_evidences_select_company" on public.task_evidences
  for select using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and t.company_id = public.get_my_company_id()
    )
  );

drop policy if exists "task_evidences_insert_company" on public.task_evidences;
create policy "task_evidences_insert_company" on public.task_evidences
  for insert with check (
    uploaded_by = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and t.company_id = public.get_my_company_id()
    )
  );

-- TASK_COMMENTS
drop policy if exists "task_comments_select_company" on public.task_comments;
create policy "task_comments_select_company" on public.task_comments
  for select using (
    exists (
      select 1 from public.tasks t
      where t.id = task_id and t.company_id = public.get_my_company_id()
    )
  );

drop policy if exists "task_comments_insert_company" on public.task_comments;
create policy "task_comments_insert_company" on public.task_comments
  for insert with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and t.company_id = public.get_my_company_id()
    )
  );

-- CHAT_CHANNELS (Solo gerente y jefe crean/administran; operario solo lee donde es miembro)
drop policy if exists "chat_channels_select_rbac" on public.chat_channels;
create policy "chat_channels_select_rbac" on public.chat_channels
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or created_by = auth.uid()
      or public.is_channel_member(id)
    )
  );

drop policy if exists "chat_channels_insert_manager" on public.chat_channels;
create policy "chat_channels_insert_manager" on public.chat_channels
  for insert with check (
    company_id = public.get_my_company_id()
    and public.get_my_role() in ('gerente', 'jefe')
    and created_by = auth.uid()
  );

drop policy if exists "chat_channels_update_manager" on public.chat_channels;
create policy "chat_channels_update_manager" on public.chat_channels
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (public.get_my_role() = 'jefe' and (created_by = auth.uid() or public.is_channel_member(id)))
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and public.get_my_role() in ('gerente', 'jefe')
  );

drop policy if exists "chat_channels_delete_manager" on public.chat_channels;
create policy "chat_channels_delete_manager" on public.chat_channels
  for delete using (
    company_id = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or (public.get_my_role() = 'jefe' and created_by = auth.uid())
    )
  );

-- CHAT_CHANNEL_MEMBERS
drop policy if exists "chat_members_select_rbac" on public.chat_channel_members;
create policy "chat_members_select_rbac" on public.chat_channel_members
  for select using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );

drop policy if exists "chat_members_insert_manager" on public.chat_channel_members;
create policy "chat_members_insert_manager" on public.chat_channel_members
  for insert with check (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and public.get_my_role() in ('gerente', 'jefe')
    and (
      public.get_my_role() = 'gerente'
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );

drop policy if exists "chat_members_delete_manager" on public.chat_channel_members;
create policy "chat_members_delete_manager" on public.chat_channel_members
  for delete using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and public.get_my_role() in ('gerente', 'jefe')
    and (
      public.get_my_role() = 'gerente'
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );

-- CHAT_MESSAGES
drop policy if exists "chat_messages_select_rbac" on public.chat_messages;
create policy "chat_messages_select_rbac" on public.chat_messages
  for select using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or public.is_channel_member(channel_id)
    )
  );

drop policy if exists "chat_messages_insert_rbac" on public.chat_messages;
create policy "chat_messages_insert_rbac" on public.chat_messages
  for insert with check (
    sender_id = auth.uid()
    and public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.get_my_role() = 'gerente'
      or public.is_channel_member(channel_id)
    )
  );

-- AUDIT_LOGS
drop policy if exists "audit_logs_select_company" on public.audit_logs;
create policy "audit_logs_select_company" on public.audit_logs
  for select using (company_id = public.get_my_company_id());

drop policy if exists "audit_logs_insert_company" on public.audit_logs;
create policy "audit_logs_insert_company" on public.audit_logs
  for insert with check (company_id = public.get_my_company_id() and user_id = auth.uid());

-- ============================================================================
-- SUPABASE STORAGE: BUCKET 'task-evidences' Y POLÍTICAS POR EMPRESA
-- Estructura de ruta: {company_id}/{task_id_o_canal}/{archivo}
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'task-evidences',
  'task-evidences',
  true,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "task_evidences_storage_select" on storage.objects;
create policy "task_evidences_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-evidences'
    and (storage.foldername(name))[1] = public.get_my_company_id()::text
  );

drop policy if exists "task_evidences_storage_insert" on storage.objects;
create policy "task_evidences_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-evidences'
    and (storage.foldername(name))[1] = public.get_my_company_id()::text
  );

drop policy if exists "task_evidences_storage_delete" on storage.objects;
create policy "task_evidences_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-evidences'
    and (storage.foldername(name))[1] = public.get_my_company_id()::text
  );

-- ============================================================================
-- SUPABASE REALTIME PUBLICATION
-- ============================================================================
do $$ begin alter publication supabase_realtime add table public.companies; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.departments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.objectives; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.tasks; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_evidences; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_comments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_channels; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_channel_members; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_messages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.audit_logs; exception when duplicate_object then null; end $$;
