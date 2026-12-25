select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='d8ebeabbed188893905827ef0449fcda'),true)) as payload;
do $do$
declare r jsonb; c jsonb; z jsonb; v uuid; t text; k text; n int:=0; bad text[]:='{}'; v_skip text[]:=%SKIP%; v_rehearse constant boolean:=%REHEARSE%;  cur jsonb;
begin
set local lock_timeout='5s'; set local statement_timeout='110s';
for r in select value from jsonb_array_elements(current_setting('adex.rows')::jsonb) loop
c:=r->1; k:=c->>0;
select id into strict v from public.species_profiles where animaldex_number=(r->>0)::int and coalesce(lower(catalog_status),'active')<>'hidden';
case k
when 'g' then execute format('select %I from public.species_field_guide where species_profile_id=$1 for update',c->>1) into strict t using v;
when 'ga' then execute format('select %I[%s] from public.species_field_guide where species_profile_id=$1 for update',c->>1,(c->>2)::int) into strict t using v;
when 's' then execute format('select %I from public.species_subtitles where species_profile_id=$1 and locale=$2 and slug=$3 for update',c->>1) into strict t using v,c->>2,c->>3;
when 'p' then execute format('select %I from public.species_behavior_principles where species_profile_id=$1 for update',c->>1) into strict t using v;
when 'e' then select signature_explanation into strict t from public.species_system_dynamics where species_profile_id=v for update;
when 'j' then execute format('select %I #>> $2 from public.species_system_dynamics where species_profile_id=$1 for update',c->>1) into strict t using v,(c->>2)::text[];
when 't' then execute format('select %I from public.species_trials where species_profile_id=$1 and frequency=$2 for update',c->>1) into strict t using v,c->>2;
when 'q' then select questions #>> (c->>1)::text[] into strict t from public.species_training_quizzes where species_profile_id=v for update;
end case;
if (r->>0)||' '||c::text=any(v_skip) then continue; end if;
if t is null or left(md5(t),8)<>r->>2 then bad:=bad||((r->>0)||' '||c::text); continue; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('text',v,jsonb_build_object('at',c,'was',t));
for z in select value from jsonb_array_elements(r->3) loop t:=overlay(t placing z->>2 from (z->>0)::int for (z->>1)::int); end loop;
if btrim(t)='' then raise exception 'empty text: % %',r->>0,c; end if;
case k
when 'g' then execute format('update public.species_field_guide set %I=$2,updated_at=now() where species_profile_id=$1',c->>1) using v,t;
when 'ga' then execute format('update public.species_field_guide set %I[%s]=$2,updated_at=now() where species_profile_id=$1',c->>1,(c->>2)::int) using v,t;
when 's' then execute format('update public.species_subtitles set %I=$2,updated_at=now() where species_profile_id=$1 and locale=$3 and slug=$4',c->>1) using v,t,c->>2,c->>3;
when 'p' then execute format('update public.species_behavior_principles set %I=$2,updated_at=now() where species_profile_id=$1',c->>1) using v,t;
when 'e' then update public.species_system_dynamics set signature_explanation=t,updated_at=now() where species_profile_id=v;
when 'j' then execute format('update public.species_system_dynamics set %1$I=jsonb_set(%1$I,$2,to_jsonb($3::text)),updated_at=now() where species_profile_id=$1',c->>1) using v,(c->>2)::text[],t;
when 't' then execute format('update public.species_trials set %I=$2,updated_at=now() where species_profile_id=$1 and frequency=$3',c->>1) using v,t,c->>2;
when 'q' then update public.species_training_quizzes set questions=jsonb_set(questions,(c->>1)::text[],to_jsonb(t)),updated_at=now() where species_profile_id=v;
end case;
n:=n+1;
end loop;
if false then raise exception 'changed % texts',n; end if;
if cardinality(bad)>0 then raise exception 'CHANGED SINCE THE REVIEW %: %',cardinality(bad),array_to_string(bad,' ; '); end if;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25 texts','rows',n));
end $do$;