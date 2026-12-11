-- =====================================================================
--  Prep Tracker · 04 · MAKE ME ADMIN
--  1. Add yourself first: Authentication → Users → Add user (tick Auto confirm).
--  2. Put YOUR email between the quotes below, then Run.
-- =====================================================================
update public.profiles
set is_admin = true, active = true, name = 'Iván'
where lower(email) = lower('YOUR-EMAIL@example.com');

-- Check: you should see one row with is_admin = true
select email, name, is_admin, active from public.profiles order by created_at;
