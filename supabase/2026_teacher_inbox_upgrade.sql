-- VIDWAN — teacher inbox upgrade (replies, templates, scheduling, email tracking,
-- tighter storage access, and teacher permission enforcement)
-- ---------------------------------------------------------------------------
-- Run this ONCE in the Supabase SQL editor after supabase/admin_teacher_inbox.sql.
-- It is idempotent and safe to re-run. It does not drop tables or delete data.
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 1. New columns
-- ---------------------------------------------------------------------------
alter table public.teacher_inbox_items
  add column if not exists publish_at timestamptz not null default now(),
  add column if not exists notified_at timestamptz,
  add column if not exists emailed_at timestamptz;

alter table public.teacher_inbox_status
  add column if not exists reminder_sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Replies
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_inbox_replies (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.teacher_inbox_items(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_role text not null check (author_role in ('admin', 'teacher')),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists teacher_inbox_replies_item_idx
  on public.teacher_inbox_replies (item_id, created_at);

alter table public.teacher_inbox_replies enable row level security;
revoke all on public.teacher_inbox_replies from public, anon, authenticated;
grant select, insert, delete on public.teacher_inbox_replies to authenticated;

drop policy if exists "Replies visible to admins and item recipients" on public.teacher_inbox_replies;
create policy "Replies visible to admins and item recipients" on public.teacher_inbox_replies
  for select to authenticated using (
    public.is_authorized_admin()
    or author_id = (select auth.uid())
    or (
      public.is_authorized_teacher()
      and exists (
        select 1 from public.teacher_inbox_items i
        where i.id = item_id
          and i.publish_at <= now()
          and (i.recipient_id is null or i.recipient_id = (select auth.uid()))
      )
    )
  );

drop policy if exists "Admins and recipients add replies" on public.teacher_inbox_replies;
create policy "Admins and recipients add replies" on public.teacher_inbox_replies
  for insert to authenticated with check (
    author_id = (select auth.uid())
    and (
      public.is_authorized_admin()
      or (
        public.is_authorized_teacher()
        and author_role = 'teacher'
        and exists (
          select 1 from public.teacher_inbox_items i
          where i.id = item_id
            and i.publish_at <= now()
            and (i.recipient_id is null or i.recipient_id = (select auth.uid()))
        )
      )
    )
  );

drop policy if exists "Authors and admins delete replies" on public.teacher_inbox_replies;
create policy "Authors and admins delete replies" on public.teacher_inbox_replies
  for delete to authenticated using (
    public.is_authorized_admin() or author_id = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 3. Templates
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_inbox_templates (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  name text not null,
  type text not null default 'MESSAGE' check (type in ('NOTE', 'PDF', 'MESSAGE', 'TASK')),
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

alter table public.teacher_inbox_templates enable row level security;
revoke all on public.teacher_inbox_templates from public, anon, authenticated;
grant select, insert, update, delete on public.teacher_inbox_templates to authenticated;

drop policy if exists "Admins manage inbox templates" on public.teacher_inbox_templates;
create policy "Admins manage inbox templates" on public.teacher_inbox_templates
  for all to authenticated
  using (public.is_authorized_admin())
  with check (public.is_authorized_admin());

-- ---------------------------------------------------------------------------
-- 4. Item visibility respects publish_at
-- ---------------------------------------------------------------------------
drop policy if exists "Inbox items visible to admins and recipients" on public.teacher_inbox_items;
create policy "Inbox items visible to admins and recipients" on public.teacher_inbox_items
  for select to authenticated using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and publish_at <= now()
      and (recipient_id is null or recipient_id = (select auth.uid()))
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Notification helpers + triggers
-- ---------------------------------------------------------------------------
create or replace function public.notify_teacher_inbox_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_item public.teacher_inbox_items%rowtype;
  v_title text;
  v_body text;
begin
  select * into v_item from public.teacher_inbox_items where id = p_item_id;
  if v_item.id is null or v_item.notified_at is not null then return; end if;

  v_title := case v_item.type
    when 'TASK' then 'New task from admin: ' || v_item.title
    when 'PDF' then 'New PDF from admin: ' || v_item.title
    when 'NOTE' then 'New note from admin: ' || v_item.title
    else 'New message from admin: ' || v_item.title
  end;
  v_body := left(coalesce(nullif(v_item.body, ''), v_item.file_name, 'Open your inbox to view it.'), 180);

  if v_item.recipient_id is null then
    insert into public.notifications (user_id, title, body, link, type)
    select tp.user_id, v_title, v_body, '/teacher/inbox', 'admin_inbox'
    from public.teacher_profiles tp
    where tp.is_teacher = true and tp.status = 'ACTIVE';
  else
    insert into public.notifications (user_id, title, body, link, type)
    values (v_item.recipient_id, v_title, v_body, '/teacher/inbox', 'admin_inbox');
  end if;

  update public.teacher_inbox_items set notified_at = now() where id = p_item_id;
end;
$$;

revoke all on function public.notify_teacher_inbox_item(uuid) from public, anon, authenticated;
grant execute on function public.notify_teacher_inbox_item(uuid) to service_role;

create or replace function public.on_teacher_inbox_item()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.publish_at <= now() then
    perform public.notify_teacher_inbox_item(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists teacher_inbox_items_notify on public.teacher_inbox_items;
create trigger teacher_inbox_items_notify
  after insert on public.teacher_inbox_items
  for each row execute function public.on_teacher_inbox_item();

create or replace function public.dispatch_due_teacher_inbox()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.teacher_inbox_items
    where notified_at is null and publish_at <= now()
  loop
    perform public.notify_teacher_inbox_item(v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.dispatch_due_teacher_inbox() from public, anon, authenticated;
grant execute on function public.dispatch_due_teacher_inbox() to service_role;

create or replace function public.on_teacher_inbox_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_item public.teacher_inbox_items%rowtype;
  v_title text;
begin
  select * into v_item from public.teacher_inbox_items where id = new.item_id;
  if v_item.id is null then return new; end if;

  if new.author_role = 'teacher' then
    v_title := 'Teacher reply: ' || v_item.title;
    if v_item.created_by is not null then
      insert into public.notifications (user_id, title, body, link, type)
      values (v_item.created_by, v_title, left(new.body, 180), '/admin/teacher-inbox', 'admin_inbox_reply');
    else
      insert into public.notifications (user_id, title, body, link, type)
      select ap.user_id, v_title, left(new.body, 180), '/admin/teacher-inbox', 'admin_inbox_reply'
      from public.admin_profiles ap where ap.is_active = true;
    end if;
  else
    v_title := 'Admin replied: ' || v_item.title;
    if v_item.recipient_id is not null then
      insert into public.notifications (user_id, title, body, link, type)
      values (v_item.recipient_id, v_title, left(new.body, 180), '/teacher/inbox', 'admin_inbox_reply');
    else
      insert into public.notifications (user_id, title, body, link, type)
      select tp.user_id, v_title, left(new.body, 180), '/teacher/inbox', 'admin_inbox_reply'
      from public.teacher_profiles tp where tp.is_teacher = true and tp.status = 'ACTIVE';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists teacher_inbox_replies_notify on public.teacher_inbox_replies;
create trigger teacher_inbox_replies_notify
  after insert on public.teacher_inbox_replies
  for each row execute function public.on_teacher_inbox_reply();

drop trigger if exists teacher_inbox_replies_audit on public.teacher_inbox_replies;
create trigger teacher_inbox_replies_audit
  after insert or update or delete on public.teacher_inbox_replies
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- 6. Tighter storage access
-- ---------------------------------------------------------------------------
create or replace function public.try_uuid(value text)
returns uuid language sql immutable as $$
  select case
    when value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then value::uuid
    else null
  end;
$$;

drop policy if exists "Vidwan files readable by class" on storage.objects;
create policy "Vidwan files readable by class" on storage.objects
  for select to authenticated using (
    bucket_id = 'vidwan' and (
      public.is_authorized_admin()
      or (
        (storage.foldername(name))[1] = 'resources'
        and (storage.foldername(name))[2] <> 'teacher-inbox'
        and (public.is_authorized_teacher() or public.is_active_student())
        and public.can_access_class(public.try_uuid((storage.foldername(name))[2]))
      )
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (
          (storage.foldername(name))[3] = (select auth.uid())::text
          or exists (
            select 1 from public.assignments a
            join public.classes c on c.id = a.class_id
            where a.id = public.try_uuid((storage.foldername(name))[2])
              and c.teacher_id = (select auth.uid())
          )
        )
      )
      or (
        (storage.foldername(name))[1] = 'teacher-inbox'
        and exists (
          select 1 from public.teacher_inbox_items i
          where i.file_path = name
            and (i.recipient_id is null or i.recipient_id = (select auth.uid()))
        )
      )
      or (
        (storage.foldername(name))[1] = 'resources'
        and (storage.foldername(name))[2] = 'teacher-inbox'
        and exists (
          select 1 from public.teacher_inbox_items i
          where i.file_path = name
            and (i.recipient_id is null or i.recipient_id = (select auth.uid()))
        )
      )
    )
  );

drop policy if exists "Vidwan files uploadable" on storage.objects;
create policy "Vidwan files uploadable" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'vidwan' and (
      (
        (storage.foldername(name))[1] = 'resources'
        and (public.is_authorized_teacher() or public.is_authorized_admin())
      )
      or (
        (storage.foldername(name))[1] = 'teacher-inbox'
        and public.is_authorized_admin()
      )
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
        and public.is_active_student()
      )
    )
  );

drop policy if exists "Vidwan files changeable" on storage.objects;
create policy "Vidwan files changeable" on storage.objects
  for update to authenticated using (
    bucket_id = 'vidwan' and (
      public.is_authorized_admin()
      or (
        (storage.foldername(name))[1] = 'resources'
        and public.is_authorized_teacher()
        and public.can_access_class(public.try_uuid((storage.foldername(name))[2]))
      )
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
      )
    )
  );

drop policy if exists "Vidwan files deletable" on storage.objects;
create policy "Vidwan files deletable" on storage.objects
  for delete to authenticated using (
    bucket_id = 'vidwan' and (
      public.is_authorized_admin()
      or (
        (storage.foldername(name))[1] = 'resources'
        and public.is_authorized_teacher()
        and public.can_access_class(public.try_uuid((storage.foldername(name))[2]))
      )
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Enforce teacher permissions in RLS
-- ---------------------------------------------------------------------------
drop policy if exists "Staff can create classes" on public.classes;
create policy "Staff can create classes" on public.classes
  for insert to authenticated with check (
    (
      public.is_authorized_admin()
      or (
        public.is_authorized_teacher()
        and coalesce((
          select (tp.permissions ->> 'can_manage_classes')::boolean
          from public.teacher_profiles tp
          where tp.user_id = (select auth.uid())
        ), true)
      )
    )
    and created_by = (select auth.uid())
    and (public.is_authorized_admin() or teacher_id = (select auth.uid()))
  );

drop policy if exists "Class teachers can update classes" on public.classes;
create policy "Class teachers can update classes" on public.classes
  for update to authenticated
  using (
    public.is_authorized_admin()
    or (
      public.is_class_teacher(id)
      and coalesce((
        select (tp.permissions ->> 'can_manage_classes')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  )
  with check (
    public.is_authorized_admin()
    or (
      teacher_id = (select auth.uid())
      and coalesce((
        select (tp.permissions ->> 'can_manage_classes')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Class teachers can delete classes" on public.classes;
create policy "Class teachers can delete classes" on public.classes
  for delete to authenticated using (
    public.is_authorized_admin()
    or (
      public.is_class_teacher(id)
      and coalesce((
        select (tp.permissions ->> 'can_manage_classes')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Teachers can create meetings" on public.meetings;
create policy "Teachers can create meetings" on public.meetings
  for insert to authenticated with check (
    (
      public.is_authorized_admin()
      or (
        public.is_authorized_teacher()
        and coalesce((
          select (tp.permissions ->> 'can_create_meetings')::boolean
          from public.teacher_profiles tp
          where tp.user_id = (select auth.uid())
        ), true)
      )
    )
    and created_by = (select auth.uid())
    and (class_id is null or public.is_class_teacher(class_id))
  );

drop policy if exists "Teachers can update meetings" on public.meetings;
create policy "Teachers can update meetings" on public.meetings
  for update to authenticated
  using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_create_meetings')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  )
  with check (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_create_meetings')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Teachers can delete meetings" on public.meetings;
create policy "Teachers can delete meetings" on public.meetings
  for delete to authenticated using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_create_meetings')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Teachers can create announcements" on public.announcements;
create policy "Teachers can create announcements" on public.announcements
  for insert to authenticated with check (
    (
      public.is_authorized_admin()
      or (
        public.is_authorized_teacher()
        and coalesce((
          select (tp.permissions ->> 'can_publish_announcements')::boolean
          from public.teacher_profiles tp
          where tp.user_id = (select auth.uid())
        ), true)
      )
    )
    and created_by = (select auth.uid())
    and (class_id is null or public.is_class_teacher(class_id))
  );

drop policy if exists "Teachers can update announcements" on public.announcements;
create policy "Teachers can update announcements" on public.announcements
  for update to authenticated
  using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_publish_announcements')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  )
  with check (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_publish_announcements')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Teachers can delete announcements" on public.announcements;
create policy "Teachers can delete announcements" on public.announcements
  for delete to authenticated using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and coalesce((
        select (tp.permissions ->> 'can_publish_announcements')::boolean
        from public.teacher_profiles tp
        where tp.user_id = (select auth.uid())
      ), true)
    )
  );

commit;
