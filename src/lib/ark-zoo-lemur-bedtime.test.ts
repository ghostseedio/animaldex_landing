/**
 * ZOO-FIX (the owner, 2026-12-01, a ring-tailed lemur asleep standing on the primate house's floor: "this needs fixing,
 * it should go to climb up a tree when it wants to sleep: Lemurs sleep in trees, nests, caves, or on the ground"):
 * a primate house lemur's bedtime (`islands/town/zoo-swing.ts` zooSleepFrame with its bedtime).
 *
 * - Through a night, every pose it sleeps in is up the hall's climbing tree, out on a limb; never on the floor.
 * - It gets there and back: walked to the trunk, climbed, out along the limb before it sleeps, and down after it wakes,
 *   never more than a walk's step in a second (before: it jumped 8 to 15 m onto a beam as it fell asleep).
 * - The ring-tails, who sleep huddled, share one limb side by side, touching; a kind that sleeps apart takes its own.
 * - Any other climber (a macaque) still sleeps on the frames' beams, and now climbs up to them too.
 * - The lemurs' sleep posture is a curl (`sleep.json`): the rig's `sleep_curl` when it has one.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type {ArkAnimal} from "@/ark-scene/types";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {hallClimbs, hallLimbs} from "@/ark-scene/islands/town/render/zoo-houses";
import {zooSleepFrame, zooTreeBed} from "@/ark-scene/islands/town/zoo-swing";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {modelBase} from "@/ark-scene/grounding/base";
import {arkBody} from "@/ark-scene/stats";
import {sleepPostureClips, sleepStyle} from "@/ark-scene/sleep";
import {isAwake, sunElevation} from "@/lib/ark-daylight";
import {islandHours} from "@/lib/ark-clock";

const RESIDENTS: Array<[string, string, string | null]> = [
    ["rt-a", "ring-tailed-lemur", "Lemur catta"],
    ["rt-b", "ring-tailed-lemur", "Lemur catta"],
    ["rt-c", "ring-tailed-lemur", "Lemur catta"],
    ["ruffed", "black-and-white-ruffed-lemur", "Varecia variegata"],
    ["macaque", "long-tailed-macaque", "Macaca fascicularis"]
];

function hall() {
    const list: ArkAnimal[] = RESIDENTS.map(([id, slug, scientific]) => ({id: `lb-${id}`, species_profile_id: `sp-${slug}`, name: slug, scientific_name: scientific, model_slug: slug, zone: "rainforest", activity: "diurnal", arrived_at: "2026-11-01T10:00:00Z", brought_by: {label: "x", named: false}, mine: false, area: "zoo", island: "town", enclosure: "primate_house-1"}) as ArkAnimal);
    const placed = placeTownAnimals(list);
    return {list, placed};
}

/** Every resident's drawn place from 17:00 to 07:00 island time, a second apart, as the scene draws a held one. */
function night() {
    const {list, placed} = hall();
    const out = new Map<string, {slug: string; length: number; floor: number; limbs: ReturnType<typeof hallLimbs>; climbs: ReturnType<typeof hallClimbs>; poses: Array<{epoch: number; awake: boolean; x: number; y: number; z: number; phase: string | null}>}>();
    const start = Date.UTC(2026, 11, 1, 17) / 1000;
    for (const a of list) {
        const info = placed.town.get(a.id)!;
        const e = info.enclosure!;
        assert.equal(e.type, "primate_house", a.id);
        const place = placed.places.get(a.id)!;
        const length = arkBody(a, modelBase(a.model_slug)?.plan ?? null).display;
        const social = sleepStyle(a.model_slug).social;
        const mates = social === "huddle" ? list.filter((b) => b.model_slug === a.model_slug && placed.town.get(b.id)?.enclosure?.id === e.id).map((b) => b.id).sort() : [];
        const beds = Array.from(new Set(list.filter((b) => /lemur$/.test(b.model_slug) && placed.town.get(b.id)?.enclosure?.id === e.id).map((b) => zooTreeBed(b.id, b.model_slug, sleepStyle(b.model_slug).social === "huddle")))).sort();
        const spot = {x: place.x, y: place.ground, z: place.z};
        const limbs = hallLimbs(e);
        const climbs = hallClimbs(e);
        const poses: Array<{epoch: number; awake: boolean; x: number; y: number; z: number; phase: string | null}> = [];
        for (let t = 0; t <= 14 * 3600; t += 1) {
            const epoch = start + t;
            const awake = isAwake("diurnal", sunElevation(islandHours(epoch * 1000, 0)));
            const f = zooSleepFrame(a, climbs, awake, behaviourProfile(a.model_slug).roost, {limbs, mates, beds, length, spot, epoch, activity: "diurnal"});
            poses.push({epoch, awake, x: f ? f.x : spot.x, y: f ? f.y : spot.y, z: f ? f.z : spot.z, phase: f?.phase ?? null});
        }
        out.set(a.id, {slug: a.model_slug, length, floor: place.ground, limbs, climbs, poses});
    }
    return out;
}

const nights = night();

