-- Add optional gallery password protection and link expiry to events.

alter table public.events
  add column if not exists gallery_password_hash text,
  add column if not exists gallery_expires_at timestamptz;
