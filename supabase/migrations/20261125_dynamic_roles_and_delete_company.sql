-- ============================================================================
-- STRE — Roles y Permisos Dinámicos (company_roles) + Eliminación de Empresa (owner_id / delete_company)
-- 100% Idempotente para ejecutar en Supabase SQL Editor
-- ============================================================================

-- 1. PROPIEDAD DE LA EMPRESA (companies.owner_id) + BACKFILL EXISTENTE
alter table public.companies
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

create index if not exists idx_companies_owner on public.companies(owner_id);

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

-- 2. TABLA PUBLIC.COMPANY_ROLES (Roles predeterminados + personalizados por empresa)
create table if not exists public.company_roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  base_type text not null default 'custom' check (base_type in ('gerente', 'jefe', 'operario', 'custom')),
  is_default boolean not null default false,
  hierarchy_level integer not null default 10 check (hierarchy_level >= 0 and hierarchy_level <= 100),
  permissions jsonb not null default '{
    "manage_company": false,
    "manage_roles": false,
    "manage_team": false,
    "manage_objectives": false,
    "assign_tasks": false,
    "approve_tasks": false,
    "manage_channels": false,
    "view_all_kpis": false
  }'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_company_roles_company on public.company_roles(company_id);
create unique index if not exists idx_company_roles_company_name_uniq
  on public.company_roles(company_id, lower(trim(name)));

-- 3. VINCULACIÓN EN PROFILES SIN ROMPER RETROCOMPATIBILIDAD (role_id + role)
alter table public.profiles
  add column if not exists role_id uuid references public.company_roles(id) on delete set null;

create index if not exists idx_profiles_role_id on public.profiles(role_id);

-- 4. SEMILLA AUTOMÁTICA DE ROLES PREDETERMINADOS + TRIGGER AFTER INSERT ON COMPANIES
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
  v_prev_tx text;
begin
  if p_company_id is null then
    return;
  end if;

  -- Rol predeterminado: Gerente (Nivel 100)
  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'gerente'
  ) then
    insert into public.company_roles (company_id, name, base_type, is_default, hierarchy_level, permissions)
    values (
      p_company_id,
      'Gerente',
      'gerente',
      true,
      100,
      '{
        "manage_company": true,
        "manage_roles": true,
        "manage_team": true,
        "manage_objectives": true,
        "assign_tasks": true,
        "approve_tasks": true,
        "manage_channels": true,
        "view_all_kpis": true
      }'::jsonb
    );
  end if;

  -- Rol predeterminado: Jefe (Nivel 50)
  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'jefe'
  ) then
    insert into public.company_roles (company_id, name, base_type, is_default, hierarchy_level, permissions)
    values (
      p_company_id,
      'Jefe',
      'jefe',
      true,
      50,
      '{
        "manage_company": false,
        "manage_roles": false,
        "manage_team": true,
        "manage_objectives": true,
        "assign_tasks": true,
        "approve_tasks": true,
        "manage_channels": true,
        "view_all_kpis": false
      }'::jsonb
    );
  end if;

  -- Rol predeterminado: Operario (Nivel 10)
  if not exists (
    select 1 from public.company_roles
    where company_id = p_company_id and base_type = 'operario'
  ) then
    insert into public.company_roles (company_id, name, base_type, is_default, hierarchy_level, permissions)
    values (
      p_company_id,
      'Operario',
      'operario',
      true,
      10,
      '{
        "manage_company": false,
        "manage_roles": false,
        "manage_team": false,
        "manage_objectives": false,
        "assign_tasks": false,
        "approve_tasks": false,
        "manage_channels": false,
        "view_all_kpis": false
      }'::jsonb
    );
  end if;

  -- Asigna rol Gerente al creador (owner_id) si su perfil ya está vinculado a esta empresa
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
      v_prev_tx := current_setting('stre.system_tx', true);
      perform set_config('stre.system_tx', '1', true);
      update public.profiles
      set role_id = v_gerente_role_id,
          role = 'gerente'
      where id = p_owner_id
        and company_id = p_company_id
        and (role_id is distinct from v_gerente_role_id or role is distinct from 'gerente');
      perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
    end if;
  end if;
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

