-- Performance indexes and data-integrity constraints for StudioSelect.

create index if not exists idx_events_studio_created
  on public.events (studio_id, created_at desc);

create index if not exists idx_event_photos_event_created
  on public.event_photos (event_id, created_at desc);

create index if not exists idx_selections_event_id
  on public.selections (event_id);

create unique index if not exists uq_selections_event_photo
  on public.selections (event_id, photo_id);
