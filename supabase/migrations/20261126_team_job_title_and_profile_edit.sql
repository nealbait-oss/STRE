-- ============================================================================
-- STRE: Cargo Dinámico por Rol + Edición de Ficha del Colaborador desde Gerencia
-- Migración idempotente (ejecutar en Supabase SQL Editor)
-- ============================================================================

-- 1. Corregir join_company_as_member para asignar cargo acorde al rol cuando venga vacío o con 'Gerente General'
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

-- 2. Sincronizar role <-> role_id y actualizar job_title genérico/vacío al cambiar de rol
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
    select base_type, hierarchy_level, name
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

-- 3. Política RLS UPDATE en profiles para usuarios con permiso manage_team, manage_roles o rol gerente
drop policy if exists "profiles_update_gerente_or_self" on public.profiles;
drop policy if exists "profiles_update_rbac" on public.profiles;
create policy "profiles_update_rbac" on public.profiles
  for update using (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('manage_roles')
      or public.has_permission('manage_team')
      or public.get_my_role() = 'gerente'
      or id = auth.uid()
    )
  )
  with check (
    company_id = public.get_my_company_id()
    and (
      public.has_permission('manage_roles')
      or public.has_permission('manage_team')
      or public.get_my_role() = 'gerente'
      or (
        id = auth.uid()
        and role = public.get_my_role()
        and role_id is not distinct from public.get_my_role_id()
        and department_id is not distinct from public.get_my_department_id()
      )
    )
  );

-- 4. Trigger de protección RBAC para permitir edición completa a manage_team / gerente dentro de su empresa
create or replace function public.trg_enforce_profile_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_owner_id uuid;
begin
  if auth.uid() is null
     or (current_setting('stre.system_tx', true) = '1' and current_user <> 'authenticated')
  then
    return new;
  end if;

  if public.has_permission('manage_roles') then
    return new;
  end if;

  if public.has_permission('manage_team') or public.get_my_role() = 'gerente' then
    if new.company_id is distinct from old.company_id then
      raise exception 'No está permitido mover perfiles entre empresas.';
    end if;

    if (new.role is distinct from old.role or new.role_id is distinct from old.role_id)
       and new.id <> auth.uid()
    then
      select owner_id into v_company_owner_id
      from public.companies
      where id = old.company_id;

      if v_company_owner_id is not null and old.id = v_company_owner_id then
        raise exception 'Solo el creador o un rol con Administrar Roles puede modificar el rol del propietario de la empresa.';
      end if;
    end if;

    return new;
  end if;

  if new.id = auth.uid() then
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

  raise exception 'Permiso insuficiente para actualizar este perfil.';
end;
$$;

drop trigger if exists trg_profiles_enforce_rbac on public.profiles;
create trigger trg_profiles_enforce_rbac
before update on public.profiles
for each row execute function public.trg_enforce_profile_update_rules();

-- 5. Limpieza segura de perfiles existentes no-gerente con cargo heredado incorrecto ('Gerente General' / 'Colaborador' / vacío)
update public.profiles p
set job_title = coalesce(
  (
    select nullif(trim(cr.name), '')
    from public.company_roles cr
    where cr.id = p.role_id
    limit 1
  ),
  case
    when p.role = 'jefe' then 'Jefe'
    when p.role = 'gerente' then 'Gerente General'
    else 'Operario'
  end
)
where lower(trim(coalesce(p.job_title, ''))) = ''
   or lower(trim(coalesce(p.job_title, ''))) = 'colaborador'
   or (p.role <> 'gerente' and lower(trim(coalesce(p.job_title, ''))) = 'gerente general');
