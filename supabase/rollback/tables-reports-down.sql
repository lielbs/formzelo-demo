-- Rollback of 20261129120000_tables_reports.sql (read-only function, no data).
begin;
drop function if exists public.tables_report(uuid, date, date);
delete from supabase_migrations.schema_migrations where version = '20261129120000';
commit;
