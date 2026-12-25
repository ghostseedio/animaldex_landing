select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='d528bda77136d39083602a5783f78f09'),true)) as payload;
do $do$
declare r jsonb; v uuid; n int:=0; bad text[]:='{}'; v_skip text[]:=%SKIP%; v_rehearse constant boolean:=%REHEARSE%;  cur jsonb; k text; e jsonb; i int;
begin
set local lock_timeout='5s'; set local statement_timeout='110s';
for r in select value from jsonb_array_elements(current_setting('adex.rows')::jsonb) loop
if r->>0=any(v_skip) then continue; end if;
select id into strict v from public.species_profiles where animaldex_number=(r->>0)::int and coalesce(lower(catalog_status),'active')<>'hidden';
select cross_domain_matrix into strict cur from public.species_system_dynamics where species_profile_id=v for update;
if jsonb_array_length(cur)<>18 or exists(select 1 from jsonb_array_elements(cur) d where jsonb_array_length(d->'entries')<>1) then bad:=bad||(r->>0); continue; end if;
if exists(select 1 from jsonb_object_keys(r->1) f where not exists(select 1 from public.species_system_dynamics s, jsonb_array_elements(s.frequency_profile->'modes') m where s.species_profile_id=v and m->>'frequency'=f)) then raise exception 'no such mode: %',r->>0; end if;
if exists(select 1 from jsonb_each(r->1) f, jsonb_array_elements(cur) d where not f.value ? (d->>'domain')) then raise exception 'field missing: %',r->>0; end if;
insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('cross_domain_matrix',v,cur);
update public.species_system_dynamics s set cross_domain_matrix=(select jsonb_agg(jsonb_set(d.x,'{entries}',(select jsonb_agg(o.e order by o.ord) from (
  select z.ord, case when r->1 ? (z.m->>'frequency') then jsonb_build_object('frequency',z.m->>'frequency','equivalent',r->1->(z.m->>'frequency')->(d.x->>'domain')->>0,'reasoning',r->1->(z.m->>'frequency')->(d.x->>'domain')->>1)
    else (select en from jsonb_array_elements(d.x->'entries') en where en->>'frequency'=z.m->>'frequency') end as e
  from jsonb_array_elements(s.frequency_profile->'modes') with ordinality z(m,ord)) o)) order by d.ord)
 from jsonb_array_elements(cur) with ordinality d(x,ord)),updated_at=now() where s.species_profile_id=v;
if exists(select 1 from public.species_system_dynamics s, jsonb_array_elements(s.cross_domain_matrix) d where s.species_profile_id=v and (jsonb_array_length(d->'entries')<>jsonb_array_length(s.frequency_profile->'modes') or exists(select 1 from jsonb_array_elements(d->'entries') en where jsonb_typeof(en)<>'object' or coalesce(en->>'equivalent','')='' or coalesce(en->>'reasoning','')='' ))) then raise exception 'incomplete examples: %',r->>0; end if;
n:=n+1;
end loop;
if false then raise exception 'changed % rows',n; end if;
if cardinality(bad)>0 then raise exception 'CHANGED SINCE THE REVIEW %: %',cardinality(bad),array_to_string(bad,' ; '); end if;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
insert into public.species_fix_backup_20261225(table_name,row_data) values ('report',jsonb_build_object('by','accuracy review 2026-12-25 examples','rows',n));
end $do$;