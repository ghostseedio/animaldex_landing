select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='14fff4504c552df099db67f54b729221'),true)) as payload;
do $do$
declare r jsonb; v uuid; n int:=0; bad text[]:='{}'; v_skip text[]:=%SKIP%; v_rehearse constant boolean:=%REHEARSE%;  cur jsonb; k text; e jsonb; i int;
begin
set local lock_timeout='5s'; set local statement_timeout='110s';
for r in select value from jsonb_array_elements(current_setting('adex.rows')::jsonb) loop
if r->>0=any(v_skip) then continue; end if;
select id into strict v from public.species_profiles where animaldex_number=(r->>0)::int and coalesce(lower(catalog_status),'active')<>'hidden';
select jsonb_build_object('canonical_game_stats',canonical_game_stats,'size_scale_score',size_scale_score,'generation_metadata',generation_metadata) into strict cur from public.species_profiles where id=v for update;
if exists(select 1 from jsonb_each_text(r->1) w where (cur->'canonical_game_stats'->>w.key)::numeric<>w.value::numeric) then bad:=bad||(r->>0); continue; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('scores',v,cur);
update public.species_profiles set canonical_game_stats=canonical_game_stats||(r->2), size_scale_score=(r->2->>'size')::numeric,
 generation_metadata=coalesce(generation_metadata,'{}'::jsonb)||jsonb_build_object('stats_source','rated:20261225_new_animals_next_to_relatives','stats_basis',r->>3,'stats_guild_review_changed',r->4,'stats_retune_reason','newer animals scored next to their relatives','previous_canonical_game_stats',cur->'canonical_game_stats','previous_size_scale_score',cur->'size_scale_score','size_scale_score_source','canonical_game_stats.size','size_scale_score_derived_from_stats',true), updated_at=now() where id=v;
n:=n+1;
end loop;
if false then raise exception 'changed % rows',n; end if;
if cardinality(bad)>0 then raise exception 'CHANGED SINCE THE REVIEW %: %',cardinality(bad),array_to_string(bad,' ; '); end if;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25 scores','rows',n));
end $do$;