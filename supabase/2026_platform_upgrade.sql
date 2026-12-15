-- VIDWAN — 2026 platform upgrade (classes, assignments, materials, attendance,
-- timetable, messaging, notifications, audit log, settings, Google Meet tokens)
-- ---------------------------------------------------------------------------
-- Run this ONCE in the Supabase SQL editor. It is idempotent and safe to re-run.
-- It preserves every existing row and never drops a table or column.
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 0. Extend existing tables (additive only)
-- ---------------------------------------------------------------------------
alter table public.student_profiles
  add column if not exists permissions jsonb not null
  default '{"can_submit_assignments": true, "can_view_resources": true}'::jsonb;

alter table public.teacher_profiles
  add column if not exists subjects text[] not null default '{}'::text[];

alter table public.teacher_profiles
  add column if not exists permissions jsonb not null
  default '{"can_create_students": true, "can_manage_classes": true, "can_create_meetings": true, "can_publish_announcements": true}'::jsonb;

alter table public.announcements
  add column if not exists class_id uuid,
  add column if not exists publish_at timestamptz not null default now();

alter table public.meetings
  add column if not exists class_id uuid,
  add column if not exists duration_minutes integer not null default 60,
  add column if not exists google_event_id text,
  add column if not exists calendar_link text;

-- ---------------------------------------------------------------------------
-- 1. New tables
-- ---------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text,
  description text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  year_label text,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  section text,
  subject_id uuid references public.subjects(id) on delete set null,
  teacher_id uuid references auth.users(id) on delete set null,
  description text not null default '',
  room text,
  academic_year text,
  term_id uuid references public.academic_terms(id) on delete set null,
  is_archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.class_students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  group_name text,
  joined_at timestamptz not null default now(),
  unique (class_id, student_id)
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete set null,
  title text not null,
  description text not null default '',
  instructions text not null default '',
  type text not null default 'ASSIGNMENT' check (type in ('ASSIGNMENT', 'QUIZ', 'TEST')),
  due_at timestamptz,
  max_marks numeric(8,2),
  allow_resubmit boolean not null default false,
  reference_url text,
  quiz_questions jsonb not null default '[]'::jsonb,
  status text not null default 'PUBLISHED' check (status in ('DRAFT', 'PUBLISHED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  content text,
  answers jsonb,
  file_path text,
  file_name text,
  file_size bigint,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'GRADED', 'RETURNED')),
  marks numeric(8,2),
  feedback text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  graded_at timestamptz,
  graded_by uuid references auth.users(id) on delete set null,
  unique (assignment_id, student_id)
);

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete set null,
  title text not null,
  description text not null default '',
  type text not null default 'PDF' check (type in ('PDF', 'SLIDES', 'DOCUMENT', 'IMAGE', 'LINK', 'NOTE')),
  subject text,
  chapter text,
  file_path text,
  file_name text,
  file_size bigint,
  external_url text,
  publish_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  status text not null check (status in ('PRESENT', 'ABSENT', 'LATE')),
  note text,
  marked_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id, date)
);

create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  day_of_week integer not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  location text,
  meeting_link text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete set null,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  subject text not null default 'Conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists conversations_thread_idx
  on public.conversations (coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid), teacher_id, student_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  link text,
  type text not null default 'info',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.google_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_email text,
  access_token text not null,
  refresh_token text,
  token_expiry timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

create index if not exists classes_teacher_idx on public.classes (teacher_id);
create index if not exists class_students_student_idx on public.class_students (student_id);
create index if not exists assignments_class_idx on public.assignments (class_id, due_at);
create index if not exists submissions_student_idx on public.submissions (student_id);
create index if not exists resources_class_idx on public.resources (class_id, publish_at desc);
create index if not exists attendance_class_date_idx on public.attendance (class_id, date desc);
create index if not exists attendance_student_idx on public.attendance (student_id, date desc);
create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists timetable_teacher_idx on public.timetable_slots (teacher_id, day_of_week);

-- ---------------------------------------------------------------------------
-- 2. Helper functions (SECURITY DEFINER, explicit search_path)
-- ---------------------------------------------------------------------------
create or replace function public.is_active_student()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.student_profiles
    where user_id = (select auth.uid()) and status = 'ACTIVE'
  );
