-- Support manually uploading photos directly to a Guest Gallery
-- without adding them to the couple's client proofing selection gallery.

alter table public.event_photos
  add column if not exists is_guest_only boolean not null default false;

create index if not exists idx_event_photos_event_guest
  on public.event_photos (event_id, is_guest_only);
