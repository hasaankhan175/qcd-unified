-- ============================================================================
-- ⚠️  DANGER — WIPES ALL APP DATA. Use ONLY to start over on a DEV/TEST project.
-- Deletes every table, function and policy created by migrations 0001–0009
-- (work orders, chat, files metadata, audit logs, profiles …).
-- Login accounts in Authentication → Users are NOT deleted.
-- Afterwards run migrations 0001–0009 again, then `npm run create-admin`.
-- ============================================================================
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'qcd\_%' loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

drop schema if exists private cascade;
drop schema if exists public cascade;
create schema public;

grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres, service_role;
alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;
