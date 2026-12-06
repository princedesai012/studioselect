-- Add guest delivery link token, 6-digit PIN hash, and expiry to events.

alter table public.events
  add column if not exists guest_token_hash text unique,
  add column if not exists guest_pin_hash text,
  add column if not exists guest_expires_at timestamptz;
