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
  owner_id uuid references auth.users(id) on delete set null,
  name text not null,
  sector text not null default 'Operaciones y Servicios',
  mission text not null default '',
  vision text not null default '',
  created_at timestamptz not null default now()
);

alter table public.companies add column if not exists owner_id uuid references auth.users(id) on delete set null;
create index if not exists idx_companies_owner on public.companies(owner_id);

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
-- 2B. COMPANY_ROLES (Roles predeterminados + personalizados con permisos granulares)
-- ----------------------------------------------------------------------------
create table if not exists public.company_roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  base_type text not null default 'custom' check (base_type in ('gerente', 'jefe', 'operario', 'custom')),
  is_default boolean not null default false,
  hierarchy_level integer not null default 10 check (hierarchy_level >= 0 and hierarchy_level <= 100),
  rank_order integer not null default 10 check (rank_order >= 0),
  manageable_role_ids uuid[] not null default '{}',
  permissions jsonb not null default '{
    "manage_company": false,
    "manage_roles": false,
    "delegate_gerencia": false,
    "manage_team": false,
    "assign_roles": false,
    "manage_objectives": false,
    "assign_tasks": false,
    "approve_tasks": false,
    "manage_channels": false,
    "view_all_kpis": false,
    "view_activity": false
  }'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.company_roles
  add column if not exists rank_order integer not null default 10;
alter table public.company_roles
  drop constraint if exists company_roles_rank_order_check;
alter table public.company_roles
  add constraint company_roles_rank_order_check check (rank_order >= 0);
alter table public.company_roles
  add column if not exists manageable_role_ids uuid[] not null default '{}';

create index if not exists idx_company_roles_company on public.company_roles(company_id);
create index if not exists idx_company_roles_company_rank
  on public.company_roles(company_id, rank_order desc);
create unique index if not exists idx_company_roles_company_name_uniq
  on public.company_roles(company_id, lower(trim(name)));