$$;

create or replace function public.is_class_teacher(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    cid is not null
    and (
      public.is_authorized_admin()
      or exists (
        select 1 from public.classes c
        where c.id = cid and c.teacher_id = (select auth.uid())
      )
    );
$$;

create or replace function public.is_class_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    cid is not null
    and public.is_active_student()
    and exists (
      select 1 from public.class_students cs
      where cs.class_id = cid and cs.student_id = (select auth.uid())
    );
$$;

create or replace function public.can_access_class(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_class_teacher(cid) or public.is_class_member(cid);
$$;

create or replace function public.is_conversation_participant(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    cid is not null
    and (
      public.is_authorized_admin()
      or exists (
        select 1 from public.conversations c
        where c.id = cid
          and (c.teacher_id = (select auth.uid()) or c.student_id = (select auth.uid()))
      )
    );
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.guard_submission_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_allow boolean;
begin
  if public.is_authorized_admin() or public.is_authorized_teacher() then
    return new;
  end if;

  select a.allow_resubmit into v_allow
  from public.assignments a
  where a.id = old.assignment_id;

  if old.status = 'GRADED' or coalesce(v_allow, false) is not true then
    raise exception 'This submission can no longer be changed.';
  end if;

  new.assignment_id := old.assignment_id;
  new.student_id := old.student_id;
  new.status := old.status;
  new.marks := old.marks;
  new.feedback := old.feedback;
  new.graded_at := old.graded_at;
  new.graded_by := old.graded_by;
  new.submitted_at := old.submitted_at;
  return new;
end;
$$;

create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_new jsonb;
  v_old jsonb;
  v_row_id text;
begin
  if v_actor is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;

  v_role := case
    when public.is_authorized_admin() then 'admin'
    when public.is_authorized_teacher() then 'teacher'
    when public.is_active_student() then 'student'
    else 'user'
  end;

  v_row_id := coalesce(v_new ->> 'id', v_old ->> 'id');

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, detail)
  values (
    v_actor,
    v_role,
    lower(tg_op),
    tg_table_name,
    v_row_id,
    jsonb_build_object(
      'label', coalesce(
        v_new ->> 'title', v_old ->> 'title',
        v_new ->> 'full_name', v_old ->> 'full_name',
        v_new ->> 'name', v_old ->> 'name',
        v_new ->> 'key', v_old ->> 'key'
      )
    )
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Notification trigger helpers -------------------------------------------------
create or replace function public.on_assignment_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'PUBLISHED' and (tg_op = 'INSERT' or old.status is distinct from 'PUBLISHED') then
    insert into public.notifications (user_id, title, body, link, type)
    select cs.student_id,
      'New ' || lower(new.type) || ': ' || new.title,
      case when new.due_at is not null
        then 'Due ' || to_char(new.due_at at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI')
        else 'Open for submission' end,
      '/student/assignments/' || new.id,
      'assignment'
    from public.class_students cs
    join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
    where cs.class_id = new.class_id;
  elsif tg_op = 'UPDATE' and new.status = 'PUBLISHED'
        and new.due_at is distinct from old.due_at and new.due_at is not null then
    insert into public.notifications (user_id, title, body, link, type)
    select cs.student_id,
      'Deadline updated: ' || new.title,
      'New deadline ' || to_char(new.due_at at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI'),
      '/student/assignments/' || new.id,
      'deadline'
    from public.class_students cs
    join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
    where cs.class_id = new.class_id;
  end if;
  return new;
end;
$$;

create or replace function public.on_resource_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.publish_at <= now()
     and (tg_op = 'INSERT' or old.publish_at is distinct from new.publish_at or old.title is distinct from new.title) then
    insert into public.notifications (user_id, title, body, link, type)
    select cs.student_id,
      'New study material: ' || new.title,
      coalesce(nullif(new.chapter, ''), nullif(new.subject, ''), 'Shared in your class'),
      '/student/materials',
      'material'
    from public.class_students cs
    join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
    where cs.class_id = new.class_id;
  end if;
  return new;
end;
$$;

create or replace function public.on_announcement_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_published and new.publish_at <= now()
     and (tg_op = 'INSERT' or old.is_published is distinct from new.is_published or old.publish_at is distinct from new.publish_at) then
    if new.class_id is null then
      insert into public.notifications (user_id, title, body, link, type)
      select sp.user_id, 'Announcement: ' || new.title, left(new.message, 180), '/student/notifications', 'announcement'
      from public.student_profiles sp where sp.status = 'ACTIVE';
    else
      insert into public.notifications (user_id, title, body, link, type)
      select cs.student_id, 'Announcement: ' || new.title, left(new.message, 180), '/student/notifications', 'announcement'
      from public.class_students cs
      join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
      where cs.class_id = new.class_id;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.on_meeting_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_body text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'UPCOMING' then return new; end if;
    v_title := 'New class scheduled: ' || new.title;
    v_body := to_char(new.date, 'DD Mon') || ' at ' || to_char(new.start_time, 'HH24:MI');
  elsif tg_op = 'UPDATE' then
    if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
      v_title := 'Class cancelled: ' || new.title;
      v_body := 'This session has been cancelled. Check your schedule for updates.';
    elsif new.status = 'UPCOMING'
      and (new.date is distinct from old.date or new.start_time is distinct from old.start_time
           or new.title is distinct from old.title or new.location is distinct from old.location
           or new.meeting_link is distinct from old.meeting_link) then
      v_title := 'Class updated: ' || new.title;
      v_body := to_char(new.date, 'DD Mon') || ' at ' || to_char(new.start_time, 'HH24:MI');
    else
      return new;
    end if;
  else
    return new;
  end if;

  if new.class_id is null then
    insert into public.notifications (user_id, title, body, link, type)
    select sp.user_id, v_title, v_body, '/student/meetings', 'meeting'
    from public.student_profiles sp where sp.status = 'ACTIVE';
  else
    insert into public.notifications (user_id, title, body, link, type)
    select cs.student_id, v_title, v_body, '/student/meetings', 'meeting'
    from public.class_students cs
    join public.student_profiles sp on sp.user_id = cs.student_id and sp.status = 'ACTIVE'
    where cs.class_id = new.class_id;
  end if;

  return new;
end;
$$;

create or replace function public.on_submission_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_teacher uuid;
  v_title text;
  v_max numeric;
begin
  select c.teacher_id, a.title, a.max_marks into v_teacher, v_title, v_max
  from public.assignments a
  join public.classes c on c.id = a.class_id
  where a.id = new.assignment_id;

  if tg_op = 'INSERT' then
    if v_teacher is not null then
      insert into public.notifications (user_id, title, body, link, type)
      values (v_teacher, 'New submission: ' || coalesce(v_title, 'Assignment'),
        'A student submitted work for review.', '/teacher/assignments/' || new.assignment_id, 'submission');
    end if;
  elsif tg_op = 'UPDATE' and new.status in ('GRADED', 'RETURNED')
        and (old.status is distinct from new.status
             or new.marks is distinct from old.marks
             or new.feedback is distinct from old.feedback) then
    insert into public.notifications (user_id, title, body, link, type)
    values (new.student_id, 'Work returned: ' || coalesce(v_title, 'Assignment'),
      'Marks: ' || coalesce(new.marks::text, '—') || coalesce(' / ' || v_max::text, ''),
      '/student/assignments/' || new.assignment_id, 'grade');
  end if;

  return new;
end;
$$;

create or replace function public.on_message_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conv public.conversations%rowtype;
  v_recipient uuid;
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  if v_conv.id is null then return new; end if;

  update public.conversations set updated_at = now() where id = v_conv.id;

  v_recipient := case when new.sender_id = v_conv.teacher_id then v_conv.student_id else v_conv.teacher_id end;

  if v_recipient is not null then
    insert into public.notifications (user_id, title, body, link, type)
    values (
      v_recipient,
      'New message',
      left(new.body, 140),
      case when v_recipient = v_conv.student_id then '/student/messages' else '/teacher/messages' end,
      'message'
    );
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Column updates + grants on existing tables
-- ---------------------------------------------------------------------------
grant update (full_name, email, age, mun_experience, debate_experience, goals, status, permissions)
  on public.student_profiles to authenticated;
grant update (name, email, subjects, permissions, status)
  on public.teacher_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS + grants for new tables
-- ---------------------------------------------------------------------------
alter table public.subjects enable row level security;
alter table public.academic_terms enable row level security;
alter table public.classes enable row level security;
alter table public.class_students enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.resources enable row level security;
alter table public.attendance enable row level security;
alter table public.timetable_slots enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.platform_settings enable row level security;
alter table public.google_tokens enable row level security;

revoke all on public.subjects, public.academic_terms, public.classes, public.class_students,
  public.assignments, public.submissions, public.resources, public.attendance,
  public.timetable_slots, public.conversations, public.messages, public.notifications,
  public.audit_logs, public.platform_settings, public.google_tokens
  from public, anon, authenticated;

grant select, insert, update, delete on public.subjects to authenticated;
grant select, insert, update, delete on public.academic_terms to authenticated;
grant select, insert, update, delete on public.classes to authenticated;
grant select, insert, update, delete on public.class_students to authenticated;
grant select, insert, update, delete on public.assignments to authenticated;
grant select, insert, update, delete on public.submissions to authenticated;
grant select, insert, update, delete on public.resources to authenticated;
grant select, insert, update, delete on public.attendance to authenticated;
grant select, insert, update, delete on public.timetable_slots to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert, update, delete on public.platform_settings to authenticated;

-- subjects
drop policy if exists "Authenticated can read subjects" on public.subjects;
create policy "Authenticated can read subjects" on public.subjects
  for select to authenticated using (true);

drop policy if exists "Staff can manage subjects" on public.subjects;
create policy "Staff can manage subjects" on public.subjects
  for all to authenticated
  using (public.is_authorized_admin() or public.is_authorized_teacher())
  with check (public.is_authorized_admin() or public.is_authorized_teacher());

-- academic_terms
drop policy if exists "Authenticated can read academic terms" on public.academic_terms;
create policy "Authenticated can read academic terms" on public.academic_terms
  for select to authenticated using (true);

drop policy if exists "Admins manage academic terms" on public.academic_terms;
create policy "Admins manage academic terms" on public.academic_terms
  for all to authenticated
  using (public.is_authorized_admin())
  with check (public.is_authorized_admin());

-- classes
drop policy if exists "Classes visible to members and staff" on public.classes;
create policy "Classes visible to members and staff" on public.classes
  for select to authenticated using (public.can_access_class(id) or public.is_authorized_admin());

drop policy if exists "Staff can create classes" on public.classes;
create policy "Staff can create classes" on public.classes
  for insert to authenticated
  with check (
    (public.is_authorized_admin() or public.is_authorized_teacher())
    and created_by = (select auth.uid())
    and (public.is_authorized_admin() or teacher_id = (select auth.uid()))
  );

drop policy if exists "Class teachers can update classes" on public.classes;
create policy "Class teachers can update classes" on public.classes
  for update to authenticated
  using (public.is_class_teacher(id))
  with check (public.is_authorized_admin() or teacher_id = (select auth.uid()));

drop policy if exists "Class teachers can delete classes" on public.classes;
create policy "Class teachers can delete classes" on public.classes
  for delete to authenticated
  using (public.is_class_teacher(id));

-- class_students
drop policy if exists "Class rosters visible to members and staff" on public.class_students;
create policy "Class rosters visible to members and staff" on public.class_students
  for select to authenticated using (
    public.is_class_teacher(class_id) or student_id = (select auth.uid())
  );

drop policy if exists "Class teachers manage rosters" on public.class_students;
create policy "Class teachers manage rosters" on public.class_students
  for all to authenticated
  using (public.is_class_teacher(class_id))
  with check (public.is_class_teacher(class_id));

-- assignments
drop policy if exists "Assignments visible to class" on public.assignments;
create policy "Assignments visible to class" on public.assignments
  for select to authenticated using (
    public.is_class_teacher(class_id)
    or (public.is_class_member(class_id) and status = 'PUBLISHED')
  );

drop policy if exists "Class teachers create assignments" on public.assignments;
create policy "Class teachers create assignments" on public.assignments
  for insert to authenticated
  with check (public.is_class_teacher(class_id) and created_by = (select auth.uid()));

drop policy if exists "Class teachers update assignments" on public.assignments;
create policy "Class teachers update assignments" on public.assignments
  for update to authenticated
  using (public.is_class_teacher(class_id))
  with check (public.is_class_teacher(class_id));

drop policy if exists "Class teachers delete assignments" on public.assignments;
create policy "Class teachers delete assignments" on public.assignments
  for delete to authenticated using (public.is_class_teacher(class_id));

-- submissions
drop policy if exists "Submissions visible to owner and class teacher" on public.submissions;
create policy "Submissions visible to owner and class teacher" on public.submissions
  for select to authenticated using (
    student_id = (select auth.uid())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_class_teacher(a.class_id)
    )
  );

drop policy if exists "Students submit to their class assignments" on public.submissions;
create policy "Students submit to their class assignments" on public.submissions
  for insert to authenticated with check (
    student_id = (select auth.uid())
    and exists (
      select 1
      from public.assignments a
      join public.class_students cs on cs.class_id = a.class_id
      join public.student_profiles sp on sp.user_id = cs.student_id
      where a.id = assignment_id
        and a.status = 'PUBLISHED'
        and cs.student_id = (select auth.uid())
        and sp.status = 'ACTIVE'
        and coalesce((sp.permissions ->> 'can_submit_assignments')::boolean, true)
    )
  );

drop policy if exists "Owners and class teachers update submissions" on public.submissions;
create policy "Owners and class teachers update submissions" on public.submissions
  for update to authenticated
  using (
    student_id = (select auth.uid())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_class_teacher(a.class_id)
    )
  )
  with check (
    student_id = (select auth.uid())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_class_teacher(a.class_id)
    )
  );

drop policy if exists "Class teachers delete submissions" on public.submissions;
create policy "Class teachers delete submissions" on public.submissions
  for delete to authenticated using (
    exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_class_teacher(a.class_id)
    )
  );

-- resources
drop policy if exists "Materials visible to class" on public.resources;
create policy "Materials visible to class" on public.resources
  for select to authenticated using (
    public.is_class_teacher(class_id)
    or (
      public.is_class_member(class_id)
      and publish_at <= now()
      and coalesce((
        select (sp.permissions ->> 'can_view_resources')::boolean
        from public.student_profiles sp
        where sp.user_id = (select auth.uid())
      ), true)
    )
  );

drop policy if exists "Class teachers manage materials" on public.resources;
create policy "Class teachers manage materials" on public.resources
  for all to authenticated
  using (public.is_class_teacher(class_id))
  with check (public.is_class_teacher(class_id) and created_by = (select auth.uid()));

-- attendance
drop policy if exists "Attendance visible to owner and class teacher" on public.attendance;
create policy "Attendance visible to owner and class teacher" on public.attendance
  for select to authenticated using (
    student_id = (select auth.uid()) or public.is_class_teacher(class_id)
  );

drop policy if exists "Class teachers manage attendance" on public.attendance;
create policy "Class teachers manage attendance" on public.attendance
  for all to authenticated
  using (public.is_class_teacher(class_id))
  with check (public.is_class_teacher(class_id));

-- timetable_slots
drop policy if exists "Timetable visible to class and teacher" on public.timetable_slots;
create policy "Timetable visible to class and teacher" on public.timetable_slots
  for select to authenticated using (
    teacher_id = (select auth.uid())
    or (class_id is not null and public.can_access_class(class_id))
    or public.is_authorized_admin()
  );

drop policy if exists "Teachers manage own timetable" on public.timetable_slots;
create policy "Teachers manage own timetable" on public.timetable_slots
  for all to authenticated
  using (
    teacher_id = (select auth.uid()) or public.is_authorized_admin()
    or (class_id is not null and public.is_class_teacher(class_id))
  )
  with check (
    (
      teacher_id = (select auth.uid())
      and (class_id is null or public.is_class_teacher(class_id))
    )
    or public.is_authorized_admin()
  );

-- conversations
drop policy if exists "Conversations visible to participants" on public.conversations;
create policy "Conversations visible to participants" on public.conversations
  for select to authenticated using (
    teacher_id = (select auth.uid()) or student_id = (select auth.uid()) or public.is_authorized_admin()
  );

drop policy if exists "Teachers start conversations" on public.conversations;
create policy "Teachers start conversations" on public.conversations
  for insert to authenticated with check (
    (public.is_authorized_admin() or (public.is_authorized_teacher() and teacher_id = (select auth.uid())))
    and (class_id is null or public.is_class_teacher(class_id))
  );

drop policy if exists "Participants update conversations" on public.conversations;
create policy "Participants update conversations" on public.conversations
  for update to authenticated using (
    teacher_id = (select auth.uid()) or student_id = (select auth.uid()) or public.is_authorized_admin()
  ) with check (
    teacher_id = (select auth.uid()) or student_id = (select auth.uid()) or public.is_authorized_admin()
  );

drop policy if exists "Teachers delete own conversations" on public.conversations;
create policy "Teachers delete own conversations" on public.conversations
  for delete to authenticated using (teacher_id = (select auth.uid()) or public.is_authorized_admin());

-- messages
drop policy if exists "Messages visible to participants" on public.messages;
create policy "Messages visible to participants" on public.messages
  for select to authenticated using (public.is_conversation_participant(conversation_id));

drop policy if exists "Participants send messages" on public.messages;
create policy "Participants send messages" on public.messages
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and public.is_conversation_participant(conversation_id)
  );

