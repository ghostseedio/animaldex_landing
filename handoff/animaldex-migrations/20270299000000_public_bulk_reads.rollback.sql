-- Undo 20270299000000_public_bulk_reads.sql: the two functions go. The website falls back to today's reads by itself.
BEGIN;
DROP FUNCTION IF EXISTS public.get_public_species_sightings_all(integer);
DROP FUNCTION IF EXISTS public.voyage_population_events_v1(timestamptz, integer, text);
COMMIT;
