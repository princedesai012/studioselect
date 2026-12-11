-- Store canonical share tokens & guest PIN on events so each event keeps
-- one consistent selection link and one consistent guest link + PIN unless explicitly regenerated.

alter table public.events
  add column if not exists gallery_token text,
  add column if not exists guest_token text,
  add column if not exists guest_pin text;
