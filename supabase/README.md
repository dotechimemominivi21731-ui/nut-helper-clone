# Supabase setup

## 1. Create the project

- Sign up at supabase.com with an email (free tier, no credit card).
- New project, pick a region close to your users (Singapore is a good
  default for this project), set a database password and store it in a
  password manager — you will need it only for the dashboard.

## 2. Run the schema

- Dashboard -> SQL Editor -> New query -> paste
  `supabase/schema.sql` -> Run. It creates `licenses`, `devices`,
  `modules`, the `touch_updated_at` trigger, enables RLS on all three
  tables, and seeds the template module row.

## 3. Storage bucket for module packages

- Dashboard -> Storage -> New bucket:
  - Name: `modules`
  - Public bucket: **ON** (the Android app downloads zips from the
    public URL the API returns; the zip itself is protected by the
    SHA-256 + ECDSA signature check, not by bucket secrecy).
- Upload a signed module zip, e.g. path `daily-checklist/0.1.0.zip`.
- File size: module zips are small (JSON + scripts); the free tier's
  1 GB of file storage is plenty for dozens of modules.

## 4. Keys (where they go)

- Dashboard -> Settings -> API:
  - `Project URL` -> Deno Deploy env var `SUPABASE_URL`
  - `service_role` key -> Deno Deploy env var
    `SUPABASE_SERVICE_ROLE_KEY`
- **Never** put the service-role key in the app, in the repo, or in
  the manifest. It bypasses RLS and can read/write every table.
- The `anon` key is not used by this project at all.

## 5. RLS notes

- RLS is enabled on all tables with **zero policies**. That means the
  anon/authenticated roles can do nothing, even if an anon key leaks.
- All backend access uses the service-role key, which bypasses RLS.
- The Android app has no Supabase credentials whatsoever; it only calls
  the Deno API (`/api/modules/manifest`, `/api/license/*`), which is
  the only thing allowed to touch the database.

## 6. Free-tier limits to watch

- 500 MB database, 1 GB file storage, 5 GB egress/month, 2 projects.
- **Projects auto-pause after 7 days of inactivity** — log in to the
  dashboard and resume the project if the API starts failing after a
  quiet week. A small scheduled health-check ping (e.g. a cron hitting
  `/api/health` weekly) is not enough on its own; Supabase counts
  project activity, so open the dashboard at least once a week until
  the app has regular users.
