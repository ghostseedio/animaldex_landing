-- The share of each mode for 54 two-mode animals that had none, or 0, for one of them, set by their nearest relatives;
-- the five newest animals had 1 instead of 100. The old profile goes to species_fix_backup_20261225 first.
do $do$
declare r record; v uuid; p jsonb; n int:=0; v_rehearse constant boolean:=%REHEARSE%;
begin
set local lock_timeout='5s'; set local statement_timeout='60s';
for r in select * from (values (12,70,30),(150,55,45),(727,70,30),(1706,65,35),(2435,90,10),(2437,80,20),(2441,70,30),
(2447,80,20),(2448,75,25),(2451,80,20),(2452,78,22),(2454,85,15),(2465,75,25),(2470,45,55),(2479,70,30),(2480,75,25),
(2484,70,30),(2487,40,60),(2489,55,45),(2490,60,40),(2491,90,10),(2501,60,40),(2507,75,25),(2510,88,12),(2511,65,35),
(2512,88,12),(2517,70,30),(2520,85,15),(2521,80,20),(2526,82,18),(2527,60,40),(2530,75,25),(2532,80,20),(2537,75,25),
(2538,90,10),(2541,80,20),(2546,75,25),(2548,90,10),(2550,65,35),(2554,88,12),(2555,88,12),(2557,90,10),(2561,88,12),
(2564,75,25),(2566,75,25),(2579,65,35),(2580,85,15),(2593,90,10),(2596,85,15),(2598,85,15),(2599,80,20),(2603,90,10),
(2604,75,25),(2606,85,15),(2315,100,null),(2565,100,null),(2592,100,null),(2595,100,null),(2609,100,null)) as x(num,a,b) loop
  select sp.id into strict v from public.species_profiles sp where sp.animaldex_number=r.num and coalesce(lower(sp.catalog_status),'active')<>'hidden';
  select s.frequency_profile into strict p from public.species_system_dynamics s where s.species_profile_id=v for update;
  if jsonb_array_length(p->'modes')<>(case when r.b is null then 1 else 2 end) then raise exception 'modes of %',r.num; end if;
  if r.b is not null and coalesce((p#>>'{modes,0,conceptual_weight}')::numeric,0)>0 and coalesce((p#>>'{modes,1,conceptual_weight}')::numeric,0)>0 then raise exception 'already has shares: %',r.num; end if;
  insert into public.species_fix_backup_20261225(table_name,species_profile_id,row_data) values ('frequency_profile',v,p);
  p:=jsonb_set(p,'{modes,0,conceptual_weight}',to_jsonb(r.a),true);
  if r.b is not null then p:=jsonb_set(p,'{modes,1,conceptual_weight}',to_jsonb(r.b),true); end if;
  update public.species_system_dynamics set frequency_profile=p,updated_at=now() where species_profile_id=v; n:=n+1;
end loop;
if v_rehearse then raise exception 'REHEARSAL OK, NOTHING SAVED: % rows',n; end if;
end $do$;
