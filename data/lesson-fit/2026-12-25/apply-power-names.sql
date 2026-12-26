-- 14 animals carried a leftover word as the name of their power ("Warty", "Urban", "Garden"). They get names that say what the
-- power is; the drawn icons already showed exactly that. Run with rehearse := true first.
do $do$
declare k int; w int; rehearse boolean := %REHEARSE%; r record;
begin
  create temp table pn(n int primary key, old text, new text) on commit drop;
  insert into pn values (1163,'Warty','Short-pool Rush'),(1164,'Architect','Sealed Pantry'),(1165,'Quick','Dewlap Flash'),(1167,'Urban','Many Ways Home'),(1168,'Nighttime','Timed Flash'),(1170,'Bridge','Home Perch'),
    (1172,'Spiral','Seal and Wait'),(1173,'Shimmering','Gold Switch'),(1174,'Color','True Color'),(1176,'Uninvited','Soften First'),(1177,'Tiny','Choice of Nests'),(1178,'Garden','First-hole Repair'),(1179,'Graceful','Shared Thread'),(1180,'Fiery','One Queen or Many');
  create temp table px on commit drop as select pn.*, p.id from pn join public.species_profiles p on p.animaldex_number=pn.n and coalesce(p.catalog_status,'')<>'hidden' and coalesce(p.identity_kind,'')<>'breed';
  select count(*) into k from px join public.species_behavior_principles b on b.species_profile_id=px.id and b.principle_name=px.old; if k<>14 then raise exception 'only % still have the old name', k; end if;
  select count(*) into k from public.species_behavior_principles b join pn on lower(pn.new)=lower(b.principle_name); if k<>0 then raise exception '% new names are taken', k; end if;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'species_behavior_principles', b.species_profile_id, to_jsonb(b), now() from public.species_behavior_principles b join px on px.id=b.species_profile_id;
  insert into public.species_fix_backup_20261225(table_name, species_profile_id, row_data, backed_up_at) select 'species_trials', t.species_profile_id, to_jsonb(t), now() from public.species_trials t join px on px.id=t.species_profile_id;
  update public.species_behavior_principles b set principle_name=px.new from px where px.id=b.species_profile_id;
  update public.animal_power_icons i set principle_name_at_authoring=px.new from px where px.id=i.species_profile_id and i.principle_name_at_authoring=px.old; get diagnostics w = row_count; if w<>14 then raise exception 'icons %', w; end if;
  select count(*) into k from public.species_trials t join px on px.id=t.species_profile_id where t.principle_name=px.old and position('Its principle is '||px.old||'.' in t.objective)>0 and t.principle_link like px.old||' becomes a filmable minute: %'; 
  update public.species_trials t set principle_name=px.new, objective=replace(t.objective,'Its principle is '||px.old||'.','Its principle is '||px.new||'.'), principle_link=px.new||substr(t.principle_link,length(px.old)+1)
    from px where px.id=t.species_profile_id and t.principle_name=px.old; get diagnostics w = row_count; if w<>16 or k<>16 then raise exception 'trials % %', w, k; end if;
  update public.species_principle_fusion_recipes f set receiver_principle_name=px.new from px where px.id=f.receiver_species_profile_id and f.receiver_principle_name=px.old;
  update public.species_principle_fusion_recipes f set donor_principle_name=px.new from px where px.id=f.donor_species_profile_id and f.donor_principle_name=px.old;
  if rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: 14 powers, % Trials', w; end if;
end $do$;
-- Two more names said something untrue and were changed in the same way: Crocodile Icefish 'Bloodless Cold' -> 'Clear-blood Cold'
-- (its blood is clear, not missing), Darwin's Frog 'Mouth-Brooded Shelter' -> 'Vocal-sac Nursery'.
-- And two more: Egyptian Plover 'Clean Partnership' -> 'Water to the Nest' (that it cleans the teeth of crocodiles is a legend; it carries
-- water to its buried eggs), Spotted Sharpnose Puffer 'Strategic Bluffing Strategy' -> 'Honest Warning' (it really is poisonous). The
-- expressions of these two and of the Southeastern Five-lined Skink were reworded with them.
-- Whoever renames a power has to change these in the same step: species_behavior_principles.principle_name, animal_power_icons
-- .principle_name_at_authoring (else the icon is drawn again), species_companion_voice.power_name (else the animal loses its own voice
-- in chats), species_trials (principle_name, principle_link and the sentence "Its principle is ..." in objective), and the fusion
-- recipes. 20 older Trials that still named a former power of their animal were put right on the same day.
