-- Captions of the new animations in 44 languages. Data: captions-1.json to captions-4.json, each
-- {"trials": [[number, "LOW"|"MID"|"HIGH", ["english line", ...]], ...], "langs": {"de": [["line", ...], ...], ...}}, the lines in the
-- order of "trials". Run after apply-trials.sql: a row counts only if its English lines are the ones of the animation.
do $do$
declare v jsonb; body text; k int; w int; want int; rehearse boolean := %REHEARSE%;
begin
  select content into body from net._http_response where id=%ID% and status_code=200;
  if body is null then raise exception 'the file has not arrived'; end if;
  if md5(body) <> '%MD5%' then raise exception 'another file: %', md5(body); end if;
  v := body::jsonb;
  create temp table cx on commit drop as
    select p.id, t.x->>1 f, l.key lang, array(select jsonb_array_elements_text(t.x->2)) en, array(select jsonb_array_elements_text(l.value->(t.o::int-1))) tr
    from jsonb_array_elements(v->'trials') with ordinality t(x,o) cross join jsonb_each(v->'langs') l
    join public.species_profiles p on p.animaldex_number=(t.x->>0)::int and coalesce(p.catalog_status,'')<>'hidden' and coalesce(p.identity_kind,'')<>'breed';
  want := jsonb_array_length(v->'trials') * (select count(*) from jsonb_object_keys(v->'langs'));
  select count(*) into k from cx where cardinality(en)=cardinality(tr) and not exists (select 1 from unnest(tr) s where btrim(s)=''); if k<>want then raise exception '% of % complete', k, want; end if;
  select count(*) into k from cx join public.species_trials t on t.species_profile_id=cx.id and t.frequency=cx.f
    where cx.en = array(select b->>'caption' from jsonb_array_elements(t.motion_storyboard->'beats') with ordinality a(b,o) order by o);
  if k<>want and not rehearse then raise exception 'only % of % belong to the live animation', k, want; end if;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'trial_motion_caption_translations', c.species_profile_id, to_jsonb(c), now() from public.trial_motion_caption_translations c join cx on cx.id=c.species_profile_id and cx.f=c.frequency and cx.lang=c.lang;
  insert into public.trial_motion_caption_translations(species_profile_id, frequency, lang, source_captions, captions, updated_at) select id, f, lang, en, tr, now() from cx
    on conflict (species_profile_id, frequency, lang) do update set source_captions=excluded.source_captions, captions=excluded.captions, updated_at=excluded.updated_at;
  get diagnostics w = row_count; if w<>want then raise exception 'wrote %', w; end if;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows, % match the live animation', w, k; end if;
end $do$;
-- The White-rumped Vulture's Trial (LOW) uses the animation of the Mealworm Beetle's (LOW), so it takes over its captions:
-- insert into public.trial_motion_caption_translations(species_profile_id, frequency, lang, source_captions, captions, updated_at)
-- select v.id, 'LOW', c.lang, c.source_captions, c.captions, now() from public.trial_motion_caption_translations c join public.species_profiles m on m.id=c.species_profile_id and m.animaldex_number=2045
-- cross join (select id from public.species_profiles where animaldex_number=1924) v where c.frequency='LOW'
-- on conflict (species_profile_id, frequency, lang) do update set source_captions=excluded.source_captions, captions=excluded.captions, updated_at=excluded.updated_at;
