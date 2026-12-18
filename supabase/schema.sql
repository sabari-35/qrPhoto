-- Imagekit Event Photography & Face-Match QR Schema
-- Run this entire script in your Supabase SQL Editor

create extension if not exists vector;

-- 1. Events managed by photographers
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid references auth.users(id) on delete cascade not null,
  slug text unique not null,
  title text not null,
  venue text,
  event_date date,
  pin_hash text,
  match_threshold float8 not null default 0.56,
  live_mode boolean not null default true,
  allow_zip boolean not null default true,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

-- 2. Uploaded & compressed event photos
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade not null,
  storage_path_hd text not null,
  storage_path_thumb text not null,
  original_name text,
  width int,
  height int,
  size_bytes int not null default 0,
  faces_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists photos_event_idx on public.photos(event_id);

-- 3. Extracted 128-D face descriptors per photo
create table if not exists public.photo_faces (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid references public.photos(id) on delete cascade not null,
  event_id uuid references public.events(id) on delete cascade not null,
  embedding vector(128) not null,
  det_score float8 not null default 0.9,
  bbox jsonb,
  created_at timestamptz not null default now()
);

create index if not exists photo_faces_event_idx on public.photo_faces(event_id);
create index if not exists photo_faces_embedding_hnsw
  on public.photo_faces using hnsw (embedding vector_l2_ops);

-- 4. Guest Personal QR Passes (stores mathematical vector only, never raw selfie)
create table if not exists public.guest_passes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade not null,
  pass_code text unique not null,
  guest_name text,
  guest_embedding vector(128) not null,
  excluded_photo_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists guest_passes_event_idx on public.guest_passes(event_id);

-- 5. Fast similarity RPC (Euclidean distance for 128-D face descriptors)
create or replace function public.match_event_faces(
  p_event_id uuid,
  p_query_embedding vector(128),
  p_max_distance float8 default 0.56,
  p_excluded_ids uuid[] default '{}'
)
returns table (
  photo_id uuid,
  distance float8,
  storage_path_hd text,
  storage_path_thumb text,
  original_name text,
  width int,
  height int,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id as photo_id,
    min(pf.embedding <-> p_query_embedding) as distance,
    p.storage_path_hd,
    p.storage_path_thumb,
    p.original_name,
    p.width,
    p.height,
    p.created_at
  from public.photo_faces pf
  join public.photos p on p.id = pf.photo_id
  where pf.event_id = p_event_id
    and not (p.id = any(coalesce(p_excluded_ids, '{}')))
    and (pf.embedding <-> p_query_embedding) <= p_max_distance
  group by p.id, p.storage_path_hd, p.storage_path_thumb, p.original_name, p.width, p.height, p.created_at
  order by min(pf.embedding <-> p_query_embedding) asc;
$$;

-- 6. Row Level Security
alter table public.events enable row level security;
alter table public.photos enable row level security;
alter table public.photo_faces enable row level security;
alter table public.guest_passes enable row level security;

-- Photographers manage their own events
drop policy if exists "Photographers manage own events" on public.events;
create policy "Photographers manage own events"
  on public.events for all
  using (auth.uid() = photographer_id)
  with check (auth.uid() = photographer_id);

-- Photographers manage photos of their own events
drop policy if exists "Photographers manage own photos" on public.photos;
create policy "Photographers manage own photos"
  on public.photos for all
  using (
    exists (
      select 1 from public.events e
      where e.id = photos.event_id and e.photographer_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = photos.event_id and e.photographer_id = auth.uid()
    )
  );

-- Photographers manage face vectors of their own events
drop policy if exists "Photographers manage own photo_faces" on public.photo_faces;
create policy "Photographers manage own photo_faces"
  on public.photo_faces for all
  using (
    exists (
      select 1 from public.events e
      where e.id = photo_faces.event_id and e.photographer_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = photo_faces.event_id and e.photographer_id = auth.uid()
    )
  );

-- Photographers can view/purge guest passes for their own events
drop policy if exists "Photographers view own guest_passes" on public.guest_passes;
create policy "Photographers view own guest_passes"
  on public.guest_passes for select
  using (
    exists (
      select 1 from public.events e
      where e.id = guest_passes.event_id and e.photographer_id = auth.uid()
    )
  );

-- 7. Private Storage Bucket for event photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-photos',
  'event-photos',
  false,
  10485760,
  array['image/jpeg', 'image/webp', 'image/png']
)
on conflict (id) do nothing;

-- Photographers can upload/read/delete inside their own user folder (<user_id>/...)
drop policy if exists "Photographers manage own event storage" on storage.objects;
create policy "Photographers manage own event storage"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'event-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'event-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