function onLimb(limbs: ReturnType<typeof hallLimbs>, p: {x: number; y: number; z: number}): number {
    for (let i = 0; i < limbs.length; i++) {
        const l = limbs[i];
        const v = [l.tip[0] - l.fork[0], l.tip[1] - l.fork[1], l.tip[2] - l.fork[2]];
        const k = Math.max(0, Math.min(1, ((p.x - l.fork[0]) * v[0] + (p.y - l.fork[1]) * v[1] + (p.z - l.fork[2]) * v[2]) / (v[0] * v[0] + v[1] * v[1] + v[2] * v[2])));
        if (Math.hypot(p.x - l.fork[0] - v[0] * k, p.y - l.fork[1] - v[1] * k, p.z - l.fork[2] - v[2] * k) < 0.2) return i;
    }
    return -1;
}

test("a primate house lemur sleeps the whole night up the hall's climbing tree, out on a limb, never on the floor", () => {
    let asleep = 0;
    for (const [id, n] of Array.from(nights)) {
        if (!/lemur$/.test(n.slug)) continue;
        assert.ok(n.limbs.length >= 2, `the hall has a climbing tree with limbs (${n.limbs.length})`);
        for (const p of n.poses) {
            if (p.awake) continue;
            asleep++;
            assert.ok(onLimb(n.limbs, p) >= 0, `${id} asleep at ${p.epoch} off the tree's limbs: ${JSON.stringify(p)}`);
            assert.ok(p.y - n.floor > 1.5, `${id} asleep ${(p.y - n.floor).toFixed(2)} m over the floor`);
        }
    }
    assert.ok(asleep > 4 * 30000, `${asleep} sleeping poses`);
});

test("it climbs up before it sleeps and down after it wakes, a walk's step a second at most (no jump to its bed)", () => {
    for (const [id, n] of Array.from(nights)) {
        let up = 0;
        let down = 0;
        let worst = 0;
        for (let i = 1; i < n.poses.length; i++) {
            const a = n.poses[i - 1];
            const b = n.poses[i];
            worst = Math.max(worst, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
            if (b.awake && b.phase === "climb") (b.epoch - n.poses[0].epoch < 7 * 3600 ? up++ : down++);
        }
        assert.ok(worst < 1.7, `${id}: ${worst.toFixed(2)} m in a second`);
        assert.ok(up >= 2 && down >= 2, `${id}: climbed up for ${up} s, down for ${down} s`);
    }
});

test("the ring-tails share one limb, side by side and touching; the ruffed lemur, who sleeps apart, takes its own", () => {
    const seat = (id: string) => nights.get(id)!.poses.find((p) => !p.awake)!;
    const rings = ["lb-rt-a", "lb-rt-b", "lb-rt-c"].map((id) => ({id, p: seat(id), n: nights.get(id)!}));
    const limb = onLimb(rings[0].n.limbs, rings[0].p);
    for (const r of rings) assert.equal(onLimb(r.n.limbs, r.p), limb, `${r.id} on the leader's limb`);
    const length = rings[0].n.length;
    for (let i = 0; i < rings.length; i++) {
        for (let j = i + 1; j < rings.length; j++) {
            const d = Math.hypot(rings[i].p.x - rings[j].p.x, rings[i].p.z - rings[j].p.z);
            assert.ok(d > length * 0.25, `${rings[i].id} and ${rings[j].id} not on one spot (${d.toFixed(2)} m)`);
        }
    }
    // (Each next to another, a body's width apart: a huddle, not a row of strangers.)
    for (const r of rings) {
        const nearest = Math.min(...rings.filter((o) => o !== r).map((o) => Math.hypot(o.p.x - r.p.x, o.p.z - r.p.z)));
        assert.ok(nearest <= length * 0.5, `${r.id} ${nearest.toFixed(2)} m from the nearest`);
    }
    assert.equal(sleepStyle("black-and-white-ruffed-lemur").social, "apart");
    const ruffed = nights.get("lb-ruffed")!;
    const own = onLimb(ruffed.limbs, seat("lb-ruffed"));
    assert.ok(own >= 0 && own !== limb, `the ruffed lemur on limb ${own}, the ring-tails on ${limb}`);
});

test("a macaque still sleeps on the frames' high beams (not the lemurs' tree), and climbs up to them", () => {
    const n = nights.get("lb-macaque")!;
    const asleep = n.poses.filter((p) => !p.awake);
    assert.ok(asleep.length > 30000);
    for (const p of asleep.slice(0, 200)) {
        assert.equal(onLimb(n.limbs, p), -1);
        assert.ok(p.y - n.floor > 2, `on a beam: ${(p.y - n.floor).toFixed(2)} m up`);
    }
});

test("the lemurs' sleep posture is a curl (its rig's sleep_curl when it has one); ring-tails huddle", () => {
    for (const slug of ["ring-tailed-lemur", "black-and-white-ruffed-lemur", "eastern-lesser-bamboo-lemur", "greater-bamboo-lemur", "fat-tailed-dwarf-lemur"]) assert.equal(sleepStyle(slug).posture, "curl", slug);
    assert.equal(sleepStyle("ring-tailed-lemur").social, "huddle");
    assert.deepEqual(sleepPostureClips("curl").slice(0, 1), ["sleep_curl"]);
});
