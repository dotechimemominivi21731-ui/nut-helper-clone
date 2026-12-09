-- PlantHelper backend — Supabase schema.
-- Run this in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Requires a Supabase free-tier project. No credit card needed for free tier.
-- Tables are owned by the backend (service-role key) only; the Android app
-- NEVER talks to Supabase directly — it only calls the Deno Deploy API.

-- ---------------------------------------------------------------- licenses
create table if not exists public.licenses (
  device_id    text primary key,
  code         text not null,
  status       text not null default 'active' check (status in ('active', 'revoked')),
  activated_at timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------- devices
create table if not exists public.devices (
  device_id  text primary key,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

-- ----------------------------------------------------------------- modules
create table if not exists public.modules (
  id           text primary key,
  name         text not null,
  version      text not null,
  sha256       text not null,
  signature    text,               -- base64 ECDSA signature over the zip bytes; null until signed
  storage_path text,               -- e.g. 'daily-checklist/0.1.0.zip' in bucket "modules"
  enabled      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Keep updated_at fresh on writes.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists licenses_touch on public.licenses;
create trigger licenses_touch before update on public.licenses
  for each row execute function public.touch_updated_at();

drop trigger if exists modules_touch on public.modules;
create trigger modules_touch before update on public.modules
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------- Row Level Security (RLS)
-- Principle: the app never gets a Supabase key at all. All reads/writes go
-- through the Deno backend with the SERVICE ROLE key, which bypasses RLS.
-- RLS is still enabled as a second layer so that the public anon key (if
-- one is ever issued for another purpose) cannot read or write anything.
alter table public.licenses enable row level security;
alter table public.devices  enable row level security;
alter table public.modules  enable row level security;

-- No policies are created on purpose: with RLS on and zero policies, the
-- anon/authenticated roles can do nothing. Service role bypasses RLS.
-- If you later need the manifest readable by another trusted service, add
-- a narrow SELECT policy for the modules table only, never for licenses.

-- ------------------------------------------- seed: the template module row
-- (sha256/signature are empty until the module is actually built + signed;
--  the API serves the built-in template entry in that case.)
-- The full 20-module placeholder catalog lives in supabase/seed_modules.sql
-- (generated from feature-names.txt); run it after this file if you want
-- the catalog rows in the database too.
insert into public.modules (id, name, version, sha256, signature, storage_path, enabled)
values ('daily-checklist', '每日任务清单', '0.1.0', '', null, null, true)
on conflict (id) do nothing;
