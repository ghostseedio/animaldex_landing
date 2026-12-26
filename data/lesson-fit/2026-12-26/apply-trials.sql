-- Rewritten Trials with their animations and captions. Data: trials-1.json to trials-8.json (texts and animation) and the
-- caption-lines-*.json: {"en": ["line", ...], "langs": {"de": ["line", ...], ...}}, every caption line once, because the animations
-- share their lines. One run per trials file; the caption files belong to every run.
-- %ID%: what net.http_get returned for the trials file, %MD5%: its md5; %FILES%: the caption files as [[id,"md5"],...]; %LANGS%: how
-- many languages they hold together; %REHEARSE%: true changes nothing.
-- "was": md5 of the title and instructions that were replaced. Difficulty, credits and frequency stay as they are.
do $do$
declare v jsonb; body text; k int; w int; n int; langs int; c int; r record; rehearse boolean := %REHEARSE%;
begin
  select content into body from net._http_response where id=%ID% and status_code=200;
  if body is null then raise exception 'the file has not arrived'; end if;
  if md5(body) <> '%MD5%' then raise exception 'another file: %', md5(body); end if;
  v := body::jsonb; n := jsonb_array_length(v);
  create temp table ln(lang text, en text, tr text) on commit drop;
  for r in select (f->>0)::bigint id, f->>1 sum from jsonb_array_elements('%FILES%'::jsonb) f loop
    select content into body from net._http_response where id=r.id and status_code=200;
    if body is null then raise exception 'a caption file has not arrived'; end if;
    if md5(body) <> r.sum then raise exception 'another caption file: %', md5(body); end if;
    insert into ln select l.key, e.en, t.tr from (select body::jsonb j) q cross join lateral jsonb_each(j->'langs') l
      cross join lateral jsonb_array_elements_text(j->'en') with ordinality e(en,o) join lateral jsonb_array_elements_text(l.value) with ordinality t(tr,o) on t.o=e.o;
  end loop;
  select count(distinct lang) into langs from ln; if langs<>%LANGS% then raise exception '% languages', langs; end if;
  select count(*) into k from ln where btrim(tr)=''; if k>0 then raise exception '% empty lines', k; end if;
  create temp table tx on commit drop as select (x->>'id')::uuid id, x->>'f' f, x from jsonb_array_elements(v) x;
  select count(*) into k from tx join public.species_trials t on t.species_profile_id=tx.id and t.frequency=tx.f where md5(t.title||'|'||t.instructions)=tx.x->>'was' and t.generation_status='ready';
  if k<>n then raise exception 'only % of % unchanged since the review', k, n; end if;
  select count(*) into k from tx join public.species_behavior_principles b on b.species_profile_id=tx.id where b.principle_name=tx.x->>'principle_name';
  if k<>n then raise exception 'only % of % name the principle as the lesson does', k, n; end if;
  select count(*) into k from tx join public.species_trials t on t.action_fingerprint=tx.x->>'action_fingerprint' and (t.species_profile_id,t.frequency)<>(tx.id,tx.f);
  if k>0 then raise exception '% verb and target pairs are in use', k; end if;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'species_trials', t.species_profile_id, to_jsonb(t), now() from public.species_trials t join tx on tx.id=t.species_profile_id and tx.f=t.frequency;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'trial_motion_caption_translations', c.species_profile_id, jsonb_build_object('frequency',c.frequency,'rows',jsonb_object_agg(c.lang, jsonb_build_array(c.source_captions, c.captions))), now()
    from public.trial_motion_caption_translations c join tx on tx.id=c.species_profile_id and tx.f=c.frequency group by c.species_profile_id, c.frequency;
  update public.species_trials t set title=x->>'title', instructions=x->>'instructions', objective=x->>'objective', animal_rule=x->>'animal_rule', user_benefit=x->>'user_benefit', mechanism_connection=x->>'mechanism_connection',
    principle_name=x->>'principle_name', principle_link=x->>'principle_link', proof_prompt=x->>'proof_prompt', proof_types=array[x->>'proof_type'], primary_proof_type=x->>'proof_type',
    success_criteria=array(select jsonb_array_elements_text(x->'success_criteria')), action_family=x->>'action_family', action_verb=x->>'action_verb', action_target=x->>'action_target', action_fingerprint=x->>'action_fingerprint',
    estimated_minutes=(x->>'minutes')::int, completion_window_minutes=case when t.frequency='HIGH' then greatest(t.completion_window_minutes,(x->>'minutes')::int) end,
    safety_tags=array(select jsonb_array_elements_text(x->'safety_tags')), motion_storyboard=x->'storyboard',
    personalization_bounds='{"may_change":["exact object or setting","presentation or wording"],"must_preserve":["species","frequency","principle","mechanism","core_concept","safety_constraints","one_off","proofability","single_evidence_file"]}'::jsonb,
    prompt_version='lesson_fit_20261226', generation_status='ready', withdrawn_reason=null
  from tx where tx.id=t.species_profile_id and tx.f=t.frequency;
  get diagnostics w = row_count; if w<>n then raise exception 'wrote % of %', w, n; end if;
  insert into public.trial_motion_caption_translations(species_profile_id, frequency, lang, source_captions, captions, updated_at)
    select tx.id, tx.f, ln.lang, array_agg(b.b->>'caption' order by b.o), array_agg(ln.tr order by b.o), now()
    from tx cross join lateral jsonb_array_elements(tx.x->'storyboard'->'beats') with ordinality b(b,o) join ln on ln.en=b.b->>'caption' group by tx.id, tx.f, ln.lang
    on conflict (species_profile_id, frequency, lang) do update set source_captions=excluded.source_captions, captions=excluded.captions, updated_at=excluded.updated_at;
  select count(*) into c from tx join public.species_trials t on t.species_profile_id=tx.id and t.frequency=tx.f join public.trial_motion_caption_translations m on m.species_profile_id=tx.id and m.frequency=tx.f
    where m.source_captions = array(select b->>'caption' from jsonb_array_elements(t.motion_storyboard->'beats') with ordinality a(b,o) order by o) and cardinality(m.captions)=cardinality(m.source_captions);
  if c<>n*langs then raise exception 'captions: % of %', c, n*langs; end if;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % Trials, % caption rows', w, c; end if;
end $do$;
