-- Ceremony / Album Sub-Folders for organizing event photos into sections
-- (e.g., Haldi, Sangeet, Wedding, Reception) with optional per-section limits.

create table if not exists public.event_folders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  sort_order int4 not null default 0,
  selection_limit int4,
  created_at timestamptz not null default now(),
  constraint event_folders_unique_name unique (event_id, name),
  constraint event_folders_positive_limit check (selection_limit is null or selection_limit > 0)
);

alter table public.event_photos
  add column if not exists folder_id uuid references public.event_folders(id) on delete set null;

create index if not exists idx_event_folders_event_id
  on public.event_folders (event_id, sort_order, created_at);

create index if not exists idx_event_photos_event_folder
  on public.event_photos (event_id, folder_id);

alter table public.event_folders enable row level security;

create policy "Studio owners can view event folders"
  on public.event_folders
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = event_folders.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create policy "Studio owners can create event folders"
  on public.event_folders
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = event_folders.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create policy "Studio owners can update event folders"
  on public.event_folders
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = event_folders.event_id
        and s.owner_user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = event_folders.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create policy "Studio owners can delete event folders"
  on public.event_folders
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = event_folders.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );
