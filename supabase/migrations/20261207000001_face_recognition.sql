-- Enable pgvector and create photo_faces table for face recognition search.

create extension if not exists vector;

create table if not exists public.photo_faces (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  photo_id uuid not null references public.event_photos(id) on delete cascade,
  embedding vector(128) not null,
  box jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_photo_faces_event_id
  on public.photo_faces (event_id);

create index if not exists idx_photo_faces_photo_id
  on public.photo_faces (photo_id);

create index if not exists idx_photo_faces_embedding_l2
  on public.photo_faces using hnsw (embedding vector_l2_ops);

alter table public.photo_faces enable row level security;

create policy "Studio owners can view photo faces"
  on public.photo_faces
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = photo_faces.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create policy "Studio owners can add photo faces"
  on public.photo_faces
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = photo_faces.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create policy "Studio owners can delete photo faces"
  on public.photo_faces
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.events e
      join public.studios s on s.id = e.studio_id
      where e.id = photo_faces.event_id
        and s.owner_user_id = (select auth.uid())
    )
  );

create or replace function public.match_event_faces(
  p_event_id uuid,
  p_query_embedding vector(128),
  p_max_distance float8 default 0.68,
  p_match_count int default 500
)
returns table (
  photo_id uuid,
  distance float8
)
language sql
stable
as $$
  select distinct on (pf.photo_id)
    pf.photo_id,
    (pf.embedding <-> p_query_embedding)::float8 as distance
  from public.photo_faces pf
  where pf.event_id = p_event_id
    and (pf.embedding <-> p_query_embedding) <= p_max_distance
  order by pf.photo_id, (pf.embedding <-> p_query_embedding) asc
  limit p_match_count;
$$;
