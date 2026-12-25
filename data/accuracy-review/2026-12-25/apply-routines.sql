select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='ee0f3cd34517a19a48549dbc181606f7'),true)) as payload;
do $do$
declare r jsonb; v uuid; n int:=0; bad text[]:='{}'; v_skip text[]:=%SKIP%; v_rehearse constant boolean:=%REHEARSE%;  cur jsonb; k text; e jsonb; i int;
begin
set local lock_timeout='5s'; set local statement_timeout='110s';
for r in select value from jsonb_array_elements(current_setting('adex.rows')::jsonb) loop
if r->>0=any(v_skip) then continue; end if;
select id into strict v from public.species_profiles where animaldex_number=(r->>0)::int and coalesce(lower(catalog_status),'active')<>'hidden';
select rhythm_cycle into strict cur from public.species_system_dynamics where species_profile_id=v for update;
if left(md5(cur->>'line'),8)<>r->>1 then bad:=bad||(r->>0); continue; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('rhythm_cycle',v,cur);
update public.species_system_dynamics set rhythm_cycle=jsonb_build_object('v',1,'line',r->>2,'steps',(select jsonb_agg(jsonb_build_array(g,substr(r->>3,g,1)::int) order by g) from generate_series(1,length(r->>3)) g),'source','accuracy review 2026-12-25'),updated_at=now() where species_profile_id=v;
n:=n+1;
end loop;
if false then raise exception 'changed % rows',n; end if;
if cardinality(bad)>0 then raise exception 'CHANGED SINCE THE REVIEW %: %',cardinality(bad),array_to_string(bad,' ; '); end if;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25 routines','rows',n));
end $do$;