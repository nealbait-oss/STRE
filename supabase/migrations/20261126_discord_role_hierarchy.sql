-- ============================================================================
-- MIGRACIÓN STRE: Jerarquía Estricta y Gobernanza de Roles Tipo Discord
-- Idempotente y segura para ejecutar directamente en Supabase SQL Editor.
-- ============================================================================

-- 1. Columnas rank_order y manageable_role_ids + índice en company_roles
alter table public.company_roles
  add column if not exists rank_order integer not null default 10;

alter table public.company_roles
  drop constraint if exists company_roles_rank_order_check;
alter table public.company_roles
  add constraint company_roles_rank_order_check check (rank_order >= 0);

alter table public.company_roles
  add column if not exists manageable_role_ids uuid[] not null default '{}';

create index if not exists idx_company_roles_company_rank
  on public.company_roles(company_id, rank_order desc);

-- Sincronización / Backfill inicial sobre roles existentes (protegido como sistema)
do $$
declare
  v_prev_tx text;
begin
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

  -- Asegura las nuevas claves assign_roles y delegate_gerencia en el jsonb permissions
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
    'view_all_kpis', coalesce((permissions ->> 'view_all_kpis')::boolean, base_type = 'gerente')
  );

  -- Inicializa manageable_role_ids en roles 'jefe' heredados que aún tengan el arreglo vacío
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

  perform set_config('stre.system_tx', coalesce(v_prev_tx, '0'), true);
end $$;

-- 2. Funciones auxiliares de jerarquía y autoridad absoluta del creador (owner_id)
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

  -- El creador de la empresa está en la cima absoluta de la jerarquía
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
    return p_key in ('manage_team', 'manage_objectives', 'assign_tasks', 'approve_tasks', 'manage_channels');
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

  -- Nadie puede modificar/degradar/expulsar al creador ni a sí mismo mediante acciones administrativas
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

-- 3. Semilla actualizada de roles por empresa (con rank_order y manageable_role_ids)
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
  v_jefe_role_id uuid;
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
        "view_all_kpis": false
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
        "view_all_kpis": false
      }'::jsonb
    );
  end if;

  select id into v_jefe_role_id
  from public.company_roles
  where company_id = p_company_id and base_type = 'jefe'
  order by is_default desc, created_at asc
  limit 1;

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
        "view_all_kpis": true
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

-- 4. RPC atómico para reordenar la jerarquía de roles con techo estricto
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

  -- Verifica que p_ordered_role_ids sea una permutación válida de los roles de la empresa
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

    -- Poda automáticamente roles en manageable_role_ids que ya no sean estrictamente inferiores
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

-- 5. Triggers estrictos sobre company_roles (techo jerárquico + anti-escalación)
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
    'view_all_kpis'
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

  -- Verifica que todos los IDs de manageable_role_ids sean estrictamente inferiores al rol editado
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

-- Actualiza trg_profiles_sync_role_from_role_id para usar rank_order como nivel canonico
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
          when new.role = 'gerente' then 'Gerente'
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

-- 6. Triggers y RLS de PROFILES, COMPANY_ROLES, TASKS y CHAT_CHANNEL_MEMBERS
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

  -- El propietario (owner_id) tiene autoridad absoluta sobre toda su organización
  if v_company_owner_id is not null and v_uid = v_company_owner_id then
    return new;
  end if;

  -- Nadie fuera del propietario puede editar, degradar, suspender o alterar al creador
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

  -- Autoedición de perfil propio (sin escalar rol ni campos organizacionales bloqueados)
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

  -- Edición administrativa sobre terceros: techo jerárquico estricto sobre el colaborador destino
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

-- TASKS: jerarquía estricta sobre aprobaciones/gestión de tareas ajenas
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
      public.is_company_owner(company_id)
      or (
        (assigned_to is null or assigned_to = auth.uid() or public.get_profile_rank_order(assigned_to) < public.get_my_rank_order())
        and (
          public.has_permission('view_all_kpis')
          or (
            (public.has_permission('assign_tasks') or public.has_permission('approve_tasks'))
            and (
              department_id = public.get_my_department_id()
              or assigned_to = auth.uid()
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
      or (
        assigned_to = auth.uid()
        and (public.has_permission('approve_tasks') or status <> 'completado')
      )
    )
  );

drop policy if exists "chat_members_delete_manager" on public.chat_channel_members;
create policy "chat_members_delete_manager" on public.chat_channel_members
  for delete using (
    public.get_channel_company_id(channel_id) = public.get_my_company_id()
    and public.has_permission('manage_channels')
    and (
      user_id = auth.uid()
      or public.is_company_owner(public.get_channel_company_id(channel_id))
      or public.get_profile_rank_order(user_id) < public.get_my_rank_order()
    )
    and (
      public.has_permission('view_all_kpis')
      or public.is_channel_member(channel_id)
      or exists (
        select 1 from public.chat_channels c
        where c.id = channel_id and c.created_by = auth.uid()
      )
    )
  );
