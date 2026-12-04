// resume18 item 3 (the owner: buried sleepers "really sink into sand/soil/mud"; the status says buried only when they
// have): `sleep.ts` diggable decides where a buried sleeper sinks; the town's paved query (`islands/scene.ts` paved)
// is drawnSurfaceAt over the plan's streets.
import assert from "node:assert/strict";
import test from "node:test";
import {BED_RAISED, BED_ROCK_SLOPE, POSTURE_SPECS, buriedSink, diggable, stepSleep, type BedGround} from "@/ark-scene/sleep";
import {drawnSurfaceAt} from "@/ark-scene/islands/town/pavement-overlap";
import {clipStreets} from "@/ark-scene/islands/town/street-clip";
import {townPlan} from "@/ark-scene/islands/town/plan";
import micro from "@/ark-scene/microhabitats.json";
import styles from "../../data/ark/sleep-styles.json";

const soil: BedGround = {spot: null, raised: 0, paved: false, frozen: false, rock: false, kept: null};

test("buried sleepers sink into sand, soil, mud and litter only", () => {
    assert.equal(diggable(soil), true);
    assert.equal(diggable({...soil, spot: "leaf_litter"}), true);
    // (A slope's few centimetres between the drawn tile and the land, and a garden's raised bed: still ground.)
    assert.equal(diggable({...soil, raised: BED_RAISED}), true);
    for (const spot of ["bark", "flowers", "rocks", "house", "lamp", "pond_surface"]) assert.equal(diggable({...soil, spot}), false, spot);
    assert.equal(diggable({...soil, raised: BED_RAISED + 0.01}), false, "a floor, a deck or a roof");
    assert.equal(diggable({...soil, paved: true}), false, "a road or a pavement");
    assert.equal(diggable({...soil, frozen: true}), false, "ice or snow");
    assert.equal(diggable({...soil, rock: true}), false, "a rock face");
    assert.ok(BED_ROCK_SLOPE >= 1);
    // Kept: a vivarium's substrate takes it, even raised on its stand; a room's floor never does.
    assert.equal(diggable({...soil, raised: 0.9, kept: "substrate"}), true);
    assert.equal(diggable({...soil, kept: "floor"}), false);
});

test("every buried sleeper's micro spot: litter dwellers dig in, a bark or house dweller lies on top", () => {
    const species = (styles as {species: Array<{slug: string; posture: string; alts?: string[]}>}).species;
    const buried = species.filter((s) => s.posture === "buried" || (s.alts ?? []).includes("buried")).map((s) => s.slug);
    assert.ok(buried.length >= 5, `${buried.length} buried sleepers`);
    const rows = (micro as unknown as {species: Record<string, [string, ...string[]]>}).species;
    for (const slug of buried) {
        const spot = rows[slug]?.[0] ?? null;
        assert.equal(diggable({...soil, spot}), spot === null || spot === "leaf_litter", `${slug} (${spot ?? "ground"})`);
    }
});

test("the town's roads, kerbs and pavements are paved; off them is not", () => {
    const clip = clipStreets(townPlan().streets);
    let checked = 0;
    for (const street of townPlan().streets.slice(0, 40)) {
        if (street.line.length < 2) continue;
        const [a, b] = street.line;
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        assert.notEqual(drawnSurfaceAt(clip, mx, mz), "off", `${street.id} middle`);
        checked++;
        // Well off its side, past the pavement: a garden, a verge, a field (or another street, which is fine).
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const off = street.width / 2 + street.pavement + 6;
        const ox = mx + ((b.z - a.z) / len) * off;
        const oz = mz - ((b.x - a.x) / len) * off;
        const there = drawnSurfaceAt(clip, ox, oz);
        assert.ok(["off", "road", "kerb", "slab", "walk"].includes(there));
    }
    assert.ok(checked >= 10, `${checked} streets checked`);
});

test("a clock set back never drives a sleeper out of 0..1: a buried one still sinks after it", () => {
    // (The page's clips harness sets the clock back by hours: the hermit crab's t went to -39,510 and it never sank.)
    for (const asleep of [true, false]) {
        for (const start of [0, 0.4, 1]) {
            const t = stepSleep(start, asleep, -39_511, 1.2);
            assert.ok(t >= 0 && t <= 1, `${asleep} from ${start}: ${t}`);
            assert.equal(t, start, "a step back counts as none");
        }
    }
    let t = stepSleep(1, true, -39_511, 1.2);
    for (let i = 0; i < 200; i++) t = stepSleep(t, true, 1 / 60, 1.2);
    assert.equal(t, 1);
    assert.ok(buriedSink({t, spec: POSTURE_SPECS.buried}, false) > 0.4);
});
