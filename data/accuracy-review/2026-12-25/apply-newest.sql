select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='b3dcadde9e0a83ade59f41716199b159'),true)) as payload;
do $do$
declare p constant jsonb:=current_setting('adex.rows')::jsonb; k text; x jsonb; v uuid; cur jsonb; m jsonb; t text; n int:=0; s int:=0; v_rehearse constant boolean:=%REHEARSE%;
begin
set local lock_timeout='5s'; set local statement_timeout='60s';
for k,x in select key,value from jsonb_each(p->'rt') loop
select id into strict v from public.species_profiles where animaldex_number=k::int and coalesce(lower(catalog_status),'active')<>'hidden';
select to_jsonb(d)-'species_profile_id' into strict cur from public.species_system_dynamics d where d.species_profile_id=v for update;
if cur->'rhythm_cycle' is distinct from 'null'::jsonb and cur->>'rhythm_cycle' is not null then raise exception 'has a routine: %',k; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('newest_dynamics',v,cur);
update public.species_system_dynamics set rhythm_cycle=x,updated_at=now() where species_profile_id=v; n:=n+1;
end loop;
select id into strict v from public.species_profiles where animaldex_number=2592 and coalesce(lower(catalog_status),'active')<>'hidden';
select jsonb_agg(jsonb_set(e,'{entries}',(e->'entries')||jsonb_build_array(jsonb_build_object('frequency','HIGH','equivalent',p->'ex'->(e->>'domain')->>0,'reasoning',p->'ex'->(e->>'domain')->>1))) order by o) into strict m from public.species_system_dynamics d, jsonb_array_elements(d.cross_domain_matrix) with ordinality z(e,o) where d.species_profile_id=v;
if jsonb_array_length(m)<>18 or exists(select 1 from jsonb_array_elements(m) e where jsonb_array_length(e->'entries')<>2 or e->'entries'->1->>'equivalent' is null) then raise exception 'examples'; end if;
update public.species_system_dynamics set frequency_profile=p->'fp',signature_explanation=p->>'essay',waveform=p->'wave',visualization=p->'viz',cross_domain_matrix=m,archetype=jsonb_set(archetype,'{name}','"One Gulp From Cover"'),updated_at=now() where species_profile_id=v;
select id into strict v from public.species_profiles where animaldex_number=2315 and coalesce(lower(catalog_status),'active')<>'hidden';
select signature_explanation into strict t from public.species_system_dynamics where species_profile_id=v and archetype->>'name'=p#>>'{moth,0,1}' and frequency_profile#>>'{modes,0,role}'=p#>>'{moth,1,1}';
if position(p#>>'{moth,2,1}' in t)=0 then raise exception 'moth essay'; end if;
update public.species_system_dynamics set archetype=jsonb_set(archetype,'{name}',p#>'{moth,0,2}'),frequency_profile=jsonb_set(frequency_profile,'{modes,0,role}',p#>'{moth,1,2}'),signature_explanation=replace(signature_explanation,p#>>'{moth,2,1}',p#>>'{moth,2,2}'),updated_at=now() where species_profile_id=v;
for k,x in select key,value from jsonb_each(p->'sc') loop
select id into strict v from public.species_profiles where animaldex_number=k::int and coalesce(lower(catalog_status),'active')<>'hidden';
select jsonb_build_object('canonical_game_stats',canonical_game_stats,'size_scale_score',size_scale_score,'generation_metadata',generation_metadata) into strict cur from public.species_profiles where id=v for update;
if exists(select 1 from jsonb_each_text(x->0) w where (cur->'canonical_game_stats'->>w.key)::numeric is distinct from w.value::numeric) then raise exception 'scores of %: %',k,cur->'canonical_game_stats'; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('scores',v,cur);
update public.species_profiles set canonical_game_stats=canonical_game_stats||(x->1),size_scale_score=(x->1->>'size')::numeric,generation_metadata=coalesce(generation_metadata,'{}'::jsonb)||jsonb_build_object('stats_source','rated:20261225_new_animals_next_to_relatives','stats_basis',x->>2,'stats_retune_reason','newer animals scored next to their relatives','previous_canonical_game_stats',cur->'canonical_game_stats','previous_size_scale_score',cur->'size_scale_score','size_scale_score_source','canonical_game_stats.size','size_scale_score_derived_from_stats',true),updated_at=now() where id=v; s:=s+1;
end loop;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % routines, % scores',n,s; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25, the newest animals','routines',n,'scores',s));
end $do$;