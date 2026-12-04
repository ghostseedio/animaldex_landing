/**
 * EATING gap D (owner 12-05, lane RIG-FIX): tongue feeders show the tongue (`feed-tongue.ts`).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {feedTongueOf, tongueStrikeAt, tongueTarget, TONGUE_STYLES, FeedTongues, type FeedTongueStyle} from "@/ark-scene/feed-tongue";

test("who feeds with the tongue, and how", () => {
    const want: Record<string, FeedTongueStyle | null> = {
        "american-toad": "flip", "american-bullfrog": "flip", "tree-frog": "flip", "marsh-frog": "flip", "asian-common-toad": "flip", "fowlers-toad": "flip", "cane-toad": "flip", "southern-toad": "flip", "common-frog": "flip", "great-plains-toad": "flip",
        "veiled-chameleon": "shot",
        "central-bearded-dragon": "lick", "oriental-garden-lizard": "lick", "common-green-forest-lizard": "lick", "eastern-red-backed-salamander": "lick", "fire-salamander": "lick",
        "sunda-pangolin": "probe", "short-beaked-echidna": "probe",
        // A pipid has no tongue; suction feeders in the water; the plant eaters; a frog-named fish-eater it is not.
        "african-clawed-frog": null, axolotl: null, "chinese-giant-salamander": null, "green-iguana": null, "komodo-dragon": null, "frogmouth": null, "tawny-frogmouth": null, "sri-lanka-frogmouth": null, "monkfish": null, "goldfish": null
    };
    for (const [slug, style] of Object.entries(want)) assert.equal(feedTongueOf(slug), style, slug);
});

test("a strike: out fast, held on the food, back, within its measured time; seeded and its own", () => {
    for (const style of ["flip", "shot", "lick"] as FeedTongueStyle[]) {
        const s = TONGUE_STYLES[style];
        const bout = s.out + s.touch + s.back;
        let on = 0, peak = 0, strikes = 0, last = false, longest = 0, run = 0;
        const dt = 0.002;
        for (let t = 0; t < 600; t += dt) {
            const k = tongueStrikeAt(style, "forage", t, 0.37);
            const out = k ? k.out : 0;
            if (k) assert.ok(out >= 0 && out <= 1, `${style} ${out}`);
            const isOn = out > 0.001;
            if (isOn) {
                on++;
                run++;
                peak = Math.max(peak, out);
            } else run = 0;
            longest = Math.max(longest, run * dt);
            if (isOn && !last) strikes++;
            last = isOn;
        }
        assert.ok(peak > 0.99, `${style} reaches its food`);
        assert.ok(longest <= bout + 0.01, `${style} a strike lasts ${longest} s`);
        // About one strike a slot.
        const slots = 600 / s.forage;
        assert.ok(strikes > slots * 0.8 && strikes < slots * 1.2 + 1, `${style} ${strikes} strikes in ${slots} slots`);
    }
    // A frog's flip is over in under 0.16 s (a gape cycle of 80-150 ms); a chameleon's shot gets there in under 0.05 s.
    assert.ok(TONGUE_STYLES.flip.out + TONGUE_STYLES.flip.touch + TONGUE_STYLES.flip.back <= 0.16);
    assert.ok(TONGUE_STYLES.shot.out <= 0.05);
    // Probing: about 100 flicks a minute.
    let flicks = 0;
    let wasOut = false;
    for (let t = 0; t < 60; t += 0.005) {
        const k = tongueStrikeAt("probe", "forage", t, 0.5);
        const isOut = Boolean(k && k.out > 0.5);
        if (isOut && !wasOut) flicks++;
        wasOut = isOut;
    }
    assert.ok(flicks >= 90 && flicks <= 110, `probe ${flicks} a minute`);
    // Sitting in wait: only the sit-and-wait feeders, and rarely.
    assert.equal(tongueStrikeAt("lick", "wait", 3, 0.2), null);
    assert.equal(tongueStrikeAt("probe", "wait", 3, 0.2), null);
    // Two frogs do not strike in step.
    let differ = 0;
    for (let t = 0; t < 120; t += 0.01) if (Boolean(tongueStrikeAt("flip", "forage", t, 0.11)) !== Boolean(tongueStrikeAt("flip", "forage", t, 0.83))) differ++;
    assert.ok(differ > 0);
    // At a hunt's strike: out to its prey (and a probe does not hunt).
    assert.deepEqual(tongueStrikeAt("flip", "strike", 1, 0.1), {out: 1, slot: -1});
    assert.equal(tongueStrikeAt("probe", "strike", 1, 0.1), null);
});

test("where it reaches: a frog's pad on the ground a reach ahead, a chameleon's out ahead, a probe into the ground, a hunt's to its prey", () => {
    const L = 0.1;
    const root = {x: 0, y: 0.012, z: 0.04};
    const f = {x: 0, y: -0.1, z: 1};
    for (let slot = 0; slot < 20; slot++) {
        const a = tongueTarget("flip", root, f, L, 0, slot, 0.4, null);
        assert.ok(Math.abs(a.y - 0.002) < 1e-6 || a.y > 0, "on the ground, not under it");
        assert.ok(Math.abs(Math.hypot(a.x - root.x, a.y - root.y, a.z - root.z) - TONGUE_STYLES.flip.reach * L) < 1e-9);
        assert.ok(a.z > root.z, "ahead of it");
        assert.ok(Math.abs(Math.atan2(a.x - root.x, a.z - root.z)) <= 0.3 + 1e-9, "a little to one side at most");
    }
    // A chameleon on its branch (1 m up): out ahead its reach, a little down.
    const c = tongueTarget("shot", {x: 0, y: 1, z: 0}, {x: 1, y: 0, z: 0}, 0.4, 0, 3, 0.4, null);
    assert.ok(Math.abs(c.length - 0.3) < 1e-9 && c.y < 1 && c.y > 0.85 && c.x > 0.25);
    // Probing: down into the ground before its snout, its tip under the surface.
    const p = tongueTarget("probe", {x: 0, y: 0.03, z: 0.2}, {x: 0, y: -0.3, z: 1}, 0.4, 0, 1, 0.4, null);
    assert.ok(p.y < 0 && p.z > 0.2);
    // A hunt: to its prey, as far as a tongue reaches.
    const h = tongueTarget("flip", root, f, L, 0, -1, 0.4, {x: 0, y: 0.012, z: 0.06});
    assert.ok(Math.abs(h.z - 0.06) < 1e-9 && Math.abs(h.length - 0.02) < 1e-9);
    const far = tongueTarget("flip", root, f, L, 0, -1, 0.4, {x: 0, y: 0.012, z: 1});
    assert.ok(Math.abs(far.length - TONGUE_STYLES.flip.reach * L * 1.6) < 1e-9 && far.z < 0.1);
});

test("drawn: a tube from the mouth to how far out it is, and a pad at its tip (none for a probe)", () => {
    const t = new FeedTongues();
    t.set([
        {x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0.02, out: 0.5, style: "flip", length: 0.1},
        {x: 1, y: 0, z: 0, tx: 1, ty: -0.1, tz: 0.1, out: 1, style: "probe", length: 0.4},
        {x: 2, y: 0, z: 0, tx: 2, ty: 0, tz: 0.1, out: 0, style: "shot", length: 0.4}
    ]);
    assert.equal(t.tube.count, 2);
    assert.equal(t.pad.count, 1);
    const e = t.tube.instanceMatrix.array;
    // The frog's tube's long axis: half of the 2 cm, along +z.
    assert.ok(Math.abs(e[10] - 0.01) < 1e-6);
    // The pad at the tip.
    const pe = t.pad.instanceMatrix.array;
    assert.ok(Math.abs(pe[14] - 0.01) < 1e-6);
});