-- Backfill idempotente de roles default para empresas existentes y perfiles existentes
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
  update public.profiles p
  set role_id = cr.id
  from public.company_roles cr
  where p.company_id is not null
    and p.role_id is null
    and cr.company_id = p.company_id
    and cr.base_type = p.role;
  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end $$;

-- 5. HELPERS DE SEGURIDAD GRANULAR (SECURITY DEFINER)
create or replace function public.get_my_role_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select role_id from public.profiles where id = auth.uid() limit 1;
$$;

create or replace function public.get_my_hierarchy_level()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    cr.hierarchy_level,
    case
      when p.role = 'gerente' then 100
      when p.role = 'jefe' then 50
      else 10
    end
  )
  from public.profiles p
  left join public.company_roles cr on cr.id = p.role_id
  where p.id = auth.uid()
  limit 1;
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

  if p_key in ('manage_roles', 'manage_company') then
    select owner_id into v_owner_id from public.companies where id = v_company_id;
    if v_owner_id = v_uid then
      return true;
    end if;
  end if;

  if v_perms is not null and v_perms ? p_key then
    return coalesce((v_perms ->> p_key)::boolean, false);
  end if;

  if v_role = 'gerente' then
    return true;
  elsif v_role = 'jefe' then
    return p_key in ('manage_team', 'manage_objectives', 'assign_tasks', 'approve_tasks', 'manage_channels');
  end if;

  return false;
end;
$$;

-- 6. PROTECCIÓN DE COMPANY_ROLES Y SINCRONIZACIÓN AUTOMÁTICA PROFILES.ROLE <-> ROLE_ID
create or replace function public.trg_protect_company_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fallback_role_id uuid;
  v_prev_tx text;
begin
  if current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.is_default = true then
      raise exception 'Los roles predeterminados (Gerente, Jefe, Operario) no pueden eliminarse.';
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
    perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);

    return old;
  end if;

  -- UPDATE
  if old.is_default = true then
    if new.base_type is distinct from old.base_type
      or new.is_default is distinct from old.is_default
    then
      raise exception 'No se puede modificar el tipo base ni el estado predeterminado de este rol.';
    end if;
  end if;

  if old.base_type = 'gerente' then
    new.permissions := coalesce(new.permissions, '{}'::jsonb)
      || '{"manage_roles": true, "manage_company": true}'::jsonb;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_company_roles_protect on public.company_roles;
create trigger trg_company_roles_protect
before update or delete on public.company_roles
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
begin
  if new.company_id is null then
    new.role_id := null;
    return new;
  end if;

  if new.role_id is not null and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id) then
    select base_type, hierarchy_level
    into v_base, v_level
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
    select id into v_resolved_id
    from public.company_roles
    where company_id = new.company_id
      and base_type = new.role
    order by is_default desc, created_at asc
    limit 1;

    if v_resolved_id is not null then
      new.role_id := v_resolved_id;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_sync_role on public.profiles;
create trigger trg_profiles_sync_role
before insert or update on public.profiles
for each row execute function public.trg_profiles_sync_role_from_role_id();

