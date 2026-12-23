-- Hosted Auth may attach admin-supplied app metadata after the initial insert.
-- Ignore subsequent profile edits, refreshes and sign-ins.
create trigger g1_activate_metadata after update of raw_app_meta_data on auth.users
 for each row when (new.raw_app_meta_data->>'g1_activation' = 'true'
 and old.raw_app_meta_data->>'g1_activation' is distinct from 'true')
 execute function academy.activate();
