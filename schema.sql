-- =====================================================================
-- CITYMASH - ساختار کامل دیتابیس Supabase
-- این فایل را یک‌بار در Supabase > SQL Editor اجرا کنید (Run).
-- اجرای دوباره آن مشکلی ایجاد نمی‌کند (idempotent).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) جدول مدیران
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
-- عمداً هیچ Policy ای ندارد: هیچ‌کس از بیرون نمی‌تواند آن را بخواند یا تغییر دهد.
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) تنظیمات سایت (یک ردیف)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  voting_enabled boolean not null default true,
  messages_enabled boolean not null default true
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

alter table public.settings enable row level security;
grant select on public.settings to anon, authenticated;
grant update on public.settings to authenticated;

drop policy if exists "settings_read" on public.settings;
create policy "settings_read" on public.settings
  for select to anon, authenticated using (true);

drop policy if exists "settings_admin_update" on public.settings;
create policy "settings_admin_update" on public.settings
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 3) عکس‌ها
-- ---------------------------------------------------------------------
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);
alter table public.photos enable row level security;
grant select on public.photos to anon, authenticated;
grant insert, update, delete on public.photos to authenticated;

drop policy if exists "photos_read" on public.photos;
create policy "photos_read" on public.photos
  for select to anon, authenticated using (true);

drop policy if exists "photos_admin_insert" on public.photos;
create policy "photos_admin_insert" on public.photos
  for insert to authenticated with check (public.is_admin());

drop policy if exists "photos_admin_update" on public.photos;
create policy "photos_admin_update" on public.photos
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "photos_admin_delete" on public.photos;
create policy "photos_admin_delete" on public.photos
  for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 4) رأی‌ها (کاملاً خصوصی؛ فقط از طریق تابع‌ها قابل دسترسی)
--    هر دستگاه (کاربر ناشناس Supabase) فقط یک رأی دارد.
-- ---------------------------------------------------------------------
create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  voter_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint votes_one_per_voter unique (voter_id)
);
create index if not exists votes_photo_idx on public.votes (photo_id);

alter table public.votes enable row level security;
revoke all on public.votes from anon, authenticated;
-- هیچ Policy ای تعریف نمی‌شود => هویت رأی‌دهندگان هرگز در دسترس عموم نیست.

-- نتایج عمومی (فقط تعداد، بدون هویت)
create or replace function public.photo_results()
returns table (photo_id uuid, vote_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, count(v.id)::bigint
  from public.photos p
  left join public.votes v on v.photo_id = p.id
  group by p.id;
$$;
grant execute on function public.photo_results() to anon, authenticated;

-- رأی فعلی همین کاربر
create or replace function public.my_vote()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select photo_id from public.votes where voter_id = auth.uid();
$$;
grant execute on function public.my_vote() to anon, authenticated;

-- ثبت یا تغییر رأی
create or replace function public.cast_vote(p_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not coalesce((select voting_enabled from public.settings where id = 1), false) then
    raise exception 'VOTING_DISABLED';
  end if;
  if not exists (select 1 from public.photos where id = p_photo_id) then
    raise exception 'PHOTO_NOT_FOUND';
  end if;

  insert into public.votes (photo_id, voter_id)
  values (p_photo_id, uid)
  on conflict (voter_id)
  do update set photo_id = excluded.photo_id, updated_at = now();
end;
$$;
grant execute on function public.cast_vote(uuid) to anon, authenticated;

-- پاک‌کردن همه رأی‌ها (فقط مدیر)
create or replace function public.reset_votes()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.votes where true;
end;
$$;
grant execute on function public.reset_votes() to authenticated;

-- ---------------------------------------------------------------------
-- 5) پیام‌های مثبت و ناشناس (نیازمند تأیید مدیر)
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  about text check (about is null or char_length(about) <= 40),
  body text not null check (char_length(body) between 3 and 280),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  sender_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_status_idx on public.messages (status, created_at desc);

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
-- ستون sender_id عمداً برای هیچ‌کس قابل خواندن نیست (ناشناس ماندن ارسال‌کننده)
grant select (id, about, body, status, created_at) on public.messages to anon, authenticated;
grant update (status) on public.messages to authenticated;
grant delete on public.messages to authenticated;

drop policy if exists "messages_read" on public.messages;
create policy "messages_read" on public.messages
  for select to anon, authenticated
  using (status = 'approved' or public.is_admin());

drop policy if exists "messages_admin_update" on public.messages;
create policy "messages_admin_update" on public.messages
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "messages_admin_delete" on public.messages;
create policy "messages_admin_delete" on public.messages
  for delete to authenticated using (public.is_admin());

-- ارسال پیام (تنها راه ثبت پیام)
create or replace function public.submit_message(p_about text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b text := btrim(coalesce(p_body, ''));
  a text := nullif(btrim(coalesce(p_about, '')), '');
  bad_pattern constant text := '(https?://|www\.|\.com|\.ir|\.net|@|t\.me)';
  digits_pattern constant text := '[0-9۰-۹٠-٩]{7,}';
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not coalesce((select messages_enabled from public.settings where id = 1), false) then
    raise exception 'MESSAGES_DISABLED';
  end if;
  if char_length(b) < 3 or char_length(b) > 280 then
    raise exception 'INVALID_LENGTH';
  end if;
  if a is not null and char_length(a) > 40 then
    raise exception 'INVALID_LENGTH';
  end if;
  -- جلوگیری از لینک، آیدی و شماره تلفن (اطلاعات شخصی)
  if b ~* bad_pattern or b ~ digits_pattern
     or (a is not null and (a ~* bad_pattern or a ~ digits_pattern)) then
    raise exception 'PERSONAL_INFO';
  end if;
  if exists (select 1 from public.messages
             where sender_id = uid and created_at > now() - interval '30 seconds') then
    raise exception 'TOO_FAST';
  end if;
  if (select count(*) from public.messages where sender_id = uid and status = 'pending') >= 3 then
    raise exception 'TOO_MANY_PENDING';
  end if;
  if (select count(*) from public.messages where status = 'pending') >= 300 then
    raise exception 'INBOX_FULL';
  end if;

  insert into public.messages (about, body, sender_id)
  values (a, b, uid);
end;
$$;
grant execute on function public.submit_message(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6) Storage: سطل (Bucket) عکس‌ها
--    خواندن عمومی؛ آپلود و حذف فقط برای مدیر
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "citymash_photos_read" on storage.objects;
create policy "citymash_photos_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'photos');

drop policy if exists "citymash_photos_admin_insert" on storage.objects;
create policy "citymash_photos_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and public.is_admin());

drop policy if exists "citymash_photos_admin_update" on storage.objects;
create policy "citymash_photos_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and public.is_admin())
  with check (bucket_id = 'photos' and public.is_admin());

drop policy if exists "citymash_photos_admin_delete" on storage.objects;
create policy "citymash_photos_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and public.is_admin());

-- پایان