drop policy if exists "Recipients mark messages read" on public.messages;
create policy "Recipients mark messages read" on public.messages
  for update to authenticated
  using (public.is_conversation_participant(conversation_id) and sender_id <> (select auth.uid()))
  with check (public.is_conversation_participant(conversation_id));

drop policy if exists "Senders delete messages" on public.messages;
create policy "Senders delete messages" on public.messages
  for delete to authenticated using (sender_id = (select auth.uid()) or public.is_authorized_admin());

-- notifications
drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete own notifications" on public.notifications;
create policy "Users delete own notifications" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- audit_logs
drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs" on public.audit_logs
  for select to authenticated using (public.is_authorized_admin());

-- platform_settings
drop policy if exists "Authenticated read settings" on public.platform_settings;
create policy "Authenticated read settings" on public.platform_settings
  for select to authenticated using (true);

drop policy if exists "Admins manage settings" on public.platform_settings;
create policy "Admins manage settings" on public.platform_settings
  for all to authenticated
  using (public.is_authorized_admin())
  with check (public.is_authorized_admin());

-- google_tokens: no policies, no grants -> service role only.

-- ---------------------------------------------------------------------------
-- 5. Update existing RLS policies (meetings, announcements, directories)
-- ---------------------------------------------------------------------------
drop policy if exists "Students can read relevant meetings" on public.meetings;
create policy "Students can read relevant meetings" on public.meetings
  for select to authenticated using (
    public.is_authorized_teacher()
    or public.is_authorized_admin()
    or (
      public.is_active_student()
      and (class_id is null or public.is_class_member(class_id))
    )
  );