-- ----------------------------------------------------------------------------
-- 3. PROFILES (vinculada a auth.users + role_id + ficha de referencia y horario)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  full_name text not null,
  email text not null default '',
  employee_code text not null default '',
  job_title text not null,
  role text not null check (role in ('gerente', 'jefe', 'operario')),
  role_id uuid references public.company_roles(id) on delete set null,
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
  avatar_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Migración idempotente para extender tabla profiles existente en producción
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles alter column company_id drop not null;
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists employee_code text not null default '';
alter table public.profiles add column if not exists role_id uuid references public.company_roles(id) on delete set null;
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists emergency_contact text not null default '';
alter table public.profiles add column if not exists document_id text not null default '';
alter table public.profiles add column if not exists hire_date date default current_date;
alter table public.profiles add column if not exists skills text[] not null default '{}';
alter table public.profiles add column if not exists manager_notes text not null default '';
alter table public.profiles add column if not exists work_days text[] not null default array['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
alter table public.profiles add column if not exists shift_start time not null default '08:00';
alter table public.profiles add column if not exists shift_end time not null default '17:00';
alter table public.profiles add column if not exists avatar_url text not null default '';
alter table public.profiles add column if not exists is_active boolean not null default true;

create index if not exists idx_profiles_company on public.profiles(company_id);
create index if not exists idx_profiles_department on public.profiles(department_id);
create index if not exists idx_profiles_role_id on public.profiles(role_id);
create index if not exists idx_profiles_reports_to on public.profiles(reports_to);

update public.companies c
set owner_id = sub.user_id
from (
  select distinct on (p.company_id) p.company_id, p.id as user_id
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.company_id is not null
    and p.role = 'gerente'
    and coalesce(p.is_active, true) = true
  order by p.company_id, p.created_at asc
) sub
where c.id = sub.company_id
  and c.owner_id is null;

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
-- 5. TASKS (con validación obligatoria, historial de aprobaciones, recurrencia y SLA)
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
  due_time time,
  recurrence_rule text not null default 'none' check (recurrence_rule in ('none', 'daily', 'weekly', 'monthly')),
  parent_recurring_id uuid references public.tasks(id) on delete set null,
  sla_hours integer not null default 24 check (sla_hours > 0),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Migraciones idempotentes sobre tabla tasks existente
alter table public.tasks alter column requires_approval set default true;
alter table public.tasks add column if not exists approved_at timestamptz;
alter table public.tasks add column if not exists submitted_for_validation_at timestamptz;
alter table public.tasks add column if not exists rejection_count integer not null default 0;
alter table public.tasks add column if not exists due_time time;
alter table public.tasks add column if not exists recurrence_rule text not null default 'none';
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
alter table public.tasks add column if not exists parent_recurring_id uuid references public.tasks(id) on delete set null;
alter table public.tasks add column if not exists sla_hours integer not null default 24;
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

create index if not exists idx_tasks_company on public.tasks(company_id);
create index if not exists idx_tasks_objective on public.tasks(objective_id);
create index if not exists idx_tasks_department on public.tasks(department_id);
create index if not exists idx_tasks_assigned_to on public.tasks(assigned_to);
create index if not exists idx_tasks_status on public.tasks(status);
create index if not exists idx_tasks_parent_recurring on public.tasks(parent_recurring_id);

-- ----------------------------------------------------------------------------
-- 5B. TASK_CHECKLISTS (Checklists operativos verificables por tarea)
-- ----------------------------------------------------------------------------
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
  channel_type text not null default 'messages' check (channel_type in ('messages', 'announcements')),
  allowed_posters uuid[] not null default '{}',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.chat_channels
  add column if not exists channel_type text not null default 'messages';
alter table public.chat_channels
  add column if not exists allowed_posters uuid[] not null default '{}';

alter table public.chat_channels
  drop constraint if exists chat_channels_type_check;
alter table public.chat_channels
  add constraint chat_channels_type_check check (channel_type in ('messages', 'announcements'));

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

-- ----------------------------------------------------------------------------
-- 10. ATTENDANCE_LOGS (Marcación de turno real: Check-in / Check-out)
-- ----------------------------------------------------------------------------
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
  auto_closed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.attendance_logs add column if not exists auto_closed boolean not null default false;

create index if not exists idx_attendance_company_date on public.attendance_logs(company_id, work_date desc);
create index if not exists idx_attendance_user_date on public.attendance_logs(user_id, work_date desc);

-- ----------------------------------------------------------------------------
-- 11. CONNECTION_LOGS (Registro de accesos y salida voluntaria)
-- ----------------------------------------------------------------------------
create table if not exists public.connection_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null default 'connection',
  details text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_connection_logs_company on public.connection_logs(company_id, created_at desc);
create index if not exists idx_connection_logs_user on public.connection_logs(user_id, created_at desc);

-- ============================================================================
-- HELPER FUNCTIONS & DEFAULT ROLE SEEDING (SECURITY DEFINER)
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

create or replace function public.get_my_role_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select role_id from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.is_company_owner(p_company_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.companies c
    where c.id = coalesce(p_company_id, public.get_my_company_id())
      and c.owner_id = auth.uid()
  );
$$;

create or replace function public.get_profile_rank_order(p_profile_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_owner_id uuid;
  v_role text;
  v_role_id uuid;
  v_rank integer;
begin
  if p_profile_id is null then
    return 0;
  end if;

  select p.company_id, p.role, p.role_id, c.owner_id,
         coalesce(cr.rank_order, cr.hierarchy_level)
  into v_company_id, v_role, v_role_id, v_owner_id, v_rank
  from public.profiles p
  left join public.companies c on c.id = p.company_id
  left join public.company_roles cr on cr.id = p.role_id
  where p.id = p_profile_id
  limit 1;

  if not found then
    return 0;
  end if;

  if v_owner_id is not null and v_owner_id = p_profile_id then
    return 1000000;
  end if;

  if v_rank is not null then
    return v_rank;
  end if;

  if v_role = 'gerente' then
    return 100;
  elsif v_role = 'jefe' then
    return 50;
  end if;
  return 10;
end;
$$;

create or replace function public.get_my_rank_order()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select public.get_profile_rank_order(auth.uid());
$$;

create or replace function public.get_my_hierarchy_level()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select public.get_profile_rank_order(auth.uid());
$$;

create or replace function public.has_permission(p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_role text;
  v_role_id uuid;
  v_perms jsonb;
  v_owner_id uuid;
begin
  if v_uid is null then
    return false;
  end if;

  select p.company_id, p.role, p.role_id, cr.permissions
  into v_company_id, v_role, v_role_id, v_perms
  from public.profiles p
  left join public.company_roles cr on cr.id = p.role_id
  where p.id = v_uid
  limit 1;

  if not found or v_company_id is null then
    return false;
  end if;

  select owner_id into v_owner_id from public.companies where id = v_company_id;
  if v_owner_id = v_uid then
    return true;
  end if;

  if p_key = 'delegate_gerencia' then
    return coalesce((v_perms ->> 'delegate_gerencia')::boolean, false);
  end if;

  if v_perms is not null and v_perms ? p_key then
    return coalesce((v_perms ->> p_key)::boolean, false);
  end if;

  if p_key = 'assign_roles' then
    return v_role = 'gerente';
  end if;

  if v_role = 'gerente' then
    return p_key <> 'delegate_gerencia';
  elsif v_role = 'jefe' then
    return p_key in ('manage_team', 'manage_objectives', 'assign_tasks', 'approve_tasks', 'manage_channels', 'view_activity');
  end if;

  return false;
end;
$$;

create or replace function public.can_actor_control_role(
  p_target_role_id uuid,
  p_for_assign boolean default false
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_actor_role_id uuid;
  v_actor_base text;
  v_actor_rank integer;
  v_actor_scope uuid[];
  v_target record;
begin
  if v_uid is null or p_target_role_id is null then
    return false;
  end if;

  select p.company_id, p.role_id, cr.base_type, cr.manageable_role_ids
  into v_company_id, v_actor_role_id, v_actor_base, v_actor_scope
  from public.profiles p
  left join public.company_roles cr on cr.id = p.role_id
  where p.id = v_uid
  limit 1;

  if not found or v_company_id is null then
    return false;
  end if;

  select id, company_id, base_type, coalesce(rank_order, hierarchy_level) as target_rank
  into v_target
  from public.company_roles
  where id = p_target_role_id
  limit 1;

  if not found or v_target.company_id <> v_company_id then
    return false;
  end if;

  if public.is_company_owner(v_company_id) then
    return true;
  end if;

  if p_for_assign and v_target.base_type = 'gerente' and public.has_permission('delegate_gerencia') then
    return true;
  end if;

  v_actor_rank := public.get_my_rank_order();
  if v_target.target_rank >= v_actor_rank then
    return false;
  end if;

  if v_actor_role_id is null then
    return v_target.base_type <> 'gerente';
  end if;

  if coalesce(array_length(v_actor_scope, 1), 0) > 0 then
    return v_target.id = any(v_actor_scope);
  end if;

  if v_actor_base = 'gerente' then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.can_manage_target_profile(p_target_profile_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_company uuid;
  v_target record;
  v_owner_id uuid;
begin
  if v_uid is null or p_target_profile_id is null then
    return false;
  end if;

  v_my_company := public.get_my_company_id();
  if v_my_company is null then
    return false;
  end if;

  select id, company_id, role_id
  into v_target
  from public.profiles
  where id = p_target_profile_id
  limit 1;

  if not found or v_target.company_id <> v_my_company then
    return false;
  end if;

  select owner_id into v_owner_id from public.companies where id = v_my_company;

  if v_owner_id = v_uid then
    return true;
  end if;

  if (v_owner_id is not null and v_target.id = v_owner_id) or v_target.id = v_uid then
    return false;
  end if;

  if public.get_my_rank_order() <= public.get_profile_rank_order(v_target.id) then
    return false;
  end if;

  if v_target.role_id is not null then
    return public.can_actor_control_role(v_target.role_id, false);
  end if;

  return true;
end;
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

create or replace function public.normalize_channel_name(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select trim(
    both '-' from
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            translate(
              lower(trim(coalesce(p_name, ''))),
              'áàâäãåéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ',
              'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc'
            ),
            '^#+', ''
          ),
          '[\s_]+', '-', 'g'
        ),
        '[^a-z0-9-]+', '', 'g'
      ),
      '-+', '-', 'g'
    )
  );
$$;

do $$
declare
  v_prev_tx text;
begin
  v_prev_tx := current_setting('stre.system_tx', true);
  perform set_config('stre.system_tx', '1', true);

  update public.chat_channels
  set
    name = coalesce(
      nullif(public.normalize_channel_name(name), ''),
      'canal-' || substr(id::text, 1, 8)
    ),
    channel_type = case
      when channel_type = 'announcements' then 'announcements'
      else 'messages'
    end,
    allowed_posters = coalesce(allowed_posters, '{}'::uuid[]);

  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end $$;

alter table public.chat_channels
  drop constraint if exists chat_channels_name_slug_check;
alter table public.chat_channels
  add constraint chat_channels_name_slug_check check (name ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

create or replace function public.can_post_in_channel(p_channel_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_company uuid := public.get_my_company_id();
  v_ch record;
  v_is_member boolean;
  v_is_global boolean;
begin
  if v_uid is null or p_channel_id is null or v_my_company is null then
    return false;
  end if;

  select id, company_id, created_by, channel_type, allowed_posters
  into v_ch
  from public.chat_channels
  where id = p_channel_id
  limit 1;

  if not found or v_ch.company_id <> v_my_company then
    return false;
  end if;

  if public.is_company_owner(v_ch.company_id) then
    return true;
  end if;

  v_is_member := public.is_channel_member(p_channel_id);
  v_is_global := public.has_permission('view_all_kpis');

  if coalesce(v_ch.channel_type, 'messages') = 'announcements' then
    if v_ch.created_by = v_uid then
      return true;
    end if;
    return (v_is_member or v_is_global)
       and v_uid = any(coalesce(v_ch.allowed_posters, '{}'::uuid[]));
  end if;

  return v_ch.created_by = v_uid or v_is_member or v_is_global;
end;
$$;

create or replace function public.can_approve_task(
  p_company_id uuid,
  p_assigned_to uuid,
  p_department_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_company uuid := public.get_my_company_id();
  v_owner_id uuid;
  v_my_rank integer;
  v_assignee record;
  v_assignee_rank integer := 0;
begin
  if v_uid is null or p_company_id is null or v_my_company is null or p_company_id <> v_my_company then
    return false;
  end if;

  -- Excepción única en la cima: el creador de la empresa (owner_id)
  if public.is_company_owner(p_company_id) then
    return true;
  end if;

  if not public.has_permission('approve_tasks') then
    return false;
  end if;

  -- Prohibición estricta de auto-aprobación (Operario, Jefe o Gerente subordinado)
  if p_assigned_to is not null and p_assigned_to = v_uid then
    return false;
  end if;

  select owner_id into v_owner_id from public.companies where id = p_company_id;
  v_my_rank := public.get_my_rank_order();

  if p_assigned_to is not null then
    select id, company_id, role_id, reports_to
    into v_assignee
    from public.profiles
    where id = p_assigned_to
    limit 1;

    if found then
      if v_assignee.company_id <> p_company_id then
        return false;
      end if;

      if v_owner_id is not null and v_assignee.id = v_owner_id then
        return false;
      end if;

      v_assignee_rank := public.get_profile_rank_order(v_assignee.id);
      -- Regla estricta ascendente: solo un rango estrictamente superior puede aprobar
      if v_my_rank <= v_assignee_rank then
        return false;
      end if;

      if not public.has_permission('view_all_kpis')
         and v_assignee.role_id is not null
         and v_assignee.reports_to is distinct from v_uid
         and not public.can_actor_control_role(v_assignee.role_id, false)
      then
        return false;
      end if;
    elsif v_my_rank <= 10 then
      return false;
    end if;
  end if;

  if public.has_permission('view_all_kpis')
     or public.has_permission('manage_company')
     or v_my_rank >= 100
  then
    return true;
  end if;

  if p_department_id is not null and p_department_id = public.get_my_department_id() then
    return true;
  end if;

  if p_assigned_to is not null and v_assignee.id is not null then
    if v_assignee.reports_to = v_uid or v_my_rank > v_assignee_rank then
      return true;
    end if;
  end if;

  return false;
end;
$$;

-- Semilla automática de roles predeterminados + Trigger AFTER INSERT ON companies
create or replace function public.seed_default_company_roles(
  p_company_id uuid,
  p_owner_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gerente_role_id uuid;
  v_operario_role_id uuid;
  v_prev_tx text;
begin
  if p_company_id is null then
    return;
  end if;

  v_prev_tx := current_setting('stre.system_tx', true);
  perform set_config('stre.system_tx', '1', true);

  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'operario'
  ) then
    insert into public.company_roles (
      company_id, name, base_type, is_default, hierarchy_level, rank_order, manageable_role_ids, permissions
    )
    values (
      p_company_id,
      'Operario',
      'operario',
      true,
      10,
      10,
      '{}',
      '{
        "manage_company": false,
        "manage_roles": false,
        "delegate_gerencia": false,
        "manage_team": false,
        "assign_roles": false,
        "manage_objectives": false,
        "assign_tasks": false,
        "approve_tasks": false,
        "manage_channels": false,
        "view_all_kpis": false,
        "view_activity": false
      }'::jsonb
    );
  end if;

  select id into v_operario_role_id
  from public.company_roles
  where company_id = p_company_id and base_type = 'operario'
  order by is_default desc, created_at asc
  limit 1;

  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'jefe'
  ) then
    insert into public.company_roles (
      company_id, name, base_type, is_default, hierarchy_level, rank_order, manageable_role_ids, permissions
    )
    values (
      p_company_id,
      'Jefe',
      'jefe',
      true,
      50,
      50,
      case when v_operario_role_id is not null then array[v_operario_role_id] else '{}'::uuid[] end,
      '{
        "manage_company": false,
        "manage_roles": false,
        "delegate_gerencia": false,
        "manage_team": true,
        "assign_roles": false,
        "manage_objectives": true,
        "assign_tasks": true,
        "approve_tasks": true,
        "manage_channels": true,
        "view_all_kpis": false,
        "view_activity": true
      }'::jsonb
    );
  end if;

  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'gerente'
  ) then
    insert into public.company_roles (
      company_id, name, base_type, is_default, hierarchy_level, rank_order, manageable_role_ids, permissions
    )
    values (
      p_company_id,
      'Gerente',
      'gerente',
      true,
      100,
      100,
      '{}',
      '{
        "manage_company": true,
        "manage_roles": true,
        "delegate_gerencia": false,
        "manage_team": true,
        "assign_roles": true,
        "manage_objectives": true,
        "assign_tasks": true,
        "approve_tasks": true,
        "manage_channels": true,
        "view_all_kpis": true,
        "view_activity": true
      }'::jsonb
    );
  end if;

  if p_owner_id is not null then
    select id into v_gerente_role_id
    from public.company_roles
    where company_id = p_company_id and base_type = 'gerente'
    order by is_default desc, created_at asc
    limit 1;

    if v_gerente_role_id is not null and exists (
      select 1 from public.profiles
      where id = p_owner_id and company_id = p_company_id
    ) then
      update public.profiles
      set role_id = v_gerente_role_id,
          role = 'gerente'
      where id = p_owner_id
        and company_id = p_company_id
        and (role_id is distinct from v_gerente_role_id or role is distinct from 'gerente');
    end if;
  end if;

  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end;
