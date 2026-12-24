/**
 * Ark snaps, a just-arrived animal (owner 2026-12-24, "Hang on, I'll show you where I am" and then no picture): the warm
 * page holds the world as it was read when it was mounted, so an animal aboard for a few minutes was in neither the scene
 * nor `slugOf`, and its photo failed. Before a shot the page is asked for the animal; if it has none, the world is read
 * afresh and handed to the page as it is (the scene's own `update`, as /ark's refresh does: no remount), so the photo is
 * the real scene's, seconds after it landed. The model is the public read's own `model_slug`, the one the scene draws.
 */

/** A page is mounted again for a miss at most this often. */
export const REMOUNT_GAP_MS = 3 * 60_000;
/** Above this load (1 minute) no extra remount is started (the job's own limit, job.sh). */
export const REMOUNT_HIGH_LOAD = 40;

/** The read's animals: production's RPC answers the snapshot itself, the site's route wraps it. */
export const worldAnimals = (world) => (world?.snapshot ?? world)?.animals ?? [];

/** The first of these reads that answers with an Ark that has animals: `[[label, async () => world], …]`, else why each failed. */
export async function readWorld(sources) {
    const failed = [];
    for (const [from, read] of sources) {
        try {
            const world = await read();
            if (worldAnimals(world).length) return {world, from};
            failed.push(`${from}: no animals`);
        } catch (error) {
            failed.push(`${from}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    throw new Error(`the Ark could not be read (${failed.join("; ")})`);
}

/**
 * The asked animal in the page's world. `has(id)` / `update(world, ids)`: the page's own; `read()`: a fresh world;
 * `keep(world)`: it is saved for the next mount and the replays. Never throws: a shot still goes on to its last resort.
 *   aboard     the page had it already (no read)
 *   caught-up  the fresh world brought it in
 *   not-there  the fresh world has no such animal either (gone, or never aboard)
 *   missed     it is aboard, but the page could not take it (`slug` for its portrait; a remount is wanted)
 */
export async function bringAboard({id, has, read, keep, update}) {
    if (await has(id).catch(() => false)) return {state: "aboard", slug: null};
    let world;
    try {
        world = await read();
    } catch (error) {
        return {state: "missed", slug: null, why: error instanceof Error ? error.message : String(error)};
    }
    const row = worldAnimals(world).find((animal) => animal.id === id);
    if (!row) return {state: "not-there", slug: null};
    const slug = typeof row.model_slug === "string" && row.model_slug ? row.model_slug : null;
    try {
        keep(world);
        await update(world, [id]);
        if (await has(id)) return {state: "caught-up", slug};
        return {state: "missed", slug, why: "the page did not take it"};
    } catch (error) {
        return {state: "missed", slug, why: error instanceof Error ? error.message : String(error)};
    }
}

/** Whether to mount a second page now: the half-hourly read, or one wanted after a miss (not too soon, not under load). */
export function remountDue({refreshing, wanted, mountedAt, now, every, load}) {
    if (refreshing) return false;
    if (now - mountedAt > every) return true;
    return wanted && now - mountedAt > REMOUNT_GAP_MS && load <= REMOUNT_HIGH_LOAD;
}
