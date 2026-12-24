-- Two public reads the website asks for in bulk, instead of one species or one page of the log at a time.
--
-- WHY. In the 24 hours to 2026-12-24 07:30 UTC the website's image builds made 92% of all calls to
-- get_public_species_sightings and get_public_wildlife_guides, one call per animal page, and the Ark's 7-day window
-- asked for 30 pages of voyage_events_since_v1 at once, which the 3 s limit of `anon` cut off.
--
-- 1. get_public_species_sightings_all(p_limit): every species that has a sighting, in one answer, keyed by species id.
--    Each value IS today's get_public_species_sightings answer (this function calls it), so what the public may see
--    (threatened species: countries only, hidden locations, captive places) is decided in one place, as now.
-- 2. voyage_population_events_v1(p_since, p_limit, p_voyage): the event log cut to the rows that change who is aboard
--    (arrivals, births, returns, meals and the ways to leave) and to the fields the counts read. Same paging as
--    voyage_events_since_v1 (next_since, more; never cut inside a commit) and nothing it does not already send.
--
-- SAFE TO APPLY AT ANY TIME. It only adds two read-only functions: no table, index, policy or existing function
-- changes. The website works before it (it asks as it does today) and starts using it by itself: the sightings in its
-- next build, the log within an hour.
-- Rollback: 20270299000000_public_bulk_reads.rollback.sql. Steps: PUBLIC-BULK-READS.md.

BEGIN;

-- (Its own time limit, as voyage_population_history_v1 has: 1.3 s for 476 species on 2026-12-24, and it grows with them.
-- Only the website's builds ask, once per build process; the 3 s of `anon` are meant for a visitor's read.)
CREATE OR REPLACE FUNCTION public.get_public_species_sightings_all(p_limit integer DEFAULT 8)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET statement_timeout = '8s'
AS $$
    WITH seen AS MATERIALIZED (
        -- A wide net on purpose: any species on a public wild capture with a place. Today's function decides the rest.
        SELECT DISTINCT ar.species_profile_id AS id
        FROM public.captures c
        JOIN public.analysis_results ar ON ar.capture_id = c.id
        WHERE c.is_discoverable
          AND c.status = 'ready'
          AND c.merged_into_capture_id IS NULL
          AND c.location_lat IS NOT NULL
          AND ar.species_profile_id IS NOT NULL
          AND public.guide_capture_is_qualifying_wild(c.id)
    ), subjects AS MATERIALIZED (
        SELECT id FROM seen
        UNION
        SELECT sp.canonical_species_profile_id
        FROM seen
        JOIN public.species_profiles sp ON sp.id = seen.id
        WHERE sp.canonical_species_profile_id IS NOT NULL
    ), pages AS MATERIALIZED (
        -- Every id a page may ask with, and the species today's function answers about for it.
        SELECT sp.id, COALESCE(public.guide_canonical_terminal_species_id(sp.id), sp.id) AS subject_id
        FROM public.species_profiles sp
    ), answers AS MATERIALIZED (
        -- One call per subject, asked as one of its own pages would ask.
        SELECT p.subject_id, public.get_public_species_sightings((array_agg(p.id))[1], p_limit) AS answer
        FROM pages p
        JOIN subjects s ON s.id = p.subject_id
        GROUP BY p.subject_id
    )
    SELECT COALESCE(jsonb_object_agg(p.id, a.answer), '{}'::jsonb)
    FROM pages p
    JOIN answers a ON a.subject_id = p.subject_id
    WHERE (a.answer ->> 'sightingCount')::integer > 0;
$$;

COMMENT ON FUNCTION public.get_public_species_sightings_all(integer) IS
    'Every species with a public wild sighting: {species_profile_id: get_public_species_sightings(id, p_limit)}. '
    'For the website''s builds, which asked once per animal page. A species that is missing has no sightings.';