-- 7. ACTUALIZACIÓN DE BLINDAJE EN TRIGGERS (PROFILES, TASKS, CHECKLISTS, ATTENDANCE)
create or replace function public.trg_enforce_profile_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or (current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated')
  then
    return new;
  end if;

  if public.has_permission('manage_roles') then
    return new;
  end if;

  -- Usuario editando su propio perfil sin permiso manage_team: solo campos personales permitidos
  if new.id = auth.uid() and not public.has_permission('manage_team') then
    if new.company_id is distinct from old.company_id
      or new.role is distinct from old.role
      or new.role_id is distinct from old.role_id
      or new.department_id is distinct from old.department_id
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
    then
      raise exception 'Solo puedes editar tus datos personales (nombre, teléfono, DNI, contacto de emergencia, habilidades y foto de perfil).';
    end if;
    return new;
  end if;

  -- Miembro con permiso manage_team (sin manage_roles): puede editar ficha, horario, departamento, jefe y estado is_active, pero no roles ni empresa
  if public.has_permission('manage_team') then
    if new.role is distinct from old.role
      or new.role_id is distinct from old.role_id
      or new.company_id is distinct from old.company_id
    then
      raise exception 'Solo quienes tienen permiso de Administrar Roles pueden cambiar el rol de un miembro.';
    end if;
    return new;
  end if;

  raise exception 'Permiso insuficiente para actualizar este perfil.';
end;
$$;

drop trigger if exists trg_profiles_enforce_rbac on public.profiles;
create trigger trg_profiles_enforce_rbac
before update on public.profiles
for each row execute function public.trg_enforce_profile_update_rules();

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

  if auth.uid() is not null and not public.has_permission('approve_tasks') then
    if new.status = 'completado' then
      raise exception 'Tu rol no tiene permiso para aprobar tareas directamente. Envía a validación con evidencia.';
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

-- 8. ACTUALIZAR ONBOARDING RPCs, LEAVE_COMPANY Y AGREGAR DELETE_COMPANY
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
    coalesce(nullif(trim(p_job_title), ''), 'Colaborador'),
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

  -- Si el creador sale voluntariamente tras haber designado otro gerente, transfiere propiedad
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

  -- 1. Desvincular primero a todos los colaboradores sin eliminar sus cuentas Auth
  update public.profiles
  set company_id = null,
      department_id = null,
      role_id = null,
      reports_to = null,
      is_active = false
  where company_id = p_company_id;

  -- 2. Eliminar en cascada explícita los registros operativos de la empresa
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

-- 9. POLÍTICAS RLS DINÁMICAS BASADAS EN HAS_PERMISSION + GRANTS + REALTIME
alter table public.company_roles enable row level security;

drop policy if exists "company_roles_select_company" on public.company_roles;
create policy "company_roles_select_company" on public.company_roles
  for select using (company_id = public.get_my_company_id());

drop policy if exists "company_roles_write_rbac" on public.company_roles;
create policy "company_roles_write_rbac" on public.company_roles
  for all using (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_roles')
  )
  with check (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_roles')
  );

-- COMPANIES
drop policy if exists "companies_update_gerente" on public.companies;
create policy "companies_update_gerente" on public.companies
  for update using (
    id = public.get_my_company_id()
    and public.has_permission('manage_company')
  )
  with check (
    id = public.get_my_company_id()
    and public.has_permission('manage_company')
  );

-- DEPARTMENTS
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

-- PROFILES
drop policy if exists "profiles_insert_gerente" on public.profiles;
create policy "profiles_insert_gerente" on public.profiles
  for insert with check (
    company_id = public.get_my_company_id()
    and (public.has_permission('manage_team') or public.has_permission('manage_roles'))
  );

drop policy if exists "profiles_update_rbac" on public.profiles;
create policy "profiles_update_rbac" on public.profiles
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('manage_roles')
      or (
        public.has_permission('manage_team')
        and (
          public.has_permission('view_all_kpis')
          or department_id = public.get_my_department_id()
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
      public.has_permission('manage_roles')
      or (
        public.has_permission('manage_team')
        and (role <> 'gerente' or id = auth.uid())
        and (
          public.has_permission('view_all_kpis')
          or department_id = public.get_my_department_id()
          or reports_to = auth.uid()
          or id = auth.uid()
        )
      )
      or (
        id = auth.uid()
        and role = public.get_my_role()
        and role_id is not distinct from public.get_my_role_id()
        and department_id is not distinct from public.get_my_department_id()
      )
    )
  );

drop policy if exists "profiles_delete_gerente" on public.profiles;
create policy "profiles_delete_gerente" on public.profiles
  for delete using (
    company_id = public.get_my_company_id()
    and (public.has_permission('manage_roles') or public.has_permission('manage_team'))
    and id <> auth.uid()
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
            left join public.company_roles cr on cr.id = p.role_id
            where p.id = tasks.assigned_to
              and (
                p.reports_to = auth.uid()
                or coalesce(cr.hierarchy_level, case when p.role = 'gerente' then 100 when p.role = 'jefe' then 50 else 10 end) < public.get_my_hierarchy_level()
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
      public.has_permission('view_all_kpis')
      or assigned_to = auth.uid()
      or (
        (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
        and (
          department_id = public.get_my_department_id()
          or exists (
            select 1 from public.profiles p
            left join public.company_roles cr on cr.id = p.role_id
            where p.id = tasks.assigned_to
              and (
                p.reports_to = auth.uid()
                or coalesce(cr.hierarchy_level, case when p.role = 'gerente' then 100 when p.role = 'jefe' then 50 else 10 end) < public.get_my_hierarchy_level()
              )
          )
        )
      )
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or (
        (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
        and (
          department_id = public.get_my_department_id()
          or assigned_to = auth.uid()
          or exists (
            select 1 from public.profiles p
            left join public.company_roles cr on cr.id = p.role_id
            where p.id = tasks.assigned_to
              and (
                p.reports_to = auth.uid()
                or coalesce(cr.hierarchy_level, case when p.role = 'gerente' then 100 when p.role = 'jefe' then 50 else 10 end) < public.get_my_hierarchy_level()
              )
          )
        )
      )
      or (
        assigned_to = auth.uid()
        and (public.has_permission('approve_tasks') or status <> 'completado')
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

-- TASK_CHECKLISTS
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

-- CHAT CHANNELS, MEMBERS & MESSAGES
drop policy if exists "chat_channels_select_rbac" on public.chat_channels;
create policy "chat_channels_select_rbac" on public.chat_channels
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or created_by = auth.uid()
      or public.is_channel_member(id)
    )
  );

drop policy if exists "chat_channels_insert_manager" on public.chat_channels;
create policy "chat_channels_insert_manager" on public.chat_channels
  for insert with check (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_channels')
    and created_by = auth.uid()
  );

drop policy if exists "chat_channels_update_manager" on public.chat_channels;
create policy "chat_channels_update_manager" on public.chat_channels
  for update using (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_channels')
    and (
      public.has_permission('view_all_kpis')
      or created_by = auth.uid()
      or public.is_channel_member(id)
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_channels')
  );

drop policy if exists "chat_channels_delete_manager" on public.chat_channels;
create policy "chat_channels_delete_manager" on public.chat_channels
  for delete using (
    company_id = public.get_my_company_id()
    and public.has_permission('manage_channels')
    and (
      public.has_permission('view_all_kpis')
      or created_by = auth.uid()
    )
  );

drop policy if exists "chat_members_select_rbac" on public.chat_channel_members;
create policy "chat_members_select_rbac" on public.chat_channel_members
  for select using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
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
    and public.has_permission('manage_channels')
    and (
      public.has_permission('view_all_kpis')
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
    and public.has_permission('manage_channels')
    and (
      public.has_permission('view_all_kpis')
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );

drop policy if exists "chat_messages_select_rbac" on public.chat_messages;
create policy "chat_messages_select_rbac" on public.chat_messages
  for select using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or public.is_channel_member(channel_id)
    )
  );

drop policy if exists "chat_messages_insert_rbac" on public.chat_messages;
create policy "chat_messages_insert_rbac" on public.chat_messages
  for insert with check (
    sender_id = auth.uid()
    and public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and (
      public.has_permission('view_all_kpis')
      or public.is_channel_member(channel_id)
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

-- GRANTS Y REALTIME
grant select, insert, update, delete on table public.company_roles to authenticated;
grant execute on function public.get_my_role_id() to authenticated;
grant execute on function public.get_my_hierarchy_level() to authenticated;
grant execute on function public.is_company_owner(uuid) to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.delete_company(uuid) to authenticated;
revoke all on function public.seed_default_company_roles(uuid, uuid) from public, authenticated;

do $$ begin alter publication supabase_realtime add table public.company_roles; exception when duplicate_object then null; end $$;