$$;

create or replace function public.reorder_company_roles(
  p_company_id uuid,
  p_ordered_role_ids uuid[]
)
returns setof public.company_roles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_owner boolean;
  v_actor_rank integer;
  v_existing_ids uuid[];
  v_locked_prefix uuid[];
  v_editable_ids uuid[];
  v_total integer;
  v_idx integer;
  v_role_id uuid;
  v_top_cap integer;
  v_bottom_floor integer;
  v_span integer;
  v_new_rank integer;
  v_prev_tx text;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  if public.get_my_company_id() <> p_company_id then
    raise exception 'No perteneces a esta empresa.';
  end if;

  v_is_owner := public.is_company_owner(p_company_id);
  if not v_is_owner and not public.has_permission('manage_roles') then
    raise exception 'Permiso insuficiente para reordenar roles.';
  end if;

  v_actor_rank := public.get_my_rank_order();

  select array_agg(id order by rank_order desc, is_default desc, name asc)
  into v_existing_ids
  from public.company_roles
  where company_id = p_company_id;

  if v_existing_ids is null or array_length(v_existing_ids, 1) is null then
    return;
  end if;

  if array_length(p_ordered_role_ids, 1) is distinct from array_length(v_existing_ids, 1) then
    raise exception 'Debes incluir todos los roles de la empresa al reordenar.';
  end if;

  if exists (
    select 1 from unnest(v_existing_ids) e where not (e = any(p_ordered_role_ids))
  ) or exists (
    select 1 from unnest(p_ordered_role_ids) o where not (o = any(v_existing_ids))
  ) then
    raise exception 'Lista de roles inválida para esta organización.';
  end if;

  if not v_is_owner then
    select array_agg(id order by rank_order desc, is_default desc, name asc)
    into v_locked_prefix
    from public.company_roles
    where company_id = p_company_id
      and rank_order >= v_actor_rank;

    if v_locked_prefix is not null and array_length(v_locked_prefix, 1) > 0 then
      for v_idx in 1..array_length(v_locked_prefix, 1) loop
        if p_ordered_role_ids[v_idx] is distinct from v_locked_prefix[v_idx] then
          raise exception 'No puedes mover roles cuyo rango sea igual o superior al tuyo.';
        end if;
      end loop;
      v_editable_ids := p_ordered_role_ids[(array_length(v_locked_prefix, 1) + 1):array_length(p_ordered_role_ids, 1)];
    else
      v_editable_ids := p_ordered_role_ids;
    end if;
    v_top_cap := least(99, greatest(1, v_actor_rank - 1));
  else
    v_editable_ids := p_ordered_role_ids;
    v_top_cap := 100;
  end if;

  v_total := coalesce(array_length(v_editable_ids, 1), 0);
  if v_total > 0 then
    v_bottom_floor := case when v_total > 10 then 1 else 10 end;
    v_span := greatest(v_total - 1, 1);

    v_prev_tx := current_setting('stre.system_tx', true);
    perform set_config('stre.system_tx', '1', true);

    for v_idx in 1..v_total loop
      v_role_id := v_editable_ids[v_idx];
      if v_total = 1 then
        v_new_rank := v_top_cap;
      else
        v_new_rank := greatest(
          1,
          least(
            v_top_cap - (v_idx - 1),
            round(v_top_cap - ((v_top_cap - v_bottom_floor)::numeric * (v_idx - 1)::numeric / v_span::numeric))::integer
          )
        );
      end if;

      update public.company_roles
      set rank_order = v_new_rank,
          hierarchy_level = least(100, greatest(0, v_new_rank))
      where id = v_role_id
        and company_id = p_company_id;
    end loop;

    update public.company_roles parent_r
    set manageable_role_ids = coalesce(
      (
        select array_agg(child_id)
        from unnest(parent_r.manageable_role_ids) as child_id
        join public.company_roles child_r on child_r.id = child_id and child_r.company_id = p_company_id
        where child_r.rank_order < parent_r.rank_order
      ),
      '{}'::uuid[]
    )
    where parent_r.company_id = p_company_id
      and coalesce(array_length(parent_r.manageable_role_ids, 1), 0) > 0;

    perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
  end if;

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
  values (p_company_id, v_uid, 'Jerarquía de roles reordenada', 'company_role', null);

  return query
    select *
    from public.company_roles
    where company_id = p_company_id
    order by rank_order desc, is_default desc, name asc;
end;
$$;

create or replace function public.trg_on_company_insert_seed_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_default_company_roles(new.id, new.owner_id);
  return new;
end;
$$;

