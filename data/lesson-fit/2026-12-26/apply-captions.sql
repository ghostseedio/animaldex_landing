-- Captions of the new animations in more languages. Data: caption-lines-*.json as for apply-trials.sql. Run after it: only animations
-- whose captions are all in the files are filled in, and only for the languages of these files.
-- %FILES%: the files as [[id,"md5"],...], id is what net.http_get returned; %LANGS%: how many languages they hold; %REHEARSE%: true
-- changes nothing.
do $do$
declare body text; k int; n int; langs int; c int; r record; rehearse boolean := %REHEARSE%;
begin
  create temp table ln(lang text, en text, tr text) on commit drop;
  for r in select (f->>0)::bigint id, f->>1 sum from jsonb_array_elements('%FILES%'::jsonb) f loop
    select content into body from net._http_response where id=r.id and status_code=200;
    if body is null then raise exception 'a file has not arrived'; end if;
    if md5(body) <> r.sum then raise exception 'another file: %', md5(body); end if;
    insert into ln select l.key, e.en, t.tr from (select body::jsonb j) q cross join lateral jsonb_each(j->'langs') l
      cross join lateral jsonb_array_elements_text(j->'en') with ordinality e(en,o) join lateral jsonb_array_elements_text(l.value) with ordinality t(tr,o) on t.o=e.o;
  end loop;
  select count(distinct lang) into langs from ln; if langs<>%LANGS% then raise exception '% languages', langs; end if;
  select count(*) into k from ln where btrim(tr)=''; if k>0 then raise exception '% empty lines', k; end if;
  create temp table tx on commit drop as select t.species_profile_id id, t.frequency f, array(select b->>'caption' from jsonb_array_elements(t.motion_storyboard->'beats') with ordinality a(b,o) order by o) en from public.species_trials t where t.prompt_version='lesson_fit_20261226';
  select count(*) into n from tx;
  insert into public.trial_motion_caption_translations(species_profile_id, frequency, lang, source_captions, captions, updated_at)
    select tx.id, tx.f, ln.lang, tx.en, array_agg(ln.tr order by e.o), now() from tx cross join lateral unnest(tx.en) with ordinality e(en,o) join ln on ln.en=e.en group by tx.id, tx.f, ln.lang, tx.en having count(*)=cardinality(tx.en)
    on conflict (species_profile_id, frequency, lang) do update set source_captions=excluded.source_captions, captions=excluded.captions, updated_at=excluded.updated_at;
  get diagnostics c = row_count; if c<>n*langs then raise exception 'wrote % of %', c, n*langs; end if;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows for % Trials', c, n; end if;
end $do$;
