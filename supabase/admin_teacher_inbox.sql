-- VIDWAN — admin to teacher inbox (notes, PDFs, messages, tasks)
-- ---------------------------------------------------------------------------
-- Run this ONCE in the Supabase SQL editor after supabase/2026_platform_upgrade.sql.
-- It is idempotent and safe to re-run. It does not drop tables or delete data.
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_inbox_items (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  recipient_id uuid references auth.users(id) on delete cascade,
  type text not null default 'MESSAGE' check (type in ('NOTE', 'PDF', 'MESSAGE', 'TASK')),
  title text not null,
  body text not null default '',
  file_path text,
  file_name text,
  file_size bigint,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.teacher_inbox_status (
  item_id uuid not null references public.teacher_inbox_items(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  completed_at timestamptz,
  primary key (item_id, teacher_id)
);

create index if not exists teacher_inbox_items_recipient_idx
  on public.teacher_inbox_items (recipient_id, created_at desc);
create index if not exists teacher_inbox_status_teacher_idx
  on public.teacher_inbox_status (teacher_id);

-- ---------------------------------------------------------------------------
-- 2. RLS + grants
-- ---------------------------------------------------------------------------
alter table public.teacher_inbox_items enable row level security;
alter table public.teacher_inbox_status enable row level security;

revoke all on public.teacher_inbox_items, public.teacher_inbox_status from public, anon, authenticated;
grant select, insert, update, delete on public.teacher_inbox_items to authenticated;
grant select, insert, update, delete on public.teacher_inbox_status to authenticated;

drop policy if exists "Inbox items visible to admins and recipients" on public.teacher_inbox_items;
create policy "Inbox items visible to admins and recipients" on public.teacher_inbox_items
  for select to authenticated using (
    public.is_authorized_admin()
    or (
      public.is_authorized_teacher()
      and (recipient_id is null or recipient_id = (select auth.uid()))
    )
  );

drop policy if exists "Admins manage inbox items" on public.teacher_inbox_items;
create policy "Admins manage inbox items" on public.teacher_inbox_items
  for all to authenticated
  using (public.is_authorized_admin())
  with check (public.is_authorized_admin());

drop policy if exists "Inbox status visible to admins and owner" on public.teacher_inbox_status;
create policy "Inbox status visible to admins and owner" on public.teacher_inbox_status
  for select to authenticated using (
    public.is_authorized_admin() or teacher_id = (select auth.uid())
  );

drop policy if exists "Teachers manage own inbox status" on public.teacher_inbox_status;
create policy "Teachers manage own inbox status" on public.teacher_inbox_status
  for all to authenticated
  using (public.is_authorized_admin() or teacher_id = (select auth.uid()))
  with check (public.is_authorized_admin() or teacher_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Notification trigger
-- ---------------------------------------------------------------------------
create or replace function public.on_teacher_inbox_item()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_body text;
begin
  v_title := case new.type
    when 'TASK' then 'New task from admin: ' || new.title
    when 'PDF' then 'New PDF from admin: ' || new.title
    when 'NOTE' then 'New note from admin: ' || new.title
    else 'New message from admin: ' || new.title
  end;
  v_body := left(coalesce(nullif(new.body, ''), new.file_name, 'Open your inbox to view it.'), 180);

  if new.recipient_id is null then
    insert into public.notifications (user_id, title, body, link, type)
    select tp.user_id, v_title, v_body, '/teacher/inbox', 'admin_inbox'
    from public.teacher_profiles tp
    where tp.is_teacher = true and tp.status = 'ACTIVE';
  else
    insert into public.notifications (user_id, title, body, link, type)
    values (new.recipient_id, v_title, v_body, '/teacher/inbox', 'admin_inbox');
  end if;

  return new;
end;
$$;

drop trigger if exists teacher_inbox_items_touch_updated_at on public.teacher_inbox_items;
create trigger teacher_inbox_items_touch_updated_at
  before update on public.teacher_inbox_items
  for each row execute function public.touch_updated_at();

drop trigger if exists teacher_inbox_items_notify on public.teacher_inbox_items;
create trigger teacher_inbox_items_notify
  after insert on public.teacher_inbox_items
  for each row execute function public.on_teacher_inbox_item();

drop trigger if exists teacher_inbox_items_audit on public.teacher_inbox_items;
create trigger teacher_inbox_items_audit
  after insert or update or delete on public.teacher_inbox_items
  for each row execute function public.audit_row_change();

commit;