drop policy if exists "Teachers can create meetings" on public.meetings;
create policy "Teachers can create meetings" on public.meetings
  for insert to authenticated with check (
    (public.is_authorized_teacher() or public.is_authorized_admin())
    and created_by = (select auth.uid())
    and (class_id is null or public.is_class_teacher(class_id))
  );

drop policy if exists "Teachers can update meetings" on public.meetings;
create policy "Teachers can update meetings" on public.meetings
  for update to authenticated
  using (public.is_authorized_teacher() or public.is_authorized_admin())
  with check (public.is_authorized_teacher() or public.is_authorized_admin());

drop policy if exists "Teachers can delete meetings" on public.meetings;
create policy "Teachers can delete meetings" on public.meetings
  for delete to authenticated
  using (public.is_authorized_teacher() or public.is_authorized_admin());

drop policy if exists "Students can read published announcements" on public.announcements;
create policy "Students can read published announcements" on public.announcements
  for select to authenticated using (
    public.is_authorized_teacher()
    or public.is_authorized_admin()
    or (
      public.is_active_student()
      and is_published
      and publish_at <= now()
      and (class_id is null or public.is_class_member(class_id))
    )
  );

drop policy if exists "Teachers can create announcements" on public.announcements;
create policy "Teachers can create announcements" on public.announcements
  for insert to authenticated with check (
    (public.is_authorized_teacher() or public.is_authorized_admin())
    and created_by = (select auth.uid())
    and (class_id is null or public.is_class_teacher(class_id))
  );

