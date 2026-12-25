select length(set_config('adex.rows',(select content from net._http_response where id=%ID% and status_code=200 and md5(content)='cebb628b7583c1c66e540121c1054344'),true)) as payload;
do $m$
declare v_by constant text := '20261225_scientific_names'; v_rehearse constant boolean := %REHEARSE%; r jsonb; nm text; k text; v uuid; e record; v_fixed int:=0; v_added int:=0; v_n int; v_t text:=''; h0 text; h1 text; c0 text; c1 text; a0 text; a1 text; v_ids uuid[];
begin
  set local lock_timeout='5s'; set local statement_timeout='110s';
  select array_agg(sp.id) into v_ids from public.species_profiles sp where sp.animaldex_number in (select (x->>0)::int from jsonb_array_elements(current_setting('adex.rows')::jsonb) x) and coalesce(lower(sp.catalog_status),'active')<>'hidden';
  select md5(string_agg(sp.id::text||coalesce(public.find_indexed_species_profile_for_identity_key(sp.normalized_identity_key)::text,'-'),',' order by sp.id)) into h0 from public.species_profiles sp where sp.animaldex_number is not null and coalesce(lower(sp.catalog_status),'active')<>'hidden';
  select md5(string_agg(ar.id::text||coalesce(public.capture_effective_animaldex_number(ar.species_profile_id,ar.normalized_identity_key,ar.scientific_name)::text,'-')||coalesce(cs.stars::text,'-'),',' order by ar.id)) into c0 from public.analysis_results ar left join public.capture_star_ratings cs on cs.capture_id=ar.capture_id where ar.species_profile_id=any(v_ids);
  select md5(string_agg(i::text||coalesce(public.voyage_species_exclusion_rule(i)::text,'-'),',' order by i)) into a0 from unnest(v_ids) i;
  for r in select value from jsonb_array_elements(current_setting('adex.rows')::jsonb) loop
    select sp.id, sp.animaldex_number num, sp.display_name, sp.scientific_name sci, sp.normalized_identity_key key into strict e from public.species_profiles sp where sp.animaldex_number=(r->>0)::int and coalesce(lower(sp.catalog_status),'active')<>'hidden' for update;
    if r->>1 is not null then
      if not r->2 ? coalesce(e.sci,'') or e.sci=r->>1 then raise exception 'name changed since the check: % %', e.num, e.sci; end if;
      if exists (select 1 from public.species_profiles o where o.id<>e.id and lower(btrim(o.scientific_name))=lower(r->>1) and coalesce(lower(o.catalog_status),'active')<>'hidden') then raise exception 'name already in use: %', r->>1; end if;
      insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('scientific_name', e.id, jsonb_build_object('scientific_name',e.sci));
      update public.species_profiles set scientific_name=r->>1, generation_metadata=coalesce(generation_metadata,'{}'::jsonb)||jsonb_build_object('binomial_corrected_by',v_by,'binomial_corrected_at',now(),'previous_scientific_name',e.sci,'binomial_correction_reason','outdated or misspelt name; current checklists use the new one'), updated_at=now() where id=e.id;
      v_fixed:=v_fixed+1;
    end if;
    for nm in select value from jsonb_array_elements_text(r->2) loop
      k:=public.normalized_identity_key_from_label(nm);
      if k<>e.key and not exists (select 1 from public.species_profiles o where o.normalized_identity_key=k) then
        insert into public.species_identity_aliases(alias_identity_key,canonical_identity_key,source,notes) values (k,e.key,'manual:'||v_by,nm||': current or former scientific name of #'||e.num) on conflict (alias_identity_key) do nothing;
        get diagnostics v_n = row_count; v_added:=v_added+v_n;
      end if;
      select o.id into v from public.species_profiles o where o.id=public.find_indexed_species_profile_for_identity_key(k);
      if v is distinct from e.id then v_t:=v_t||k||'>'||coalesce((select o.animaldex_number::text from public.species_profiles o where o.id=v),'none')||' wanted '||e.num||'; '; end if;
    end loop;
  end loop;
  select md5(string_agg(sp.id::text||coalesce(public.find_indexed_species_profile_for_identity_key(sp.normalized_identity_key)::text,'-'),',' order by sp.id)) into h1 from public.species_profiles sp where sp.animaldex_number is not null and coalesce(lower(sp.catalog_status),'active')<>'hidden';
  select md5(string_agg(ar.id::text||coalesce(public.capture_effective_animaldex_number(ar.species_profile_id,ar.normalized_identity_key,ar.scientific_name)::text,'-')||coalesce(cs.stars::text,'-'),',' order by ar.id)) into c1 from public.analysis_results ar left join public.capture_star_ratings cs on cs.capture_id=ar.capture_id where ar.species_profile_id=any(v_ids);
  select md5(string_agg(i::text||coalesce(public.voyage_species_exclusion_rule(i)::text,'-'),',' order by i)) into a1 from unnest(v_ids) i;
  if h0 is distinct from h1 then raise exception 'an entry leads elsewhere now'; end if;
  if c0 is distinct from c1 then raise exception 'cards would change'; end if;
  if a0 is distinct from a1 then raise exception 'Ark admission would change'; end if;
  if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % names corrected, % aliases added; not leading home: %', v_fixed, v_added, v_t; end if;
  insert into public.species_fix_backup_20261225(table_name,row_data) values ('report', jsonb_build_object('by',v_by,'names',v_fixed,'aliases',v_added,'not_home',v_t));
end $m$;