drop trigger if exists trg_companies_seed_default_roles on public.companies;
create trigger trg_companies_seed_default_roles
after insert on public.companies
for each row execute function public.trg_on_company_insert_seed_roles();

do $$
declare
  r record;
  v_prev_tx text;
begin
  for r in select id, owner_id from public.companies loop
    perform public.seed_default_company_roles(r.id, r.owner_id);
  end loop;

  v_prev_tx := current_setting('stre.system_tx', true);
  perform set_config('stre.system_tx', '1', true);
  update public.company_roles
  set rank_order = case
    when base_type = 'gerente' and hierarchy_level = 100 then 100
    when base_type = 'jefe' and hierarchy_level = 50 then 50
    else greatest(0, hierarchy_level)
  end
  where rank_order is null
     or (rank_order = 10 and hierarchy_level <> 10);

  update public.company_roles
  set permissions = jsonb_build_object(
    'manage_company', coalesce((permissions ->> 'manage_company')::boolean, base_type = 'gerente'),
    'manage_roles', coalesce((permissions ->> 'manage_roles')::boolean, base_type = 'gerente'),
    'delegate_gerencia', coalesce((permissions ->> 'delegate_gerencia')::boolean, false),
    'manage_team', coalesce((permissions ->> 'manage_team')::boolean, base_type in ('gerente', 'jefe')),
    'assign_roles', coalesce((permissions ->> 'assign_roles')::boolean, base_type = 'gerente'),
    'manage_objectives', coalesce((permissions ->> 'manage_objectives')::boolean, base_type in ('gerente', 'jefe')),
    'assign_tasks', coalesce((permissions ->> 'assign_tasks')::boolean, base_type in ('gerente', 'jefe')),
    'approve_tasks', coalesce((permissions ->> 'approve_tasks')::boolean, base_type in ('gerente', 'jefe')),
    'manage_channels', coalesce((permissions ->> 'manage_channels')::boolean, base_type in ('gerente', 'jefe')),
    'view_all_kpis', coalesce((permissions ->> 'view_all_kpis')::boolean, base_type = 'gerente'),
    'view_activity', coalesce((permissions ->> 'view_activity')::boolean, base_type in ('gerente', 'jefe'))
  );

  update public.company_roles cr
  set manageable_role_ids = coalesce(
    (
      select array_agg(low.id order by low.rank_order desc)
      from public.company_roles low
      where low.company_id = cr.company_id
        and low.rank_order < cr.rank_order
    ),
    '{}'::uuid[]
  )
  where cr.base_type = 'jefe'
    and coalesce(array_length(cr.manageable_role_ids, 1), 0) = 0;

  update public.profiles p
  set role_id = cr.id
  from public.company_roles cr
  where p.company_id is not null
    and p.role_id is null
    and cr.company_id = p.company_id
    and cr.base_type = p.role;
  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end $$;