drop policy if exists "Authorized admins can read all admin profiles" on public.admin_profiles;
create policy "Authorized admins can read all admin profiles" on public.admin_profiles
  for select to authenticated using (public.is_authorized_admin());

drop policy if exists "Teachers can read teacher directory" on public.teacher_profiles;
create policy "Teachers can read teacher directory" on public.teacher_profiles
  for select to authenticated using (public.is_authorized_teacher());

drop policy if exists "Students can read teacher directory" on public.teacher_profiles;
create policy "Students can read teacher directory" on public.teacher_profiles
  for select to authenticated using (public.is_active_student());

-- ---------------------------------------------------------------------------
-- 6. Storage bucket + policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('vidwan', 'vidwan', false)
on conflict (id) do nothing;

drop policy if exists "Vidwan files readable by class" on storage.objects;
create policy "Vidwan files readable by class" on storage.objects
  for select to authenticated using (
    bucket_id = 'vidwan' and (
      public.is_authorized_admin()
      or public.is_authorized_teacher()
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
      )
      or (
        (storage.foldername(name))[1] = 'resources'
        and public.can_access_class(
          case when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then ((storage.foldername(name))[2])::uuid else null end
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
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
        and public.is_active_student()
      )
    )
  );

drop policy if exists "Vidwan files changeable" on storage.objects;
create policy "Vidwan files changeable" on storage.objects
  for update to authenticated using (
    bucket_id = 'vidwan' and (public.is_authorized_teacher() or public.is_authorized_admin())
  );

