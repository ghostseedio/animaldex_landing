-- Lessons that gave a person nothing to do, reworded, with their examples; background facts that were wrong; and "too little /
-- balanced / too much" parts that were about another trait than their lesson. Data: lessons.json, lessons-2.json, lessons-3.json and lessons-breeds.json (by id). %ID%: what net.http_get returned for the file; %MD5%: its md5;
-- %REHEARSE%: true changes nothing.
do $do$
declare v jsonb; body text; k int; w int; rehearse boolean := %REHEARSE%;
begin
  select content into body from net._http_response where id=%ID% and status_code=200;
  if body is null then raise exception 'the file has not arrived'; end if;
  if md5(body) <> '%MD5%' then raise exception 'another file: %', md5(body); end if;
  v := body::jsonb;
  create temp table lx on commit drop as select p.id, x from jsonb_array_elements(v) x join public.species_profiles p on case when x ? 'id' then p.id=(x->>'id')::uuid else p.animaldex_number=(x->>'n')::int and coalesce(p.catalog_status,'')<>'hidden' and coalesce(p.identity_kind,'')<>'breed' end;
  select count(*) into k from lx; if k<>jsonb_array_length(v) then raise exception 'found % animals', k; end if;
  select count(*) into k from lx join public.species_behavior_principles b on b.species_profile_id=lx.id where md5(b.core_lesson)=lx.x->>'was' and b.content_version is not distinct from lx.x->>'v';
  if k<>jsonb_array_length(v) then raise exception 'only % unchanged since the review', k; end if;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'species_behavior_principles', b.species_profile_id, to_jsonb(b), now() from public.species_behavior_principles b join lx on lx.id=b.species_profile_id;
  update public.species_behavior_principles b set core_lesson=coalesce(lx.x->>'lesson', b.core_lesson), application_example=coalesce(lx.x->>'example', b.application_example), power_continuum=coalesce(lx.x->'range', b.power_continuum), biological_basis=coalesce(lx.x->>'bio', b.biological_basis), short_motto=coalesce(lx.x->>'motto', b.short_motto), embodiment_practices=coalesce(lx.x->'practices', b.embodiment_practices),
    reflection_questions=case when lx.x ? 'questions' then array(select jsonb_array_elements_text(lx.x->'questions')) else b.reflection_questions end,
    related_powers=case when lx.x ? 'powers' then array(select jsonb_array_elements_text(lx.x->'powers')) else b.related_powers end
  from lx where lx.id=b.species_profile_id;
  get diagnostics w = row_count; if w<>jsonb_array_length(v) then raise exception 'wrote %', w; end if;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % animals', w; end if;
end $do$;
