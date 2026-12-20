-- ============================================================================
-- MIGRACIÓN STRE: Gobernanza de Canales (Mensajes vs. Anuncios) y
-- Jerarquía Estricta Ascendente en Aprobación de Tareas
-- Idempotente y segura para ejecutar directamente en Supabase SQL Editor.
-- ============================================================================

-- 1. Columnas nuevas en chat_channels (channel_type + allowed_posters)
alter table public.chat_channels
  add column if not exists channel_type text not null default 'messages';

alter table public.chat_channels
  add column if not exists allowed_posters uuid[] not null default '{}';

alter table public.chat_channels
  drop constraint if exists chat_channels_type_check;
alter table public.chat_channels
  add constraint chat_channels_type_check check (channel_type in ('messages', 'announcements'));

-- 2. Función de normalización estricta a slug (minúsculas, números y guiones)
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

-- 3. Backfill seguro de nombres existentes antes de aplicar check constraint de slug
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

-- 4. Verificador de escritura en canales (Mensajes vs Anuncios + acceso absoluto owner_id)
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

-- 5. Verificador de aprobación estrictamente ascendente en tareas (sin auto-aprobación salvo owner_id)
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

  if public.is_company_owner(p_company_id) then
    return true;
  end if;

  if not public.has_permission('approve_tasks') then
    return false;
  end if;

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

-- 6. Trigger de normalización y gobierno de canales (allowed_posters / channel_type solo creador o owner)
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

-- 7. Trigger de aprobación estricta en tareas + evidencia obligatoria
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

-- 8. Actualizar create_company_onboarding para usar slug 'general' normalizado
create or replace function public.bootstrap_company(
  p_company_name text,
  p_sector text default '',
  p_mission text default '',
  p_vision text default '',
  p_full_name text default 'Gerente General',
  p_job_title text default 'Gerente General',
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
    raise exception 'Usuario no autenticado';
  end if;

  if exists (select 1 from public.profiles where id = v_uid and company_id is not null) then
    select company_id into v_company_id from public.profiles where id = v_uid;
    return v_company_id;
  end if;

  insert into public.companies (name, sector, mission, vision, owner_id)
  values (trim(p_company_name), trim(p_sector), trim(p_mission), trim(p_vision), v_uid)
  returning id into v_company_id;

  perform public.seed_default_company_roles(v_company_id, v_uid);

  select id into v_gerente_role_id
  from public.company_roles
  where company_id = v_company_id and base_type = 'gerente'
  order by is_default desc, created_at asc
  limit 1;

  insert into public.departments (company_id, name, description)
  values (
    v_company_id,
    coalesce(nullif(trim(p_department_name), ''), 'Dirección General'),
    'Departamento principal y dirección ejecutiva'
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

-- 9. Políticas RLS estrictas en TASKS, CHAT_CHANNELS, CHAT_CHANNEL_MEMBERS y CHAT_MESSAGES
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

grant execute on function public.normalize_channel_name(text) to authenticated;
grant execute on function public.can_post_in_channel(uuid) to authenticated;
grant execute on function public.can_approve_task(uuid, uuid, uuid) to authenticated;
