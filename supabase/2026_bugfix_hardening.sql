-- VIDWAN — bugfix hardening and scheduled publishing (December 2026)
-- ---------------------------------------------------------------------------
-- Run this ONCE in the Supabase SQL editor after
-- supabase/2026_teacher_inbox_upgrade.sql. It is idempotent and safe to re-run.
-- It does not drop tables or delete data.
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 1. Students cannot change their own status, permissions or email.
--    Teachers keep profile/status access but cannot change permissions/email.
--    Service-role requests (auth.uid() is null) and admins are unrestricted.
-- ---------------------------------------------------------------------------
create or replace function public.guard_student_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or public.is_authorized_admin() then
    return new;
  end if;

  new.user_id := old.user_id;

  if public.is_authorized_teacher() then
    new.permissions := old.permissions;
    new.email := old.email;
    return new;
  end if;

  -- A student editing their own profile can change personal details only.
  new.status := old.status;
  new.permissions := old.permissions;
  new.email := old.email;
  return new;
end;
$$;

drop trigger if exists student_profiles_guard_profile on public.student_profiles;
create trigger student_profiles_guard_profile
  before update on public.student_profiles
  for each row execute function public.guard_student_profile_update();

-- ---------------------------------------------------------------------------
-- 2. Materials: class teachers and admins can edit any material in a class
--    they manage, including materials created by someone else.
-- ---------------------------------------------------------------------------
drop policy if exists "Class teachers manage materials" on public.resources;
create policy "Class teachers manage materials" on public.resources
  for all to authenticated
  using (public.is_class_teacher(class_id))
  with check (public.is_class_teacher(class_id));

-- ---------------------------------------------------------------------------
-- 3. Messages: recipients may only mark messages as read, not edit the body.
-- ---------------------------------------------------------------------------
revoke update on public.messages from authenticated;
grant update (read_at) on public.messages to authenticated;

drop policy if exists "Recipients mark messages read" on public.messages;
create policy "Recipients mark messages read" on public.messages
  for update to authenticated
  using (
    public.is_conversation_participant(conversation_id)
    and sender_id <> (select auth.uid())
  )
  with check (
    public.is_conversation_participant(conversation_id)
    and sender_id <> (select auth.uid())
  );

-- Conversations: non-admins cannot move a thread to other participants.
create or replace function public.guard_conversation_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or public.is_authorized_admin() then
    return new;
  end if;

  new.id := old.id;
  new.teacher_id := old.teacher_id;
  new.student_id := old.student_id;
  new.class_id := old.class_id;
  return new;
end;
$$;

drop trigger if exists conversations_guard_participants on public.conversations;
create trigger conversations_guard_participants
  before update on public.conversations
  for each row execute function public.guard_conversation_update();

-- ---------------------------------------------------------------------------
-- 4. Scheduled materials and announcements notify students when they go live.
-- ---------------------------------------------------------------------------
alter table public.announcements add column if not exists notified_at timestamptz;
alter table public.resources add column if not exists notified_at timestamptz;

-- Existing content is treated as already notified.
update public.announcements
  set notified_at = coalesce(created_at, now())
  where notified_at is null;
update public.resources
  set notified_at = coalesce(created_at, now())
  where notified_at is null;

create or replace function public.on_resource_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.publish_at <= now() then
    if tg_op = 'INSERT'
       or old.publish_at is distinct from new.publish_at
       or old.title is distinct from new.title then
      insert into public.notifications (user_id, title, body, link, type)
      select cs.student_id,
        'New study material: ' || new.title,
        coalesce(nullif(new.chapter, ''), nullif(new.subject, ''), 'Shared in your class'),
        '/student/materials',
        'material'
      from public.class_students cs
      join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
      where cs.class_id = new.class_id;
      new.notified_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists resources_notify on public.resources;
create trigger resources_notify
  before insert or update on public.resources
  for each row execute function public.on_resource_change();

create or replace function public.on_announcement_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_published and new.publish_at <= now() then
    if tg_op = 'INSERT'
       or old.is_published is distinct from new.is_published
       or old.publish_at is distinct from new.publish_at then
      if new.class_id is null then
        insert into public.notifications (user_id, title, body, link, type)
        select sp.user_id,
          'Announcement: ' || new.title,
          left(new.message, 180),
          '/student/notifications',
          'announcement'
        from public.student_profiles sp
        where sp.status = 'ACTIVE';
      else
        insert into public.notifications (user_id, title, body, link, type)
        select cs.student_id,
          'Announcement: ' || new.title,
          left(new.message, 180),
          '/student/notifications',
          'announcement'
        from public.class_students cs
        join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
        where cs.class_id = new.class_id;
      end if;
      new.notified_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify
  before insert or update on public.announcements
  for each row execute function public.on_announcement_change();

create or replace function public.dispatch_due_publications()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resource public.resources%rowtype;
  v_announcement public.announcements%rowtype;
  v_count integer := 0;
begin
  for v_resource in
    select * from public.resources
    where notified_at is null and publish_at <= now()
  loop
    insert into public.notifications (user_id, title, body, link, type)
    select cs.student_id,
      'New study material: ' || v_resource.title,
      coalesce(nullif(v_resource.chapter, ''), nullif(v_resource.subject, ''), 'Shared in your class'),
      '/student/materials',
      'material'
    from public.class_students cs
    join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
    where cs.class_id = v_resource.class_id;

    update public.resources set notified_at = now() where id = v_resource.id;
    v_count := v_count + 1;
  end loop;

  for v_announcement in
    select * from public.announcements
    where notified_at is null and is_published and publish_at <= now()
  loop
    if v_announcement.class_id is null then
      insert into public.notifications (user_id, title, body, link, type)
      select sp.user_id,
        'Announcement: ' || v_announcement.title,
        left(v_announcement.message, 180),
        '/student/notifications',
        'announcement'
      from public.student_profiles sp
      where sp.status = 'ACTIVE';
    else
      insert into public.notifications (user_id, title, body, link, type)
      select cs.student_id,
        'Announcement: ' || v_announcement.title,
        left(v_announcement.message, 180),
        '/student/notifications',
        'announcement'
      from public.class_students cs
      join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
      where cs.class_id = v_announcement.class_id;
    end if;

    update public.announcements set notified_at = now() where id = v_announcement.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.dispatch_due_publications() from public, anon, authenticated;
grant execute on function public.dispatch_due_publications() to service_role;

-- ---------------------------------------------------------------------------
-- 5. Storage access: restrict resource uploads to managed classes and let
--    admins read submission files (admins satisfy is_class_teacher()).
-- ---------------------------------------------------------------------------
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
            where a.id = public.try_uuid((storage.foldername(name))[2])
              and public.is_class_teacher(a.class_id)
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
        and (storage.foldername(name))[2] <> 'teacher-inbox'
        and (
          public.is_authorized_admin()
          or (
            public.is_authorized_teacher()
            and public.can_access_class(public.try_uuid((storage.foldername(name))[2]))
          )
        )
      )
      or (
        (storage.foldername(name))[1] = 'teacher-inbox'
        and public.is_authorized_admin()
      )
      or (
        (storage.foldername(name))[1] = 'resources'
        and (storage.foldername(name))[2] = 'teacher-inbox'
        and public.is_authorized_admin()
      )
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
        and public.is_active_student()
      )
    )
  );

commit;
