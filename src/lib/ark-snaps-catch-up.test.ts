/** Ark snaps, a just-arrived animal or person (owner 2026-12-24): `scripts/ark-snaps/catch-up.mjs`. */
import assert from "node:assert/strict";
import {test} from "node:test";
import {bringAboard, readWorld, remountDue, REMOUNT_GAP_MS, REMOUNT_HIGH_LOAD, worldAnimals} from "../../scripts/ark-snaps/catch-up.mjs";
import {arkSnapPersonState} from "@/lib/ark-snaps/state";

const NEW = {id: "new-one", model_slug: "domestic-dog"};
const WORLD = {animals: [{id: "old-one", model_slug: "red-deer"}, NEW]};

/** A page holding the animals of its last read. */
function page(ids: string[], takes = true) {
    const held = new Set(ids);
    const kept: unknown[] = [];
    let reads = 0;
    return {
        kept,
        reads: () => reads,
        has: async (id: string) => held.has(id),
        read: async () => ((reads += 1), WORLD),
        keep: (world: unknown) => void kept.push(world),
        update: async (world: unknown) => {
            if (takes) for (const animal of worldAnimals(world)) held.add(animal.id);
        }
    };
}

test("one already in the page's world costs no read", async () => {
    const p = page(["old-one"]);
    assert.equal((await bringAboard({id: "old-one", ...p})).state, "aboard");
    assert.equal(p.reads(), 0);
});

test("one that arrived since the page's read is brought in by a fresh read", async () => {
    const p = page(["old-one"]);
    assert.deepEqual(await bringAboard({id: "new-one", ...p}), {state: "caught-up", slug: "domestic-dog"});
    assert.deepEqual(p.kept, [WORLD]);
});

test("one the page cannot take still has its model, for its portrait", async () => {
    const refused = await bringAboard({id: "new-one", ...page(["old-one"], false)});
    assert.equal(refused.state, "missed");
    assert.equal(refused.slug, "domestic-dog");
    const broken = await bringAboard({id: "new-one", ...page(["old-one"]), update: async () => { throw new Error("page gone"); }});
    assert.deepEqual([broken.state, broken.slug, broken.why], ["missed", "domestic-dog", "page gone"]);
});

test("one the Ark no longer has, or a read that fails, never throws", async () => {
    assert.equal((await bringAboard({id: "gone", ...page(["old-one"])})).state, "not-there");
    const failed = await bringAboard({id: "new-one", ...page(["old-one"]), read: async () => { throw new Error("503"); }});
    assert.deepEqual([failed.state, failed.why], ["missed", "503"]);
});

test("the world is the database's read, else the site's; both answers' shapes are read", async () => {
    const first = await readWorld([["db", async () => WORLD], ["site", async () => assert.fail("not asked")]]);
    assert.equal(first.from, "db");
    const second = await readWorld([["db", async () => { throw new Error("timeout"); }], ["site", async () => ({available: true, snapshot: WORLD})]]);
    assert.equal(second.from, "site");
    assert.equal(worldAnimals(second.world).length, 2);
    await assert.rejects(readWorld([["db", async () => null], ["site", async () => ({available: false})]]), /could not be read/);
});

test("a second page is mounted at the half hour, or a little after a miss, never two or under load", () => {
    const base = {refreshing: null, wanted: false, mountedAt: 0, every: 30 * 60_000, load: 5};
    assert.equal(remountDue({...base, now: 10 * 60_000}), false);
    assert.equal(remountDue({...base, now: 31 * 60_000}), true);
    assert.equal(remountDue({...base, wanted: true, now: REMOUNT_GAP_MS + 1}), true);
    assert.equal(remountDue({...base, wanted: true, now: REMOUNT_GAP_MS - 1}), false);
    assert.equal(remountDue({...base, wanted: true, now: REMOUNT_GAP_MS + 1, load: REMOUNT_HIGH_LOAD + 1}), false);
    assert.equal(remountDue({...base, refreshing: {}, now: 31 * 60_000}), false);
});

test("a person's words are what their figure was drawn doing, and where", () => {
    const walking = arkSnapPersonState({what: "pavement", pose: "walk"}, {hour: 2.21, dark: 0.88});
    assert.deepEqual([walking.activity, walking.place_words, walking.dark, walking.sight?.light, walking.kept_in], ["moving", "out walking in the town", true, "night", undefined]);
    const asleep = arkSnapPersonState({what: "sleep", pose: "lie"}, {hour: 3, dark: 0.9});
    assert.deepEqual([asleep.activity, asleep.place_words, asleep.kept_in], ["asleep", "at home in the town", "a home"]);
    const sitting = arkSnapPersonState({what: "bench", pose: "sit"}, {hour: 17, dark: 0});
    assert.deepEqual([sitting.activity, sitting.place_words], ["resting", "on a bench in the town"]);
    const other = arkSnapPersonState({what: "something-new", pose: "stand"}, {hour: 12, dark: 0});
    assert.deepEqual([other.activity, other.place_words, other.sight?.light], ["awake", "the town", "day"]);
});
