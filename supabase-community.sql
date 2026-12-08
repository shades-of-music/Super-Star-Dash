-- Run in the Supabase SQL Editor to enable or update the community features.

create table if not exists public.player_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  country text check (country is null or char_length(country) between 2 and 60),
  avatar_path text,
  last_seen_at timestamptz not null default now(),
  check (avatar_path is null or avatar_path = user_id::text || '/avatar')
);

create unique index if not exists player_profiles_display_name_unique_idx
  on public.player_profiles (lower(btrim(display_name)));

alter table public.player_profiles enable row level security;
drop policy if exists "Signed-in players can view profiles" on public.player_profiles;
create policy "Signed-in players can view profiles"
  on public.player_profiles for select to authenticated
  using (true);

drop policy if exists "Players can create their own profile" on public.player_profiles;
create policy "Players can create their own profile"
  on public.player_profiles for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Players can update their own profile" on public.player_profiles;
create policy "Players can update their own profile"
  on public.player_profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (avatar_path is null or avatar_path = auth.uid()::text || '/avatar')
  );

create table if not exists public.admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE
);

create policy "Admins can insert" ON public.your_table
  FOR INSERT TO authenticated
  WITH CHECK (exists (SELECT 1 FROM public.admins WHERE user_id = auth.uid()));

create policy "Admins can select all" ON public.your_table
  FOR SELECT TO authenticated
  USING (exists (SELECT 1 FROM public.admins WHERE user_id = auth.uid()));

create table if not exists public.player_scores (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  best_score integer not null check (best_score >= 0),
  updated_at timestamptz not null default now()
);

alter table public.player_scores enable row level security;

drop policy if exists "Scores are public" on public.player_scores;
create policy "Scores are public"
  on public.player_scores for select
  using (true);

drop policy if exists "Players can add their own score" on public.player_scores;
create policy "Players can add their own score"
  on public.player_scores for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Players can update their own score" on public.player_scores;
create policy "Players can update their own score"
  on public.player_scores for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.keep_highest_player_score()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The server owns updated_at so it can't be backdated to win leaderboard ties.
  if tg_op = 'INSERT' then
    new.updated_at := now();
    return new;
  end if;

  if new.best_score > old.best_score then
    new.updated_at := now();
  else
    -- Not a new best: keep the old score and the time it was first reached.
    new.best_score := old.best_score;
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_highest_player_score on public.player_scores;
create trigger keep_highest_player_score
  before insert or update on public.player_scores
  for each row execute function public.keep_highest_player_score();
revoke all on function public.keep_highest_player_score() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Signed-in players can view profile photos" on storage.objects;
create policy "Signed-in players can view profile photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos');

drop policy if exists "Players can upload their own profile photo" on storage.objects;
create policy "Players can upload their own profile photo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and storage.filename(name) = 'avatar'
  );

drop policy if exists "Players can update their own profile photo" on storage.objects;
create policy "Players can update their own profile photo"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and storage.filename(name) = 'avatar'
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and storage.filename(name) = 'avatar'
  );

drop policy if exists "Players can delete their own profile photo" on storage.objects;
create policy "Players can delete their own profile photo"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and storage.filename(name) = 'avatar'
  );

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  message text not null,
  image_path text,
  created_at timestamptz not null default now()
);

alter table public.chat_messages add column if not exists image_path text;
alter table public.chat_messages drop constraint if exists chat_messages_message_check;
alter table public.chat_messages drop constraint if exists chat_messages_message_or_image_check;
alter table public.chat_messages
  add constraint chat_messages_message_or_image_check
  check (
    char_length(message) <= 300
    and (
      btrim(message) <> ''
      or (image_path is not null and btrim(message) = '')
    )
    and (
      image_path is null
      or left(image_path, char_length(user_id::text) + 1) = user_id::text || '/'
    )
  );

