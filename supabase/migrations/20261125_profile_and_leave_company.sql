-- ============================================================================
-- STRE — Perfil Personal Editable, Avatars Storage y Salida Voluntaria (leave_company)
-- 100% Idempotente para ejecutar en Supabase SQL Editor
-- ============================================================================

-- 1. EXTENDER PUBLIC.PROFILES (avatar_url + permitir company_id NULL tras desvincularse)
alter table public.profiles
  add column if not exists avatar_url text not null default '';

alter table public.profiles
  alter column company_id drop not null;

-- 2. ASEGURAR TABLA PUBLIC.CONNECTION_LOGS (Trazabilidad de entradas/salidas)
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

grant select, insert on table public.connection_logs to authenticated;
alter table public.connection_logs enable row level security;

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

-- 3. STORAGE BUCKET 'avatars' Y POLÍTICAS POR USUARIO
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

-- 4. RLS Y TRIGGER DE BLINDAJE JERÁRQUICO PARA EDICIÓN PROPIA DE PERFIL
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
  -- Permite transacciones controladas por RPC SECURITY DEFINER (leave_company / onboarding)
  if auth.uid() is null
     or (current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated')
  then
    return new;
  end if;

  if v_role = 'gerente' then
    return new;
  end if;

  -- Jefe u Operario editando su propio perfil: solo columnas personales permitidas
  -- (full_name, phone, emergency_contact, document_id, skills, avatar_url)
  if new.id = auth.uid() then
    if new.company_id is distinct from old.company_id
      or new.role is distinct from old.role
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

  -- Jefe editando a miembros de su equipo directo o área
  if v_role = 'jefe' then
    if new.is_active is distinct from old.is_active
      or new.role is distinct from old.role
      or new.company_id is distinct from old.company_id
    then
      raise exception 'Solo la Gerencia puede modificar el rol o estado de activación (is_active) de una cuenta.';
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

-- 5. FUNCIÓN SEGURA PARA SALIR DE LA EMPRESA (leave_company RPC)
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

  -- Validación de Gerente Único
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

  -- Desasignar únicamente tareas abiertas/no completadas (preserva trazabilidad de completadas)
  update public.tasks
  set assigned_to = null,
      status = 'pendiente',
      submitted_for_validation_at = null
  where company_id = v_company_id
    and assigned_to = v_uid
    and status <> 'completado';

  -- Limpiar referencia jerárquica de subordinados que reportaban a este usuario
  update public.profiles
  set reports_to = null
  where company_id = v_company_id
    and reports_to = v_uid;

  -- Remover de los canales de la empresa
  delete from public.chat_channel_members ccm
  using public.chat_channels cc
  where ccm.channel_id = cc.id
    and cc.company_id = v_company_id
    and ccm.user_id = v_uid;

  -- Registrar evento de salida en connection_logs y audit_logs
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

  -- Desvincular perfil conservando registro histórico pasado
  update public.profiles
  set company_id = null,
      department_id = null,
      reports_to = null,
      is_active = false
  where id = v_uid;
end;
$$;

grant execute on function public.leave_company() to authenticated;

-- 6. PERMITIR RE-ONBOARDING SI EL USUARIO SALIÓ PREVIAMENTE DE UNA EMPRESA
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

  if exists (select 1 from public.profiles where id = v_uid and company_id is not null) then
    raise exception 'El usuario ya pertenece a una empresa registrada.';
  end if;

  perform set_config('stre.system_tx', '1', true);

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
    id, company_id, department_id, full_name, job_title, role, responsibilities, is_active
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
    ],
    true
  )
  on conflict (id) do update
  set company_id = excluded.company_id,
      department_id = excluded.department_id,
      full_name = excluded.full_name,
      job_title = excluded.job_title,
      role = excluded.role,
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

  insert into public.profiles (id, company_id, department_id, full_name, job_title, role, is_active)
  values (
    v_uid,
    p_company_id,
    v_dept_id,
    trim(p_full_name),
    coalesce(nullif(trim(p_job_title), ''), 'Colaborador'),
    p_role,
    true
  )
  on conflict (id) do update
  set company_id = excluded.company_id,
      department_id = excluded.department_id,
      full_name = excluded.full_name,
      job_title = excluded.job_title,
      role = excluded.role,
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