-- ============================================================================
-- ONBOARDING RPCs, LEAVE_COMPANY Y DELETE_COMPANY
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
  v_gerente_role_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  if exists (select 1 from public.profiles where id = v_uid and company_id is not null) then
    raise exception 'El usuario ya pertenece a una empresa registrada.';
  end if;

  perform set_config('stre.system_tx', '1', true);

  insert into public.companies (name, sector, mission, vision, owner_id)
  values (
    trim(p_company_name),
    coalesce(nullif(trim(p_sector), ''), 'Operaciones y Servicios'),
    coalesce(trim(p_mission), ''),
    coalesce(trim(p_vision), ''),
    v_uid
  )
  returning id into v_company_id;

  select id into v_gerente_role_id
  from public.company_roles
  where company_id = v_company_id
    and base_type = 'gerente'
  order by is_default desc, created_at asc
  limit 1;

  insert into public.departments (company_id, name, description)
  values (
    v_company_id,
    coalesce(nullif(trim(p_department_name), ''), 'Dirección General'),
    'Área principal creada durante la configuración inicial.'
  )
  returning id into v_dept_id;

  insert into public.profiles (
    id, company_id, department_id, full_name, job_title, role, role_id, responsibilities, is_active
  )
  values (
    v_uid,
    v_company_id,
    v_dept_id,
    trim(p_full_name),
    coalesce(nullif(trim(p_job_title), ''), 'Gerente General'),
    'gerente',
    v_gerente_role_id,
    array[
      'Definir visión y metas corporativas de la empresa.',
      'Aprobar estructura organizacional, canales y entregas críticas.'
    ],
    true
  )
  on conflict (id) do update
  set company_id = excluded.company_id,
      department_id = excluded.department_id,
      full_name = excluded.full_name,
      job_title = excluded.job_title,
      role = excluded.role,
      role_id = excluded.role_id,
      reports_to = null,
      employee_code = '',
      responsibilities = excluded.responsibilities,
      manager_notes = '',
      is_active = true;

  -- Canal inicial #general para Gerencia (el gerente añade participantes luego)
  insert into public.chat_channels (company_id, department_id, name, description, channel_type, created_by)
  values (
    v_company_id,
    null,
    'general',
    'Canal principal de coordinación ejecutiva y anuncios operativos.',
    'messages',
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
  v_role_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'Código de empresa no encontrado.';
  end if;

  if exists (select 1 from public.profiles where id = v_uid and company_id is not null) then
    raise exception 'El usuario ya tiene un perfil activo.';
  end if;

  perform set_config('stre.system_tx', '1', true);

  if p_role not in ('jefe', 'operario') then
    p_role := 'operario';
  end if;

  perform public.seed_default_company_roles(p_company_id, null);

  select id into v_role_id
  from public.company_roles
  where company_id = p_company_id
    and base_type = p_role
  order by is_default desc, created_at asc
  limit 1;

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

  insert into public.profiles (id, company_id, department_id, full_name, job_title, role, role_id, is_active)
  values (
    v_uid,
    p_company_id,
    v_dept_id,
    trim(p_full_name),
    case
      when lower(coalesce(nullif(trim(p_job_title), ''), '')) in ('', 'gerente general', 'colaborador') then
        case when p_role = 'jefe' then 'Jefe' else 'Operario' end
      else trim(p_job_title)
    end,
    p_role,
    v_role_id,
    true
  )
  on conflict (id) do update
  set company_id = excluded.company_id,
      department_id = excluded.department_id,
      full_name = excluded.full_name,
      job_title = excluded.job_title,
      role = excluded.role,
      role_id = excluded.role_id,
      reports_to = null,
      employee_code = '',
      responsibilities = '{}',
      manager_notes = '',
      is_active = true;

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
  values (p_company_id, v_uid, 'Usuario incorporado a la empresa (' || p_role || ')', 'profile', v_uid);

  return p_company_id;
end;
$$;

create or replace function public.leave_company()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_role text;
  v_name text;
  v_other_managers integer;
  v_next_owner_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  select company_id, role, full_name
  into v_company_id, v_role, v_name
  from public.profiles
  where id = v_uid;

  if not found or v_company_id is null then
    raise exception 'No perteneces actualmente a ninguna empresa.';
  end if;

  if v_role = 'gerente' then
    select count(*)
    into v_other_managers
    from public.profiles
    where company_id = v_company_id
      and role = 'gerente'
      and coalesce(is_active, true) = true
      and id <> v_uid;

    if v_other_managers < 1 then
      raise exception 'Debes transferir el rol de Gerente a otro miembro antes de salir de la empresa';
    end if;
  end if;

  perform set_config('stre.system_tx', '1', true);

  if exists (select 1 from public.companies where id = v_company_id and owner_id = v_uid) then
    select id into v_next_owner_id
    from public.profiles
    where company_id = v_company_id
      and role = 'gerente'
      and coalesce(is_active, true) = true
      and id <> v_uid
    order by created_at asc
    limit 1;

    update public.companies
    set owner_id = v_next_owner_id
    where id = v_company_id;
  end if;

  update public.tasks
  set assigned_to = null,
      status = 'pendiente',
      submitted_for_validation_at = null
  where company_id = v_company_id
    and assigned_to = v_uid
    and status <> 'completado';

  update public.profiles
  set reports_to = null
  where company_id = v_company_id
    and reports_to = v_uid;

  delete from public.chat_channel_members ccm
  using public.chat_channels cc
  where ccm.channel_id = cc.id
    and cc.company_id = v_company_id
    and ccm.user_id = v_uid;

  insert into public.connection_logs (company_id, user_id, event_type, details)
  values (
    v_company_id,
    v_uid,
    'leave_company',
    coalesce(v_name, 'Usuario') || ' salió voluntariamente de la empresa.'
  );

  insert into public.audit_logs (company_id, user_id, action, entity_type, entity_id)
  values (
    v_company_id,
    v_uid,
    'Salida voluntaria de la empresa: ' || coalesce(v_name, 'Usuario'),
    'profile',
    v_uid
  );

  update public.profiles
  set company_id = null,
      department_id = null,
      role_id = null,
      reports_to = null,
      is_active = false
  where id = v_uid;
end;
$$;

create or replace function public.delete_company(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner_id uuid;
begin
  if v_uid is null then
    raise exception 'Usuario no autenticado.';
  end if;

  select owner_id
  into v_owner_id
  from public.companies
  where id = p_company_id;

  if not found then
    raise exception 'La empresa no existe.';
  end if;

  if v_owner_id is distinct from v_uid then
    raise exception 'No autorizado: solo el creador de la empresa puede eliminarla permanentemente.';
  end if;

  perform set_config('stre.system_tx', '1', true);

  update public.profiles
  set company_id = null,
      department_id = null,
      role_id = null,
      reports_to = null,
      is_active = false
  where company_id = p_company_id;

  delete from public.task_evidences
  where task_id in (select id from public.tasks where company_id = p_company_id);

  delete from public.task_checklists
  where task_id in (select id from public.tasks where company_id = p_company_id);

  delete from public.task_comments
  where task_id in (select id from public.tasks where company_id = p_company_id);

  delete from public.tasks where company_id = p_company_id;
  delete from public.objectives where company_id = p_company_id;

  delete from public.chat_messages
  where channel_id in (select id from public.chat_channels where company_id = p_company_id);

  delete from public.chat_channel_members
  where channel_id in (select id from public.chat_channels where company_id = p_company_id);

  delete from public.chat_channels where company_id = p_company_id;
  delete from public.attendance_logs where company_id = p_company_id;
  delete from public.connection_logs where company_id = p_company_id;
  delete from public.audit_logs where company_id = p_company_id;
  delete from public.departments where company_id = p_company_id;
  delete from public.company_roles where company_id = p_company_id;
  delete from public.companies where id = p_company_id;
end;
$$;

-- Privilegios explícitos para el rol authenticated (RLS controla el aislamiento real)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.companies,
  public.departments,
  public.company_roles,
  public.profiles,
  public.objectives,
  public.tasks,
  public.task_checklists,
  public.task_evidences,
  public.task_comments,
  public.chat_channels,
  public.chat_channel_members,
  public.chat_messages,
  public.audit_logs,
  public.attendance_logs,
  public.connection_logs
to authenticated;
grant execute on function public.get_my_company_id() to authenticated;
grant execute on function public.get_my_role() to authenticated;
grant execute on function public.get_my_role_id() to authenticated;
grant execute on function public.get_my_hierarchy_level() to authenticated;
grant execute on function public.is_company_owner(uuid) to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.get_my_department_id() to authenticated;
grant execute on function public.is_channel_member(uuid) to authenticated;
grant execute on function public.get_channel_company_id(uuid) to authenticated;
grant execute on function public.normalize_channel_name(text) to authenticated;
grant execute on function public.can_post_in_channel(uuid) to authenticated;
grant execute on function public.can_approve_task(uuid, uuid, uuid) to authenticated;
grant execute on function public.bootstrap_company(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.join_company_as_member(uuid, text, text, text, text) to authenticated;
grant execute on function public.leave_company() to authenticated;
grant execute on function public.delete_company(uuid) to authenticated;
revoke all on function public.seed_default_company_roles(uuid, uuid) from public, authenticated;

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

-- Blindaje DB: normalización y gobernanza de canales Mensajes vs Anuncios
create or replace function public.trg_normalize_chat_channel_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text;
begin
  v_clean := public.normalize_channel_name(new.name);
  if v_clean is null or v_clean = '' then
    raise exception 'El nombre del canal debe contener letras o números (a-z, 0-9, -).';
  end if;

  new.name := v_clean;
  new.channel_type := case
    when new.channel_type = 'announcements' then 'announcements'
    else 'messages'
  end;
  new.allowed_posters := coalesce(new.allowed_posters, '{}'::uuid[]);

  if tg_op = 'UPDATE'
     and auth.uid() is not null
     and not (current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated')
  then
    if new.created_by is distinct from old.created_by and not public.is_company_owner(new.company_id) then
      raise exception 'Solo el propietario de la empresa puede cambiar el creador del canal.';
    end if;

    if (new.allowed_posters is distinct from old.allowed_posters
        or new.channel_type is distinct from old.channel_type)
       and not public.is_company_owner(new.company_id)
       and old.created_by is distinct from auth.uid()
    then
      raise exception 'Solo el creador del canal o el propietario de la empresa pueden cambiar el tipo o quién publica anuncios.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_chat_channels_govern_row on public.chat_channels;
create trigger trg_chat_channels_govern_row
before insert or update on public.chat_channels
for each row execute function public.trg_normalize_chat_channel_row();

create or replace function public.trg_cleanup_channel_allowed_posters()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_tx text;
begin
  v_prev_tx := current_setting('stre.system_tx', true);
  perform set_config('stre.system_tx', '1', true);

  update public.chat_channels
  set allowed_posters = array_remove(allowed_posters, old.user_id)
  where id = old.channel_id
    and old.user_id = any(allowed_posters);

  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
  return old;
end;
$$;

drop trigger if exists trg_chat_channel_members_cleanup_posters on public.chat_channel_members;
create trigger trg_chat_channel_members_cleanup_posters
after delete on public.chat_channel_members
for each row execute function public.trg_cleanup_channel_allowed_posters();

-- Blindaje DB: tareas, checklists y asistencia según permisos dinámicos y jerarquía estricta
create or replace function public.trg_enforce_operario_task_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evidence_count integer;
  v_pending_checklist integer;
  v_can_approve boolean;
begin
  if auth.uid() is not null
     and not public.has_permission('assign_tasks')
     and not public.has_permission('approve_tasks')
  then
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
      raise exception 'Tu rol solo permite actualizar el estado de ejecución de tus tareas asignadas.';
    end if;
  end if;

  if auth.uid() is not null then
    v_can_approve :=
      public.can_approve_task(new.company_id, old.assigned_to, old.department_id)
      and public.can_approve_task(new.company_id, new.assigned_to, new.department_id);

    if new.status = 'completado'
       and (old.status <> 'completado' or new.approved_by is distinct from old.approved_by)
       and not v_can_approve
    then
      if old.assigned_to = auth.uid() or new.assigned_to = auth.uid() then
        raise exception 'No puedes auto-aprobar tu propia tarea. Envíala a validación para que la apruebe un superior jerárquico.';
      end if;
      raise exception 'Pendiente de validación por un superior jerárquico de mayor rango con permiso de aprobación.';
    end if;

    if coalesce(new.rejection_count, 0) > coalesce(old.rejection_count, 0) and not v_can_approve then
      raise exception 'Solo un superior jerárquico autorizado puede observar y devolver esta tarea.';
    end if;

    if not v_can_approve and new.status = 'en_validacion' and old.status <> 'en_validacion' then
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

create or replace function public.trg_enforce_operario_checklist_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.has_permission('assign_tasks')
     and not public.has_permission('approve_tasks')
  then
    if new.title is distinct from old.title
      or new.is_required is distinct from old.is_required
      or new.position is distinct from old.position
      or new.task_id is distinct from old.task_id
    then
      raise exception 'Tu rol solo permite marcar o desmarcar el cumplimiento de los pasos del checklist.';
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

create or replace function public.trg_enforce_operario_attendance_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.has_permission('manage_team')
     and not public.has_permission('view_all_kpis')
  then
    if new.company_id is distinct from old.company_id
      or new.user_id is distinct from old.user_id
      or new.work_date is distinct from old.work_date
      or new.check_in_at is distinct from old.check_in_at
      or new.scheduled_start is distinct from old.scheduled_start
      or new.scheduled_end is distinct from old.scheduled_end
      or new.late_minutes is distinct from old.late_minutes
    then
      raise exception 'Solo puedes registrar la hora de salida y notas de tu propia jornada.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_attendance_logs_enforce_operario on public.attendance_logs;
create trigger trg_attendance_logs_enforce_operario
before update on public.attendance_logs
for each row execute function public.trg_enforce_operario_attendance_rules();

create or replace function public.trg_protect_company_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fallback_role_id uuid;
  v_prev_tx text;
  v_is_owner boolean;
  v_actor_rank integer;
  v_key text;
  v_keys text[] := array[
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
    'view_activity'
  ];
  v_bad_target uuid;
  v_target_company uuid;
begin
  if current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  v_target_company := coalesce(new.company_id, old.company_id);
  v_is_owner := public.is_company_owner(v_target_company);
  v_actor_rank := public.get_my_rank_order();

  if tg_op = 'DELETE' then
    if old.is_default = true then
      raise exception 'Los roles predeterminados (Gerente, Jefe, Operario) no pueden eliminarse.';
    end if;

    if auth.uid() is not null and not v_is_owner then
      if not public.has_permission('manage_roles') or coalesce(old.rank_order, old.hierarchy_level) >= v_actor_rank then
        raise exception 'No tienes autoridad jerárquica para eliminar este rol.';
      end if;
    end if;

    select id into v_fallback_role_id
    from public.company_roles
    where company_id = old.company_id
      and base_type = 'operario'
    order by is_default desc, created_at asc
    limit 1;

    v_prev_tx := current_setting('stre.system_tx', true);
    perform set_config('stre.system_tx', '1', true);
    update public.profiles
    set role_id = v_fallback_role_id,
        role = 'operario'
    where company_id = old.company_id
      and role_id = old.id;

    update public.company_roles
    set manageable_role_ids = array_remove(manageable_role_ids, old.id)
    where company_id = old.company_id
      and old.id = any(manageable_role_ids);
    perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);

    return old;
  end if;

  if tg_op = 'INSERT' then
    new.rank_order := greatest(0, coalesce(new.rank_order, new.hierarchy_level, 10));
    new.hierarchy_level := least(100, greatest(0, new.rank_order));
    new.manageable_role_ids := coalesce(new.manageable_role_ids, '{}'::uuid[]);
  else
    if new.rank_order is distinct from old.rank_order then
      new.rank_order := greatest(0, new.rank_order);
      new.hierarchy_level := least(100, greatest(0, new.rank_order));
    elsif new.hierarchy_level is distinct from old.hierarchy_level then
      new.hierarchy_level := least(100, greatest(0, new.hierarchy_level));
      new.rank_order := new.hierarchy_level;
    end if;
    new.manageable_role_ids := coalesce(new.manageable_role_ids, '{}'::uuid[]);

    if old.is_default = true then
      if new.base_type is distinct from old.base_type
        or new.is_default is distinct from old.is_default
      then
        raise exception 'No se puede modificar el tipo base ni el estado predeterminado de este rol.';
      end if;
    end if;
  end if;

  if auth.uid() is not null and not v_is_owner then
    if not public.has_permission('manage_roles') then
      raise exception 'Permiso insuficiente para administrar roles.';
    end if;

    if tg_op = 'UPDATE' and coalesce(old.rank_order, old.hierarchy_level) >= v_actor_rank then
      raise exception 'Este rol tiene una jerarquía igual o superior a la tuya.';
    end if;

    if new.rank_order >= v_actor_rank then
      raise exception 'No puedes asignar un rango igual o superior a tu propia jerarquía.';
    end if;

    foreach v_key in array v_keys loop
      if tg_op = 'INSERT' then
        if coalesce((new.permissions ->> v_key)::boolean, false) = true then
          if v_key = 'delegate_gerencia' then
            raise exception 'Solo el creador de la empresa puede habilitar el permiso delegate_gerencia.';
          end if;
          if not public.has_permission(v_key) then
            raise exception 'Regla anti-escalación: no puedes delegar el permiso % porque tu rol no lo posee.', v_key;
          end if;
        end if;
      else
        if coalesce((new.permissions ->> v_key)::boolean, false)
           is distinct from coalesce((old.permissions ->> v_key)::boolean, false)
        then
          if v_key = 'delegate_gerencia' then
            raise exception 'Solo el creador de la empresa puede habilitar o revocar delegate_gerencia.';
          end if;
          if not public.has_permission(v_key) then
            raise exception 'Regla anti-escalación: no puedes modificar el permiso % porque tu rol no lo posee.', v_key;
          end if;
        end if;
      end if;
    end loop;
  end if;

  if array_length(new.manageable_role_ids, 1) > 0 then
    select target_id into v_bad_target
    from unnest(new.manageable_role_ids) as target_id
    left join public.company_roles target_r
      on target_r.id = target_id and target_r.company_id = new.company_id
    where target_r.id is null
       or target_r.id = new.id
       or coalesce(target_r.rank_order, target_r.hierarchy_level) >= new.rank_order
       or (not v_is_owner and coalesce(target_r.rank_order, target_r.hierarchy_level) >= v_actor_rank)
    limit 1;

    if v_bad_target is not null then
      raise exception 'Los roles delegables en manageable_role_ids deben pertenecer a la empresa y tener rango estrictamente inferior.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_company_roles_protect on public.company_roles;
create trigger trg_company_roles_protect
before insert or update or delete on public.company_roles
for each row execute function public.trg_protect_company_roles();

create or replace function public.trg_profiles_sync_role_from_role_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base text;
  v_level integer;
  v_resolved_id uuid;
  v_role_name text;
  v_old_role_name text;
  v_clean_title text;
begin
  if new.company_id is null then
    new.role_id := null;
    return new;
  end if;

  if new.role_id is not null and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id) then
    select base_type, coalesce(rank_order, hierarchy_level), name
    into v_base, v_level, v_role_name
    from public.company_roles
    where id = new.role_id
      and company_id = new.company_id
    limit 1;

    if not found then
      raise exception 'El rol especificado no pertenece a esta empresa.';
    end if;

    if v_base in ('gerente', 'jefe', 'operario') then
      new.role := v_base;
    elsif v_level >= 80 then
      new.role := 'gerente';
    elsif v_level >= 40 then
      new.role := 'jefe';
    else
      new.role := 'operario';
    end if;
  elsif tg_op = 'INSERT' or new.role is distinct from old.role or new.role_id is null then
    select id, name
    into v_resolved_id, v_role_name
    from public.company_roles
    where company_id = new.company_id
      and base_type = new.role
    order by is_default desc, created_at asc
    limit 1;

    if v_resolved_id is not null then
      new.role_id := v_resolved_id;
    end if;
  end if;

  v_clean_title := lower(trim(coalesce(new.job_title, '')));

  if tg_op = 'INSERT' then
    if (new.role <> 'gerente' and v_clean_title in ('', 'gerente general', 'colaborador'))
       or (new.role = 'gerente' and v_clean_title = '')
    then
      new.job_title := coalesce(
        nullif(trim(v_role_name), ''),
        case
          when new.role = 'gerente' then 'Gerente General'
          when new.role = 'jefe' then 'Jefe'
          else 'Operario'
        end
      );
    end if;
  elsif tg_op = 'UPDATE' then
    if (new.role_id is distinct from old.role_id or new.role is distinct from old.role)
       and new.job_title is not distinct from old.job_title
    then
      if old.role_id is not null and old.role_id is distinct from new.role_id then
        select name into v_old_role_name
        from public.company_roles
        where id = old.role_id
        limit 1;
      end if;

      if v_clean_title in (
           '',
           'gerente general',
           'colaborador',
           'gerente',
           'jefe',
           'jefe de área',
           'jefe de area',
           'operario'
         )
         or (v_old_role_name is not null and v_clean_title = lower(trim(v_old_role_name)))
      then
        new.job_title := coalesce(
          nullif(trim(v_role_name), ''),
          case
            when new.role = 'gerente' then 'Gerente'
            when new.role = 'jefe' then 'Jefe'
            else 'Operario'
          end
        );
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_sync_role on public.profiles;
create trigger trg_profiles_sync_role
before insert or update on public.profiles
for each row execute function public.trg_profiles_sync_role_from_role_id();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ESTRICTO POR COMPANY_ID Y PERMISOS DINÁMICOS
-- ============================================================================

alter table public.companies enable row level security;
alter table public.departments enable row level security;
alter table public.company_roles enable row level security;
alter table public.profiles enable row level security;
alter table public.objectives enable row level security;
alter table public.tasks enable row level security;
alter table public.task_checklists enable row level security;
alter table public.task_evidences enable row level security;
alter table public.task_comments enable row level security;
alter table public.chat_channels enable row level security;
alter table public.chat_channel_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_logs enable row level security;
alter table public.attendance_logs enable row level security;
alter table public.connection_logs enable row level security;

-- COMPANIES
drop policy if exists "companies_select_own" on public.companies;
create policy "companies_select_own" on public.companies
  for select using (id = public.get_my_company_id());

drop policy if exists "companies_update_gerente" on public.companies;
create policy "companies_update_gerente" on public.companies
  for update using (id = public.get_my_company_id() and public.has_permission('manage_company'))
  with check (id = public.get_my_company_id() and public.has_permission('manage_company'));

-- COMPANY_ROLES
drop policy if exists "company_roles_select_company" on public.company_roles;
create policy "company_roles_select_company" on public.company_roles
  for select using (company_id = public.get_my_company_id());

drop policy if exists "company_roles_write_rbac" on public.company_roles;
create policy "company_roles_write_rbac" on public.company_roles
  for all using (
    company_id = public.get_my_company_id()
    and (public.is_company_owner(company_id) or public.has_permission('manage_roles'))
  )
  with check (
    company_id = public.get_my_company_id()
    and (public.is_company_owner(company_id) or public.has_permission('manage_roles'))
  );

-- DEPARTMENTS
drop policy if exists "departments_select_company" on public.departments;
create policy "departments_select_company" on public.departments
  for select using (company_id = public.get_my_company_id());

drop policy if exists "departments_write_gerente" on public.departments;
create policy "departments_write_gerente" on public.departments
  for all using (
    company_id = public.get_my_company_id()
    and (public.has_permission('manage_company') or public.has_permission('manage_team'))
  )
  with check (
    company_id = public.get_my_company_id()
    and (public.has_permission('manage_company') or public.has_permission('manage_team'))
  );

-- PROFILES (RLS + Blindaje de campos sensibles, roles y horarios)
drop policy if exists "profiles_select_company" on public.profiles;
create policy "profiles_select_company" on public.profiles
  for select using (company_id = public.get_my_company_id() or id = auth.uid());

drop policy if exists "profiles_insert_gerente" on public.profiles;
create policy "profiles_insert_gerente" on public.profiles
  for insert with check (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or (
        (public.has_permission('manage_team') or public.has_permission('manage_roles') or public.has_permission('assign_roles'))
        and (role_id is null or public.can_actor_control_role(role_id, true))
      )
    )
  );

drop policy if exists "profiles_update_gerente_or_self" on public.profiles;
drop policy if exists "profiles_update_rbac" on public.profiles;
create policy "profiles_update_rbac" on public.profiles
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('manage_roles')
      or public.has_permission('manage_team')
      or public.has_permission('assign_roles')
      or id = auth.uid()
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('manage_roles')
      or public.has_permission('manage_team')
      or public.has_permission('assign_roles')
      or (
        id = auth.uid()
        and role = public.get_my_role()
        and role_id is not distinct from public.get_my_role_id()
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
  v_uid uuid := auth.uid();
  v_company_owner_id uuid;
  v_target_role_id uuid;
  v_role_changed boolean;
  v_non_role_changed boolean;
begin
  if v_uid is null
     or (current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated')
  then
    return new;
  end if;

  if new.company_id is distinct from old.company_id then
    raise exception 'No está permitido mover perfiles entre empresas.';
  end if;

  select owner_id into v_company_owner_id
  from public.companies
  where id = old.company_id;

  if v_company_owner_id is not null and v_uid = v_company_owner_id then
    return new;
  end if;

  if v_company_owner_id is not null and old.id = v_company_owner_id then
    raise exception 'Nadie puede editar, degradar ni suspender al creador de la empresa.';
  end if;

  v_role_changed := (new.role is distinct from old.role or new.role_id is distinct from old.role_id);
  v_non_role_changed := (
    new.department_id is distinct from old.department_id
    or new.reports_to is distinct from old.reports_to
    or new.shift_start is distinct from old.shift_start
    or new.shift_end is distinct from old.shift_end
    or new.work_days is distinct from old.work_days
    or new.employee_code is distinct from old.employee_code
    or new.is_active is distinct from old.is_active
    or new.manager_notes is distinct from old.manager_notes
    or new.job_title is distinct from old.job_title
    or new.responsibilities is distinct from old.responsibilities
    or new.hire_date is distinct from old.hire_date
    or new.email is distinct from old.email
  );

  if new.id = v_uid then
    if v_role_changed then
      raise exception 'No puedes cambiar ni escalar tu propio rol.';
    end if;

    if public.has_permission('manage_roles') or public.has_permission('manage_team') then
      return new;
    end if;

    if v_non_role_changed then
      raise exception 'Solo puedes editar tus datos personales (nombre, teléfono, DNI, contacto de emergencia, habilidades y foto de perfil).';
    end if;
    return new;
  end if;

  if not public.can_manage_target_profile(old.id) then
    raise exception 'Este colaborador tiene una jerarquía igual o superior a la tuya o está fuera de tu alcance.';
  end if;

  if v_role_changed then
    if not (public.has_permission('assign_roles') or public.has_permission('manage_roles')) then
      raise exception 'Tu rol no tiene permiso para asignar o cambiar roles.';
    end if;

    v_target_role_id := new.role_id;
    if v_target_role_id is null or (new.role_id is not distinct from old.role_id and new.role is distinct from old.role) then
      select id into v_target_role_id
      from public.company_roles
      where company_id = old.company_id
        and base_type = new.role
      order by is_default desc, created_at asc
      limit 1;
    end if;

    if v_target_role_id is null or not public.can_actor_control_role(v_target_role_id, true) then
      raise exception 'No tienes autoridad jerárquica para otorgar el rol seleccionado.';
    end if;
  end if;

  if v_non_role_changed then
    if not (public.has_permission('manage_team') or public.has_permission('manage_roles')) then
      raise exception 'Permiso insuficiente para editar fichas u horarios de otros miembros.';
    end if;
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
    and id <> auth.uid()
    and (
      public.is_company_owner(company_id)
      or (
        (public.has_permission('manage_roles') or public.has_permission('manage_team'))
        and public.can_manage_target_profile(id)
      )
    )
  );

-- OBJECTIVES
drop policy if exists "objectives_select_company" on public.objectives;
create policy "objectives_select_company" on public.objectives
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or public.has_permission('manage_objectives')
      or department_id is null
      or department_id = public.get_my_department_id()
      or exists (
        select 1 from public.tasks t
        where t.objective_id = objectives.id and t.assigned_to = auth.uid()
      )
    )
  );

