-- =====================================================================
-- Brings an existing database up to date with supabase/schema.sql.
-- Run it in the Supabase SQL Editor after updating the code.
-- It only adds what is missing, so it is safe to run more than once.
-- (A brand-new database only needs schema.sql.)
-- =====================================================================

-- Tournament logo and background image, uploaded under Editions in the admin.
alter table public.editions add column if not exists logo_url text;
alter table public.editions add column if not exists background_url text;

-- Uploads are capped at 500 KB and images only, to stay inside the free plan's storage.
update storage.buckets
set file_size_limit = 512000,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml']
where id = 'media';

-- Make the API notice the new columns straight away.
notify pgrst, 'reload schema';