create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at desc);
create index if not exists chat_messages_user_created_idx
  on public.chat_messages (user_id, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "Chat messages are public" on public.chat_messages;
create policy "Chat messages are public"
  on public.chat_messages for select
  using (true);

drop policy if exists "Signed-in players can post messages" on public.chat_messages;
create policy "Signed-in players can post messages"
  on public.chat_messages for insert to authenticated
  with check (
    auth.uid() = user_id
    and (
      image_path is null
      or split_part(image_path, '/', 1) = auth.uid()::text
    )
  );

drop policy if exists "Players can delete their own messages" on public.chat_messages;
create policy "Players can delete their own messages"
  on public.chat_messages for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Players can update their own chat display names" on public.chat_messages;
drop trigger if exists prevent_chat_message_edits on public.chat_messages;
drop function if exists public.prevent_chat_message_edits();
revoke update on public.chat_messages from authenticated;
revoke update (display_name) on public.chat_messages from authenticated;

create or replace function public.sync_chat_message_display_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.display_name is not distinct from old.display_name then
    return new;
  end if;

  update public.chat_messages
    set display_name = new.display_name
    where user_id = new.user_id
      and display_name is distinct from new.display_name;

  update public.player_scores
    set display_name = new.display_name
    where user_id = new.user_id
      and display_name is distinct from new.display_name;

  return new;
end;
$$;

-- Use the player's profile name for new chat messages and scores,
-- so nobody can post under someone else's name.
create or replace function public.use_profile_display_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
begin
  select display_name into profile_name
    from public.player_profiles
    where user_id = new.user_id;

  if profile_name is not null then
    new.display_name := profile_name;
  end if;

  return new;
end;
$$;

drop trigger if exists use_profile_display_name on public.chat_messages;
create trigger use_profile_display_name
  before insert on public.chat_messages
  for each row execute function public.use_profile_display_name();

drop trigger if exists use_profile_display_name on public.player_scores;
create trigger use_profile_display_name
  before insert or update on public.player_scores
  for each row execute function public.use_profile_display_name();
revoke all on function public.use_profile_display_name() from public, anon, authenticated;

drop trigger if exists sync_chat_message_display_names on public.player_profiles;
create trigger sync_chat_message_display_names
  after insert or update on public.player_profiles
  for each row execute function public.sync_chat_message_display_names();
revoke all on function public.sync_chat_message_display_names() from public, anon, authenticated;

update public.chat_messages as messages
  set display_name = profiles.display_name
  from public.player_profiles as profiles
  where profiles.user_id = messages.user_id
    and messages.display_name is distinct from profiles.display_name;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-images',
  'chat-images',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Players can upload their own chat images" on storage.objects;
create policy "Players can upload their own chat images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Players can delete their own chat images" on storage.objects;
create policy "Players can delete their own chat images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create or replace function public.enforce_chat_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest_message_at timestamptz;
begin
  perform 1 from auth.users where id = new.user_id for update;
  select created_at into latest_message_at
    from public.chat_messages
    where user_id = new.user_id
    order by created_at desc
    limit 1;

  if latest_message_at is not null and latest_message_at > now() - interval '3 seconds' then
    raise exception 'Please wait before sending another message.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_chat_rate_limit on public.chat_messages;
create trigger enforce_chat_rate_limit
  before insert on public.chat_messages
  for each row execute function public.enforce_chat_rate_limit();
revoke all on function public.enforce_chat_rate_limit() from public, anon, authenticated;

create table if not exists public.chat_reports (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, reporter_id)
);

alter table public.chat_reports enable row level security;

drop policy if exists "Players can report other players' messages" on public.chat_reports;
create policy "Players can report other players' messages"
  on public.chat_reports for insert to authenticated
  with check (
    auth.uid() = reporter_id
    and reporter_id <> (select user_id from public.chat_messages where id = message_id)
  );

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  message text not null,
  image_path text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

