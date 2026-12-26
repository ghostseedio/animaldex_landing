-- Rewritten Trials: text, proof, animation. Data: trials.json. %ID%: what net.http_get returned for the file;
-- %MD5%: its md5; %REHEARSE%: true changes nothing. "was": md5 of the title and instructions that were reviewed.
-- A Trial without "storyboard" keeps its animation. Difficulty, credits and frequency stay as they are.
do $do$
declare v jsonb; body text; k int; w int; rehearse boolean := %REHEARSE%;
begin
  select content into body from net._http_response where id=%ID% and status_code=200;
  if body is null then raise exception 'the file has not arrived'; end if;
  if md5(body) <> '%MD5%' then raise exception 'another file: %', md5(body); end if;
  v := body::jsonb;
  create temp table tx on commit drop as select p.id, x->>'f' f, x from jsonb_array_elements(v) x join public.species_profiles p on p.animaldex_number=(x->>'n')::int and coalesce(p.catalog_status,'')<>'hidden' and coalesce(p.identity_kind,'')<>'breed';
  select count(*) into k from tx; if k<>jsonb_array_length(v) then raise exception 'found % animals', k; end if;
  select count(*) into k from tx join public.species_trials t on t.species_profile_id=tx.id and t.frequency=tx.f where md5(t.title||'|'||t.instructions)=tx.x->>'was';
  if k<>jsonb_array_length(v) then raise exception 'only % unchanged since the review', k; end if;
  select count(*) into k from tx join public.species_behavior_principles b on b.species_profile_id=tx.id where b.principle_name=tx.x->>'principle_name';
  if k<>jsonb_array_length(v) then raise exception 'only % name the principle as the lesson does', k; end if;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'species_trials', t.species_profile_id, to_jsonb(t), now() from public.species_trials t join tx on tx.id=t.species_profile_id and tx.f=t.frequency;
  update public.species_trials t set title=x->>'title', instructions=x->>'instructions', objective=x->>'objective', animal_rule=x->>'animal_rule', user_benefit=x->>'user_benefit', mechanism_connection=x->>'mechanism_connection',
    principle_name=x->>'principle_name', principle_link=x->>'principle_link', proof_prompt=x->>'proof_prompt', proof_types=array[x->>'proof_type'], primary_proof_type=x->>'proof_type',
    success_criteria=array(select jsonb_array_elements_text(x->'success_criteria')), action_family=x->>'action_family', action_verb=x->>'action_verb', action_target=x->>'action_target', action_fingerprint=x->>'action_fingerprint',
    estimated_minutes=(x->>'minutes')::int, completion_window_minutes=case when t.frequency='HIGH' then greatest(t.completion_window_minutes,(x->>'minutes')::int) end,
    safety_tags=array(select jsonb_array_elements_text(x->'safety_tags')), personalization_bounds=x->'bounds', motion_storyboard=coalesce(x->'storyboard', t.motion_storyboard),
    prompt_version='lesson_fit_20261225', generation_status='ready', withdrawn_reason=null
  from tx where tx.id=t.species_profile_id and tx.f=t.frequency;
  get diagnostics w = row_count; if w<>jsonb_array_length(v) then raise exception 'wrote %', w; end if;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % Trials', w; end if;
end $do$;