drop policy if exists "Vidwan files deletable" on storage.objects;
create policy "Vidwan files deletable" on storage.objects
  for delete to authenticated using (
    bucket_id = 'vidwan' and (
      public.is_authorized_teacher()
      or public.is_authorized_admin()
      or (
        (storage.foldername(name))[1] = 'submissions'
        and (storage.foldername(name))[3] = (select auth.uid())::text
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'classes', 'assignments', 'resources', 'conversations', 'platform_settings',
    'meetings', 'announcements', 'timetable_slots', 'attendance', 'submissions'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
      t || '_touch_updated_at', t
    );
  end loop;
end;
$$;

drop trigger if exists submissions_guard on public.submissions;
create trigger submissions_guard
  before update on public.submissions
  for each row execute function public.guard_submission_update();

drop trigger if exists assignments_notify on public.assignments;
create trigger assignments_notify
  after insert or update on public.assignments
  for each row execute function public.on_assignment_change();

drop trigger if exists resources_notify on public.resources;
create trigger resources_notify
  after insert or update on public.resources
  for each row execute function public.on_resource_change();

drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify
  after insert or update on public.announcements
  for each row execute function public.on_announcement_change();

drop trigger if exists meetings_notify on public.meetings;
create trigger meetings_notify
  after insert or update on public.meetings
  for each row execute function public.on_meeting_change();

drop trigger if exists submissions_notify on public.submissions;
create trigger submissions_notify
  after insert or update on public.submissions
  for each row execute function public.on_submission_change();

drop trigger if exists messages_notify on public.messages;
create trigger messages_notify
  after insert on public.messages
  for each row execute function public.on_message_insert();

do $$
declare
  t text;
begin
  foreach t in array array[
    'classes', 'class_students', 'assignments', 'submissions', 'resources',
    'meetings', 'announcements', 'subjects', 'academic_terms',
    'platform_settings', 'student_profiles', 'teacher_profiles'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Default platform settings
-- ---------------------------------------------------------------------------
insert into public.platform_settings (key, value) values
  ('institution_name', '"Vidwan"'::jsonb),
  ('tagline', '"Think · Speak · Lead"'::jsonb),
  ('timezone', '"Asia/Kolkata"'::jsonb),
  ('meeting_reminders', 'true'::jsonb),
  ('public_registrations', 'true'::jsonb)
on conflict (key) do nothing;

commit;
