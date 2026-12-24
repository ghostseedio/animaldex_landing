# Handoff: two bulk reads for the website

`20270299000000_public_bulk_reads.sql` adds two read-only functions and changes nothing that exists. The website
works before it and after it, so it can be applied at any time, and undone at any time.

What each one is for:

- `get_public_species_sightings_all`: every animal's public sightings in one answer. A website build asks for them
  once per animal page today, about 2,470 times. It calls today's `get_public_species_sightings` for each animal, so
  what the public may see is decided there, as now (threatened animals show countries only).
- `voyage_population_events_v1`: only the rows of the Ark's log that change who is aboard. The animal pages' weekly
  trend and the survival pages' weekly figures come back with it; they are blank today, because a week of the whole
  log no longer fits. The home page's Ark reads 6 pages of it after a server start instead of about 400.

## 1. Rehearse and apply it (AnimalDex repo)

Check that the version is still free there, copy the file in, rehearse it, then apply it:

```bash
ls ~/AnimalDex/supabase/migrations/20270299000000*
```

```bash
cp handoff/animaldex-migrations/20270299000000_public_bulk_reads.sql ~/AnimalDex/supabase/migrations/
```

```bash
cd ~/AnimalDex && supabase/scripts/db-migrate.sh rehearse 20270299000000
```

```bash
cd ~/AnimalDex && supabase/scripts/db-migrate.sh apply 20270299000000
```

Commit the file in `~/AnimalDex`, so the repo and the database agree.

## 2. See that it worked

In the Supabase SQL editor. Both should answer in about a second or less; the first says how many animals have
sightings (475 on 2026-12-24), the second how many rows of the last day count.

```sql
select count(*) from jsonb_object_keys(public.get_public_species_sightings_all(8));
select jsonb_array_length(public.voyage_population_events_v1(now() - interval '1 day') -> 'events');
```

The website finds them by itself: a running server looks again every hour, a build straight away.

## 3. Undo it

Run `20270299000000_public_bulk_reads.rollback.sql` in the SQL editor. The website goes back to today's reads by
itself within the hour, and the weekly figures go blank again.