drop policy if exists "objectives_write_gerente" on public.objectives;
drop policy if exists "objectives_insert_jefe" on public.objectives;
drop policy if exists "objectives_update_jefe" on public.objectives;
drop policy if exists "objectives_insert_rbac" on public.objectives;
drop policy if exists "objectives_update_rbac" on public.objectives;
drop policy if exists "objectives_delete_rbac" on public.objectives;

create policy "objectives_insert_rbac" on public.objectives
  for insert with check (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_objectives')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
    )
  );

create policy "objectives_update_rbac" on public.objectives
  for update using (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_objectives')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_objectives')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
    )
  );

create policy "objectives_delete_rbac" on public.objectives
  for delete using (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_objectives')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
    )
  );

-- TASKS
drop policy if exists "tasks_select_rbac" on public.tasks;
create policy "tasks_select_rbac" on public.tasks
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or assigned_to = auth.uid()
      or (
        (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
        and (
          department_id = public.get_my_department_id()
          or exists (
            select 1 from public.profiles p
            where p.id = tasks.assigned_to
              and (
                p.reports_to = auth.uid()
                or public.get_profile_rank_order(p.id) < public.get_my_rank_order()
              )
          )
        )
      )
    )
  );

drop policy if exists "tasks_insert_rbac" on public.tasks;
create policy "tasks_insert_rbac" on public.tasks
  for insert with check (
    company_id = public.get_my_company_id()
    and public.has_permission('assign_tasks')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
      or department_id is null
    )
  );

