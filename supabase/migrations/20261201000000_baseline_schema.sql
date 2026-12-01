-- Baseline schema matching the existing StudioSelect Supabase database.

create table if not exists public.studios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_user_id uuid not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  client_name text not null,
  client_email text,
  event_name text not null,
  event_date date,
  selection_limit int4 not null default 100,
  status text not null default 'draft',
  gallery_token_hash text unique,
  selection_submitted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.event_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes int8 not null,
  created_at timestamptz not null default now()
);

create table if not exists public.selections (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  photo_id uuid not null references public.event_photos(id) on delete cascade,
  selected_at timestamptz not null default now()
);

alter table public.studios enable row level security;
alter table public.events enable row level security;
alter table public.event_photos enable row level security;
alter table public.selections enable row level security;
