-- ============================================================================
-- MIGRACIÓN STRE: Permiso granular view_activity para el módulo Actividad
-- Idempotente y segura para ejecutar directamente en Supabase SQL Editor.
-- ============================================================================

-- 1. Actualizar valor por defecto en company_roles.permissions (view_activity = false)
alter table public.company_roles
  alter column permissions set default '{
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
  }'::jsonb;

-- 2. Backfill seguro para roles existentes (Gerente/Jefe = true, Operario/Custom sin clave = false)
do $$
declare
  v_prev_tx text;
begin
  v_prev_tx := current_setting('stre.system_tx', true);
  perform set_config('stre.system_tx', '1', true);

  update public.company_roles
  set permissions = permissions || jsonb_build_object(
    'view_activity',
    coalesce((permissions ->> 'view_activity')::boolean, base_type in ('gerente', 'jefe'))
  )
  where not (permissions ? 'view_activity');

  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end $$;

-- 3. Actualizar public.has_permission(p_key text) con fallback view_activity para jefe/gerente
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

-- 4. Actualizar semilla automática de roles predeterminados con view_activity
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

-- 5. Incluir view_activity en la validación anti-escalación de trg_protect_company_roles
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

-- 6. Restringir lectura de audit_logs (Actividad) solo a propietario o permiso view_activity
-- Nota: audit_logs_insert_company permanece intacto para registrar movimientos de todos los roles.
drop policy if exists "audit_logs_select_company" on public.audit_logs;
create policy "audit_logs_select_company" on public.audit_logs
  for select using (
    company_id = public.get_my_company_id()
    and (
      public.is_company_owner(company_id)
      or public.has_permission('view_activity')
    )
  );

grant execute on function public.has_permission(text) to authenticated;