drop policy if exists "tasks_update_rbac" on public.tasks;
create policy "tasks_update_rbac" on public.tasks
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or assigned_to = auth.uid()
      or (
        (assigned_to is null or public.get_profile_rank_order(assigned_to) < public.get_my_rank_order())
        and (
          public.has_permission('view_all_kpis')
          or (
            (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
            and (
              department_id = public.get_my_department_id()
              or exists (
                select 1 from public.profiles p
                where p.id = tasks.assigned_to
                  and (
                    p.reports_to = auth.uid()
                    or public.get_profile_rank_order(p.id) < public.get_my_rank_order()
                  )
              )
            )
          )
        )
      )
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      status <> 'completado'
      or public.can_approve_task(company_id, assigned_to, department_id)
    )
    and (
      public.is_company_owner(company_id)
      or (
        assigned_to = auth.uid()
        and status <> 'completado'
      )
      or (
        (assigned_to is null or public.get_profile_rank_order(assigned_to) < public.get_my_rank_order())
        and (
          public.has_permission('view_all_kpis')
          or (
            (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
            and (
              department_id = public.get_my_department_id()
              or exists (
                select 1 from public.profiles p
                where p.id = tasks.assigned_to
                  and (
                    p.reports_to = auth.uid()
                    or public.get_profile_rank_order(p.id) < public.get_my_rank_order()
                  )
              )
            )
          )
        )
      )
    )
  );

