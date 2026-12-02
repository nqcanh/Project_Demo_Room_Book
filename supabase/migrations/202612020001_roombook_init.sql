-- RoomBook MVP initial schema for Supabase PostgreSQL
-- Requires btree_gist for exclusion constraint preventing concurrent overlapping bookings

create extension if not exists btree_gist;

create table if not exists public.rooms (
  id text primary key,
  name text not null,
  capacity int not null check (capacity > 0),
  location text not null
);

insert into public.rooms (id, name, capacity, location)
values
  ('a', 'Phòng A', 6, 'Tầng 2'),
  ('b', 'Phòng B', 10, 'Tầng 2'),
  ('c', 'Phòng C', 4, 'Tầng 3')
on conflict (id) do nothing;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.rooms(id),
  user_id uuid not null references auth.users(id),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (end_at > start_at),
  constraint bookings_no_overlapping_active
    exclude using gist (
      room_id with =,
      tstzrange(start_at, end_at, '[)') with &&
    )
    where (status = 'active')
);

create index if not exists idx_bookings_user_start
  on public.bookings (user_id, start_at desc);

create index if not exists idx_bookings_active_window
  on public.bookings (start_at, end_at)
  where (status = 'active');

alter table public.rooms enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "Rooms are publicly readable" on public.rooms;
create policy "Rooms are publicly readable"
  on public.rooms
  for select
  using (true);

-- Direct client writes to public.bookings are intentionally denied by RLS;
-- all mutations go through authenticated Vercel Serverless APIs.