alter table public.direct_messages add column if not exists image_path text;
alter table public.direct_messages add column if not exists read_at timestamptz;
alter table public.direct_messages drop constraint if exists direct_messages_message_check;
alter table public.direct_messages
  add constraint direct_messages_message_check
  check (
    char_length(message) <= 1000
    and (btrim(message) <> '' or image_path is not null)
    and (
      image_path is null
      or left(image_path, char_length(sender_id::text) + 1) = sender_id::text || '/'
    )
  );

create index if not exists direct_messages_sender_created_idx
  on public.direct_messages (sender_id, created_at desc);
create index if not exists direct_messages_recipient_created_idx
  on public.direct_messages (recipient_id, created_at desc);
create index if not exists direct_messages_image_path_idx
  on public.direct_messages (image_path)
  where image_path is not null;
create index if not exists direct_messages_unread_idx
  on public.direct_messages (recipient_id, sender_id)
  where read_at is null;

alter table public.direct_messages enable row level security;

drop policy if exists "Players can read their direct messages" on public.direct_messages;
create policy "Players can read their direct messages"
  on public.direct_messages for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Players can send direct messages" on public.direct_messages;
create policy "Players can send direct messages"
  on public.direct_messages for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> recipient_id);

drop policy if exists "Players can delete their own direct messages" on public.direct_messages;
create policy "Players can delete their own direct messages"
  on public.direct_messages for delete to authenticated
  using (auth.uid() = sender_id);

drop policy if exists "Recipients can mark direct messages as read" on public.direct_messages;
create policy "Recipients can mark direct messages as read"
  on public.direct_messages for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

create or replace function public.stamp_direct_message_read_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.read_at is null and new.read_at is not null then
    new.read_at := now();
  else
    new.read_at := old.read_at;
  end if;

  return new;
end;
$$;

drop trigger if exists stamp_direct_message_read_at on public.direct_messages;
create trigger stamp_direct_message_read_at
  before update of read_at on public.direct_messages
  for each row execute function public.stamp_direct_message_read_at();
revoke all on function public.stamp_direct_message_read_at() from public, anon, authenticated;

create or replace function public.enforce_direct_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest_message_at timestamptz;
begin
  perform 1 from auth.users where id = new.sender_id for update;
  select created_at into latest_message_at
    from public.direct_messages
    where sender_id = new.sender_id
    order by created_at desc
    limit 1;

  if latest_message_at is not null and latest_message_at > now() - interval '3 seconds' then
    raise exception 'Please wait before sending another message.';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_direct_message_rate_limit on public.direct_messages;
create trigger enforce_direct_message_rate_limit
  before insert on public.direct_messages
  for each row execute function public.enforce_direct_message_rate_limit();
revoke all on function public.enforce_direct_message_rate_limit() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'direct-message-images',
  'direct-message-images',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Conversation participants can view direct message images" on storage.objects;
create policy "Conversation participants can view direct message images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'direct-message-images'
    and exists (
      select 1
      from public.direct_messages as messages
      where messages.image_path = storage.objects.name
        and (auth.uid() = messages.sender_id or auth.uid() = messages.recipient_id)
    )
  );

drop policy if exists "Players can upload their own direct message images" on storage.objects;
create policy "Players can upload their own direct message images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'direct-message-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.direct_messages as messages
      where messages.image_path = storage.objects.name
        and messages.sender_id = auth.uid()
    )
  );

drop policy if exists "Players can delete their own direct message images" on storage.objects;
create policy "Players can delete their own direct message images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'direct-message-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

grant usage on schema public to anon, authenticated;
grant select on public.player_scores to anon, authenticated;
grant insert, update on public.player_scores to authenticated;
grant select, insert, update on public.player_profiles to authenticated;
grant select on public.chat_messages to anon, authenticated;
grant insert, delete on public.chat_messages to authenticated;
grant insert on public.chat_reports to authenticated;
revoke all on public.direct_messages from anon, authenticated;
grant select, insert, delete on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;
