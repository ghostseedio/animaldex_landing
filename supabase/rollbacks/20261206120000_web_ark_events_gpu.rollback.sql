-- Rollback of 20261206120000_web_ark_events_gpu.sql: the column goes (the opens stay; the server writes them without it).
begin;
alter table public.web_ark_events drop column if exists gpu;
commit;
