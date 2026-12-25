select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='8926e4d3522cf1c3c3ef28089066e485'),true)) as payload;
do $do$
declare j jsonb:=current_setting('adex.rows')::jsonb; r jsonb; v uuid; cur jsonb; n1 int:=0; n2 int:=0; n3 int:=0; n4 int:=0; n5 int:=0; n6 int:=0; v_rehearse constant boolean:=%REHEARSE%; v_day numeric; v_ids uuid[]; s0 jsonb; s1 jsonb; num0 text; num1 text; x0 jsonb; x1 jsonb; v_n int; v_open int;
begin
set local lock_timeout='5s'; set local statement_timeout='110s';
select public.voyage_ark_day(started_at,now()) into strict v_day from public.voyages where slug='first';
select array_agg(sp.id) into v_ids from public.species_profiles sp where sp.animaldex_number in (select (x->>0)::int from jsonb_array_elements((j->'kind')||(j->'scientific_name')) x) and coalesce(lower(sp.catalog_status),'active')<>'hidden';
select jsonb_object_agg(k,c) into s0 from (select sp.animaldex_number||' '||coalesce(cs.stars::text,'-') k,count(*) c from public.analysis_results ar join public.species_profiles sp on sp.id=ar.species_profile_id left join public.capture_star_ratings cs on cs.capture_id=ar.capture_id where ar.species_profile_id=any(v_ids) group by 1) q;
select md5(string_agg(ar.id::text||coalesce(public.capture_effective_animaldex_number(ar.species_profile_id,ar.normalized_identity_key,ar.scientific_name)::text,'-'),',' order by ar.id)) into num0 from public.analysis_results ar where ar.species_profile_id=any(v_ids);
select jsonb_object_agg(i,coalesce(public.voyage_species_exclusion_rule(i),'-')) into x0 from unnest(v_ids) i;
for r in select value from jsonb_array_elements(j->'activity') loop
 select sp.id,to_jsonb(t) into strict v,cur from public.species_profiles sp join public.voyage_species_traits t on t.species_profile_id=sp.id where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update of t;
 if cur->>'activity' is distinct from r->>1 then
  insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('activity',v,jsonb_build_object('activity',cur->'activity','activity_phrase',cur->'activity_phrase'));
  update public.voyage_species_traits set activity=r->>1,activity_phrase=r->>2 where species_profile_id=v; n1:=n1+1;
 end if;
end loop;
for r in select value from jsonb_array_elements(j->'sociality') loop
 select sp.id,to_jsonb(t) into strict v,cur from public.species_profiles sp join public.voyage_species_traits t on t.species_profile_id=sp.id where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update of t;
 insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('sociality',v,jsonb_build_object('sociality',cur->'sociality','sociality_phrase',cur->'sociality_phrase'));
 update public.voyage_species_traits set sociality=r->>1,sociality_phrase=r->>2 where species_profile_id=v; n2:=n2+1;
end loop;
for r in select value from jsonb_array_elements(j->'lifespan') loop
 select sp.id,to_jsonb(t) into strict v,cur from public.species_profiles sp join public.voyage_species_traits t on t.species_profile_id=sp.id where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update of t;
 insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('lifespan',v,jsonb_build_object('lifespan_days_wild',cur->'lifespan_days_wild','lifespan_phrase',cur->'lifespan_phrase','lifespan_source',cur->'lifespan_source','lifespan_basis',cur->'lifespan_basis','lifespan_known_ark_day',cur->'lifespan_known_ark_day'));
 update public.voyage_species_traits set lifespan_days_wild=numrange((r->>1)::numeric,(r->>2)::numeric,'[]'),lifespan_phrase=r->>3,lifespan_source=case when r->>4 like 'field guide%' then 'field_guide' else 'estimate' end,lifespan_basis=r->>4,lifespan_known_ark_day=v_day where species_profile_id=v; n3:=n3+1;
end loop;
for r in select value from jsonb_array_elements(j->'best_time') loop
 select sp.id,to_jsonb(g.best_time_of_day) into strict v,cur from public.species_profiles sp join public.species_field_guide g on g.species_profile_id=sp.id where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update of g;
 insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('best_time_of_day',v,cur);
 update public.species_field_guide set best_time_of_day=r->>1,updated_at=now() where species_profile_id=v; n4:=n4+1;
end loop;
for r in select value from jsonb_array_elements(j->'scientific_name') loop
 select sp.id,to_jsonb(sp.scientific_name) into strict v,cur from public.species_profiles sp where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update;
 if exists(select 1 from public.species_profiles o where o.id<>v and lower(btrim(o.scientific_name))=lower(r->>1) and coalesce(lower(o.catalog_status),'active')<>'hidden') then raise exception 'name in use: %',r->>1; end if;
 insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('scientific_name',v,jsonb_build_object('scientific_name',cur));
 update public.species_profiles set scientific_name=r->>1,updated_at=now() where id=v; n5:=n5+1;
end loop;
for r in select value from jsonb_array_elements(j->'kind') loop
 select sp.id,to_jsonb(sp.identity_kind) into strict v,cur from public.species_profiles sp where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update;
 insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('identity_kind',v,cur);
 update public.species_profiles set identity_kind=r->>1,updated_at=now() where id=v; n6:=n6+1;
end loop;
select jsonb_object_agg(k,c) into s1 from (select sp.animaldex_number||' '||coalesce(cs.stars::text,'-') k,count(*) c from public.analysis_results ar join public.species_profiles sp on sp.id=ar.species_profile_id left join public.capture_star_ratings cs on cs.capture_id=ar.capture_id where ar.species_profile_id=any(v_ids) group by 1) q;
select md5(string_agg(ar.id::text||coalesce(public.capture_effective_animaldex_number(ar.species_profile_id,ar.normalized_identity_key,ar.scientific_name)::text,'-'),',' order by ar.id)) into num1 from public.analysis_results ar where ar.species_profile_id=any(v_ids);
select jsonb_object_agg(i,coalesce(public.voyage_species_exclusion_rule(i),'-')) into x1 from unnest(v_ids) i;
if num0 is distinct from num1 then raise exception 'cards would move to another number'; end if;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: activity %, sociality %, lifespans %, best times %, names %, kinds %; Ark day %; stars before % after %; admission before % after %',n1,n2,n3,n4,n5,n6,v_day,s0,s1,x0,x1; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25 facts','activity',n1,'sociality',n2,'lifespan',n3,'best_time',n4,'names',n5,'kinds',n6,'ark_day',v_day,'stars_before',s0,'stars_after',s1));
end $do$;
