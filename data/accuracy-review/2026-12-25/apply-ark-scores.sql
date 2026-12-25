-- The Ark's own copy of size, speed and dominance (voyage_species_traits) follows the new scores of the animals in
-- scores.json. The old three values go to species_fix_backup_20261225 as 'traits_scores' first.
do $do$
declare n int; v_rehearse constant boolean:=%REHEARSE%;
begin
set local lock_timeout='5s'; set local statement_timeout='60s';
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data)
select 'traits_scores',t.species_profile_id,jsonb_build_object('size',t.size,'speed',t.speed,'dominance',t.dominance)
from public.voyage_species_traits t join public.species_profiles sp on sp.id=t.species_profile_id
where sp.generation_metadata->>'stats_source'='rated:20261225_new_animals_next_to_relatives' and coalesce(lower(sp.catalog_status),'active')<>'hidden'
and (t.size::int,t.speed::int,t.dominance::int) is distinct from ((sp.canonical_game_stats->>'size')::int,(sp.canonical_game_stats->>'speed')::int,(sp.canonical_game_stats->>'dominance')::int);
update public.voyage_species_traits t set size=(sp.canonical_game_stats->>'size')::int, speed=(sp.canonical_game_stats->>'speed')::int, dominance=(sp.canonical_game_stats->>'dominance')::int
from public.species_profiles sp where sp.id=t.species_profile_id and sp.generation_metadata->>'stats_source'='rated:20261225_new_animals_next_to_relatives' and coalesce(lower(sp.catalog_status),'active')<>'hidden'
and (t.size::int,t.speed::int,t.dominance::int) is distinct from ((sp.canonical_game_stats->>'size')::int,(sp.canonical_game_stats->>'speed')::int,(sp.canonical_game_stats->>'dominance')::int);
get diagnostics n=row_count;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
end $do$;
