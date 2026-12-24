# Handoff: two bulk reads for the website

`20270299000000_public_bulk_reads.sql` adds two read-only functions and changes nothing that exists. The website
works before it and after it, so it can be applied at any time, and undone at any time.

What each one is for:

- `get_public_species_sightings_all`: every animal's public sightings in one answer. A website build asks for them
  once per animal page today, about 2,470 times. It calls today's `get_public_species_sightings` for each animal, so
  what the public may see is decided there, as now (threatened animals show countries only).
- `voyage_population_events_v1`: only the rows of the Ark's log that change who is aboard. The animal pages' weekly
  trend and the survival pages' weekly figures come back with it; they are blank today, because a week of the whole
  log no longer fits. The home page's Ark reads a few pages of it after a server start instead of about 400.

Every command below can be pasted as it is, from any folder, once this page is on `main`.

## 1. Copy the two files into the AnimalDex repo

Check that the version is still free. "No such file or directory" is the good answer; if it lists a file, stop here.

```bash
ls ~/AnimalDex/supabase/migrations/20270299000000*
```

The migration, then its undo file. Each prints nothing when it worked.

```bash
curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/handoff/animaldex-migrations/20270299000000_public_bulk_reads.sql -o ~/AnimalDex/supabase/migrations/20270299000000_public_bulk_reads.sql
```

```bash
curl -fsSL https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/handoff/animaldex-migrations/20270299000000_public_bulk_reads.rollback.sql -o ~/AnimalDex/supabase/rollbacks/20270299000000_public_bulk_reads.sql
```

## 2. Rehearse it, then apply it

The rehearsal must end without an error. If it shows one, stop: nothing has changed, and nothing on the website
depends on this.

```bash
cd ~/AnimalDex && supabase/scripts/db-migrate.sh rehearse 20270299000000
```

```bash
cd ~/AnimalDex && supabase/scripts/db-migrate.sh apply 20270299000000
```

Then commit the two files in `~/AnimalDex`, so the repo and the database agree.

## 3. See that it worked

In the Supabase SQL editor, one after the other. They ask as a visitor does, with a visitor's 3 seconds.

How many animals have sightings: 476 on 2026-12-24, in about 1.3 seconds.

```sql
begin; set local role anon; set local statement_timeout = '3s';
select count(*) from jsonb_object_keys(public.get_public_species_sightings_all(8));
```

How many rows of the Ark's last day count: some hundreds, at once.

```sql
begin; set local role anon; set local statement_timeout = '3s';
select jsonb_array_length(public.voyage_population_events_v1(now() - interval '1 day') -> 'events');
```

If one says "canceling statement due to statement timeout", the website is not harmed (it goes on as it does today),
but the function is not helping either: undo it, and tell whoever looks after the website.

The website finds the functions by itself. The home page and the survival pages change within about an hour. An
animal's page is made again once a day, so its weekly trend shows within a day, or straight away with the next release;
that release is also the first to use the sightings function, which only builds ask for.

## 4. Undo it

Paste `20270299000000_public_bulk_reads.rollback.sql` into the SQL editor and run it. The website goes back to today's
reads by itself within the hour, and the weekly figures go blank again.