drop policy if exists "tasks_delete_rbac" on public.tasks;
create policy "tasks_delete_rbac" on public.tasks
  for delete using (
    company_id = public.get_my_company_id()
    and public.has_permission('assign_tasks')
    and (
      public.has_permission('view_all_kpis')
      or public.has_permission('manage_company')
      or department_id = public.get_my_department_id()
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

-- CHAT_CHANNELS
drop policy if exists "chat_channels_select_rbac" on public.chat_channels;
create policy "chat_channels_select_rbac" on public.chat_channels
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('view_all_kpis')
      or created_by = auth.uid()
      or public.is_channel_member(id)
    )
  );

drop policy if exists "chat_channels_insert_manager" on public.chat_channels;
create policy "chat_channels_insert_manager" on public.chat_channels
  for insert with check (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('manage_channels')
    )
    and created_by = auth.uid()
  );

drop policy if exists "chat_channels_update_manager" on public.chat_channels;
create policy "chat_channels_update_manager" on public.chat_channels
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or created_by = auth.uid()
      or (
        public.has_permission('manage_channels')
        and (
          public.has_permission('view_all_kpis')
          or public.is_channel_member(id)
        )
      )
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('manage_channels')
      or created_by = auth.uid()
    )
  );

drop policy if exists "chat_channels_delete_manager" on public.chat_channels;
create policy "chat_channels_delete_manager" on public.chat_channels
  for delete using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or (
        public.has_permission('manage_channels')
        and (
          public.has_permission('view_all_kpis')
          or created_by = auth.uid()
        )
      )
    )
  );

-- CHAT_CHANNEL_MEMBERS
drop policy if exists "chat_members_select_rbac" on public.chat_channel_members;
create policy "chat_members_select_rbac" on public.chat_channel_members
  for select using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.has_permission('view_all_kpis')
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
    and (
      public.is_company_owner(public.get_channel_company_id(channel_id))
      or (
        public.has_permission('manage_channels')
        and (
          public.has_permission('view_all_kpis')
          or public.is_channel_member(channel_id)
          or exists (
            select 1 from public.chat_channels c
            where c.id = channel_id and c.created_by = auth.uid()
          )
        )
      )
    )
  );

drop policy if exists "chat_members_delete_manager" on public.chat_channel_members;
create policy "chat_members_delete_manager" on public.chat_channel_members
  for delete using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.has_permission('manage_channels')
    )
    and (
      user_id = auth.uid()
      or public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.get_profile_rank_order(user_id) < public.get_my_rank_order()
    )
    and (
      public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.has_permission('view_all_kpis')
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
      public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.has_permission('view_all_kpis')
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );

drop policy if exists "chat_messages_insert_rbac" on public.chat_messages;
create policy "chat_messages_insert_rbac" on public.chat_messages
  for insert with check (
    sender_id = auth.uid()
    and public.can_post_in_channel(channel_id)
  );

-- AUDIT_LOGS
drop policy if exists "audit_logs_select_company" on public.audit_logs;
create policy "audit_logs_select_company" on public.audit_logs
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('view_activity')
    )
  );

drop policy if exists "audit_logs_insert_company" on public.audit_logs;
create policy "audit_logs_insert_company" on public.audit_logs
  for insert with check (company_id = public.get_my_company_id() and user_id = auth.uid());

-- TASK_CHECKLISTS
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
    (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
        and (
          public.has_permission('view_all_kpis')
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
          public.has_permission('view_all_kpis')
          or t.assigned_to = auth.uid()
          or (
            (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
            and (
              t.department_id = public.get_my_department_id()
              or exists (
                select 1 from public.profiles p
                where p.id = t.assigned_to and p.reports_to = auth.uid()
              )
            )
          )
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
    (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.company_id = public.get_my_company_id()
        and (
          public.has_permission('view_all_kpis')
          or t.department_id = public.get_my_department_id()
          or t.assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            where p.id = t.assigned_to and p.reports_to = auth.uid()
          )
        )
    )
  );

-- ATTENDANCE_LOGS
drop policy if exists "attendance_logs_select_rbac" on public.attendance_logs;
create policy "attendance_logs_select_rbac" on public.attendance_logs
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or user_id = auth.uid()
      or (
        public.has_permission('manage_team')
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
      or public.has_permission('view_all_kpis')
      or (
        public.has_permission('manage_team')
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
      or public.has_permission('view_all_kpis')
      or (
        public.has_permission('manage_team')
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

-- CONNECTION_LOGS RLS
drop policy if exists "connection_logs_select_rbac" on public.connection_logs;
create policy "connection_logs_select_rbac" on public.connection_logs
  for select using (
    user_id = auth.uid()
    or (company_id is not null and company_id = public.get_my_company_id())
  );

drop policy if exists "connection_logs_insert_own" on public.connection_logs;
create policy "connection_logs_insert_own" on public.connection_logs
  for insert with check (
    user_id = auth.uid()
    and (company_id is null or company_id = public.get_my_company_id())
  );

-- SUPABASE STORAGE: BUCKET 'avatars'
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_storage_select" on storage.objects;
create policy "avatars_storage_select" on storage.objects
  for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_storage_insert" on storage.objects;
create policy "avatars_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_storage_update" on storage.objects;
create policy "avatars_storage_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_storage_delete" on storage.objects;
create policy "avatars_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- SUPABASE REALTIME PUBLICATION
-- ============================================================================
do $$ begin alter publication supabase_realtime add table public.companies; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.departments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.company_roles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.objectives; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.tasks; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_evidences; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_comments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_checklists; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_channels; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_channel_members; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.chat_messages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.audit_logs; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.attendance_logs; exception when duplicate_object then null; end $$;