REVOKE ALL ON FUNCTION public.get_public_species_sightings_all(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_species_sightings_all(integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.voyage_population_events_v1(
    p_since timestamptz,
    p_limit integer DEFAULT 5000,
    p_voyage text DEFAULT 'first'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_voyage uuid;
    v_since timestamptz := COALESCE(p_since, now() - interval '1 day');
    v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 5000), 5000));
    v_kinds constant text[] := ARRAY['arrival', 'birth', 'revived', 'meal', 'eaten', 'death_old', 'starved', 'swatted'];
    -- (A wounded escape or a rescue takes an animal off the Ark only while this rule is on: voyage_events_since_v1_broods.)
    v_escape boolean := COALESCE(public.voyage_hearts_rules_v1() ->> 'escape', '') = 'true';
    v_islands boolean := public.voyage_islands_on();
    v_cut timestamptz;
    v_found integer;
    v_events jsonb;
BEGIN
    SELECT v.id INTO v_voyage FROM public.voyages v WHERE v.slug = p_voyage;
    IF v_voyage IS NULL THEN
        RETURN NULL;
    END IF;

    -- The at of the p_limit-th row that counts: everything up to and including it.
    SELECT max(q.at), count(*) INTO v_cut, v_found
      FROM (SELECT e.at FROM public.voyage_events e
             WHERE e.voyage_id = v_voyage AND e.at > v_since
               AND (e.kind = ANY (v_kinds)
                    OR (v_escape AND ((e.kind = 'escaped' AND e.payload ->> 'wounded' = 'true')
                                      OR (e.kind = 'fed' AND e.payload ->> 'rescued' = 'true'))))
             ORDER BY e.at, e.id LIMIT v_limit) q;

    SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', e.id,
               'kind', e.kind,
               'at', to_char(e.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
               'species_profile_id', e.species_profile_id,
               'animal', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object(
                             'id', a.id, 'species_profile_id', a.species_profile_id, 'status', a.status,
                             'island', CASE WHEN v_islands THEN a.island END, 'area', a.area) END,
               'other', CASE WHEN o.id IS NOT NULL THEN jsonb_build_object(
                             'id', o.id, 'species_profile_id', o.species_profile_id) END,
               -- A meal's hunt is a flag here (the home page only asks whether hunts have begun).
               'encounter', CASE WHEN e.kind = 'meal' AND jsonb_typeof(e.payload -> 'encounter') = 'object' THEN true END,
               'unknown', CASE WHEN e.kind = 'death_old' AND e.payload ->> 'unknown' = 'true' THEN true END,
               'closeCall', CASE WHEN e.kind = 'death_old' AND e.payload ->> 'unknown' = 'true'
                                  AND e.payload ->> 'closeCall' = 'true' THEN true END,
               'wounded', CASE WHEN e.kind = 'escaped' THEN true END,
               'rescued', CASE WHEN e.kind = 'fed' THEN true END
           )) ORDER BY e.at, e.id), '[]'::jsonb)
      INTO v_events
      FROM public.voyage_events e
      LEFT JOIN public.voyage_animals a ON a.id = e.animal_id
      LEFT JOIN public.voyage_animals o ON o.id = e.other_animal_id
     WHERE e.voyage_id = v_voyage AND e.at > v_since AND e.at <= v_cut
       AND (e.kind = ANY (v_kinds)
            OR (v_escape AND ((e.kind = 'escaped' AND e.payload ->> 'wounded' = 'true')
                              OR (e.kind = 'fed' AND e.payload ->> 'rescued' = 'true'))));

    RETURN jsonb_build_object(
        'events', v_events,
        'next_since', to_char(COALESCE(v_cut, v_since) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'more', v_found = v_limit AND EXISTS (
            SELECT 1 FROM public.voyage_events e
             WHERE e.voyage_id = v_voyage AND e.at > v_cut
               AND (e.kind = ANY (v_kinds)
                    OR (v_escape AND ((e.kind = 'escaped' AND e.payload ->> 'wounded' = 'true')
                                      OR (e.kind = 'fed' AND e.payload ->> 'rescued' = 'true'))))),
        'as_of', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
END;
$$;

COMMENT ON FUNCTION public.voyage_population_events_v1(timestamptz, integer, text) IS
    'voyage_events_since_v1 cut to the rows that change who is aboard and the fields the counts read, up to 5000 a page. '
    'For the website''s weekly figures and the home page''s populations, which read the whole log for them.';

REVOKE ALL ON FUNCTION public.voyage_population_events_v1(timestamptz, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.voyage_population_events_v1(timestamptz, integer, text) TO anon, authenticated, service_role;

COMMIT;
