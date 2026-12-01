/**
 * ZOO-FIX (the owner, 2026-12-01: "the bridge in the aviary has no collission nor texture / detail, birds are walking
 * through it"): the free-flight dome's boardwalk (`islands/town/dome-boardwalk.ts`).
 *
 * - Built: its deck one surface from the path up its ramp, along it and down (no step at a bent), its lamps on it.
 * - Solid: its deck, balustrade and posts are town colliders; a bird under it is clear of it, one at its height is not.
 * - The scene's dome birds through an Ark day: none inside it after the collisions' last word.
 * - Steered (practice): a pheasant walks up the ramp and along the deck to its far end, the balustrade holds it on, and
 *   from the bank beside it it never gets through.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import type {ArkAnimal} from "@/ark-scene/types";
import {BOARDWALK, domeBoardwalkLamps, domeBoardwalkStations, domeBoardwalkTop} from "@/ark-scene/islands/town/dome-boardwalk";
import {DOME_ID, lagoonNorm} from "@/ark-scene/islands/town/dome";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {keepInDome, keepInPen, maskBox, penKeep, placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {poseOnTrip, scheduleWorld, tripAt, withLazyRoost, type Trip} from "@/ark-scene/behaviour-schedule";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {modelBase} from "@/ark-scene/grounding/base";
import {arkBody} from "@/ark-scene/stats";
import {islandHours} from "@/lib/ark-clock";
import {colliderDistance, spansCollider} from "@/ark-scene/collide/colliders";
import {bodyShape} from "@/ark-scene/collide/bodies";
import {pushOut} from "@/ark-scene/collide/resolve";
import {PracticeRoom, type PracticeFrame} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
import {TOWN_HALF} from "@/ark-scene/islands/town/plan";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";

const OPEN = [DOME_ID];

test("the boardwalk's deck: one surface from the path up its ramp, along it and down again; its lamps on it, none in the water", () => {
    const st = domeBoardwalkStations();
    const first = st[0];
    const last = st[st.length - 1];
    assert.ok(Math.abs(first.top - townHeight(first.x, first.z)) < 0.01 && Math.abs(last.top - townHeight(last.x, last.z)) < 0.01, "each ramp's foot flush with the path");
    // Along its line every 5 cm: never a step a walker's stride reads as a wall (the core's 0.9 rise over run).
    let steepest = 0;
    for (let i = 1; i < st.length; i++) {
        const a = st[i - 1];
        const b = st[i];
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        let was: number | null = null;
        for (let u = 0; u <= span; u += 0.05) {
            const y = domeBoardwalkTop(a.x + ((b.x - a.x) * u) / span, a.z + ((b.z - a.z) * u) / span);
            assert.ok(y !== null, `on the deck at bay ${i}, ${u.toFixed(2)} m`);
            if (was !== null) steepest = Math.max(steepest, Math.abs(y - was) / 0.05);
            was = y;
        }
    }
    assert.ok(steepest < 0.35, `steepest ${steepest.toFixed(2)}`);
    const flat = st[Math.floor(st.length / 2)];
    assert.ok(flat.top - townHeight(flat.x, flat.z) > 1.2, "raised over the lagoon's end");
    assert.equal(domeBoardwalkTop(flat.x - flat.dz * (BOARDWALK.width / 2 + 0.2), flat.z + flat.dx * (BOARDWALK.width / 2 + 0.2)), null, "off its side, not on it");
    for (const l of domeBoardwalkLamps()) {
        const top = domeBoardwalkTop(l.x, l.z);
        assert.ok(top !== null && Math.abs(top - l.y) < 0.02, "a lamp stands on the deck");
    }
    assert.ok(st.some((s) => lagoonNorm(s.x, s.z) < 1), "over the water");
});

test("the boardwalk is solid: its deck, balustrade and posts are colliders; under the deck a bird is clear, at its height it is not", () => {
    const set = townColliderSet(OPEN, {x: 0, z: 0});
    const mine = set.list.filter((c) => c.id.startsWith("town:dome-boardwalk:"));
    const st = domeBoardwalkStations();
    assert.ok(mine.filter((c) => c.id.includes(":deck-")).length >= st.length - 1);
    assert.equal(mine.filter((c) => c.id.includes(":post-")).length, st.length * 2);
    assert.equal(mine.filter((c) => c.id.includes(":rail-")).length, (st.length - 1) * 2);
    // Every point of the deck is inside a deck piece; a pheasant-sized body standing on the bank under the flat deck is
    // clear of it, the same body at the deck's height (walking through it) is inside it.
    const deck = mine.filter((c) => c.id.includes(":deck-"));
    const flat = st[Math.floor(st.length / 2) + 2];
    const x = flat.x;
    const z = flat.z;
    assert.ok(deck.some((c) => colliderDistance(c, x, z) < 0));
    const g = townHeight(x, z);
    assert.ok(!deck.some((c) => colliderDistance(c, x, z) < 0.2 && spansCollider(c, g, 0.6)), "a 60 cm bird under it is clear");
    assert.ok(deck.some((c) => colliderDistance(c, x, z) < 0.2 && spansCollider(c, flat.top - 0.3, 0.6)), "at its height, inside it");
});

type Profile = {slug: string; zone: string};
const BY = new Map((JSON.parse(readFileSync(path.join(process.cwd(), "data/ark/behaviour-profiles.json"), "utf8")) as {profiles: Profile[]}).profiles.map((p) => [p.slug, p]));
const KINDS = ["greater-flamingo", "scarlet-ibis", "mute-swan", "mallard", "grey-crowned-crane", "blue-and-yellow-macaw", "palm-cockatoo", "toco-toucan", "green-peafowl", "great-curassow", "victoria-crowned-pigeon", "golden-pheasant", "himalayan-monal"];

test("the scene's dome birds through an Ark day: none inside the boardwalk after the collisions' last word", () => {
    let i = 0;
    const list: ArkAnimal[] = [];
    for (const slug of KINDS) for (let k = 0; k < 3; k++, i++) list.push({id: `bw-${String(i).padStart(4, "0")}-${slug}`, species_profile_id: `sp-${slug}`, name: slug, scientific_name: null, model_slug: slug, zone: (BY.get(slug)?.zone ?? "rainforest") as ArkAnimal["zone"], arrived_at: `2026-11-0${1 + (i % 9)}T10:00:00Z`, brought_by: {label: "x", named: false}, mine: false, area: "zoo", island: "town", enclosure: `aviaries-${1 + (i % 4)}`} as ArkAnimal);
    const placed = placeTownAnimals(list);
    const set = townColliderSet(placed.open, {x: 0, z: 0});
    const mine = set.list.filter((c) => c.id.startsWith("town:dome-boardwalk:"));
    const world = scheduleWorld(townWorldSampler(placed.open, {x: 0, z: 0}, set));
    const start = Date.UTC(2026, 10, 12) / 1000;
    const hoursAt = (epoch: number) => islandHours(epoch * 1000, 0);
    let poses = 0;
    const inside: string[] = [];
    for (const a of list) {
        const info = placed.town.get(a.id)!;
        if (info.enclosure?.id !== DOME_ID) continue;
        const place = placed.places.get(a.id)!;
        const plan = modelBase(a.model_slug)?.plan ?? null;
        const length = arkBody(a, plan).display;
        const own = withLazyRoost({id: a.id, zone: a.zone, home: {x: place.x, y: place.ground, z: place.z}, length, sea: false, range: Math.max(info.range, 0.6) * 1.5}, () => null);
        const b = bodyShape(a.model_slug, length);
        const keep = penKeep(maskBox(info.enclosure!.mask), info.enclosureMargin!, 0, 0);
        let trip: Trip | null = null;
        for (let t = 0; t < 3300; t += 4) {
            const epoch = start + t;
            if (!trip || epoch < trip.start || epoch >= trip.end) trip = tripAt(world, behaviourProfile(a.model_slug, plan), own, epoch, hoursAt, a.activity ?? null, trip);
            const at = poseOnTrip(world, trip, epoch);
            const pose = {x: at.x, z: at.z, base: at.y};
            keepInPen(maskBox(info.enclosure!.mask), info.enclosureMargin!, pose);
            keepInDome(length, pose);
            const yaw = at.yaw ?? 0;
            const out = pushOut(set, {id: a.id, radius: b.radius, half: b.half, height: b.height}, {x: pose.x, y: pose.base, z: pose.z, yaw, aloft: Boolean(at.aloft)}, keep);
            poses++;
            for (const k of [-1, 0, 1]) {
                const px = out.x + Math.sin(yaw) * b.half * k;
                const pz = out.z + Math.cos(yaw) * b.half * k;
                const hit = mine.find((c) => colliderDistance(c, px, pz) < b.radius - 0.02 && spansCollider(c, pose.base, b.height));
                if (hit) inside.push(`${a.model_slug} in ${hit.id}`);
            }
        }
    }
    assert.ok(poses > 20000, `${poses} poses`);
    assert.deepEqual(inside.slice(0, 6), []);
});

test("steered: a pheasant walks up the ramp and along the deck to its far end, held on by the balustrade; from the bank it never gets through", () => {
    const set = townColliderSet(OPEN, {x: 0, z: 0});
    const sampler = townWorldSampler(OPEN, {x: 0, z: 0}, set);
    const terrain = new CentredTerrain("town", TOWN_HALF, sampler, {x: 0, z: 0});
    const bird = {id: "00000000-0000-4000-8000-00000000b1d0", slug: "golden-pheasant", zone: "woodland" as const, area: "zoo" as const};
    const room = (x: number, z: number, yaw: number) => new PracticeRoom({animal: bird, start: {x, z, yaw}, terrain, now: 0, colliders: sampler.colliders ?? null, walkTop: (px, pz) => sampler.walkTop!(px, pz)});
    const st = domeBoardwalkStations();
    let t = 0;
    const steer = (r: PracticeRoom, dx: number, dz: number, seconds: number, each?: (f: PracticeFrame) => void) => {
        let f: PracticeFrame | null = null;
        for (let i = 0; i < seconds * 60; i++) {
            t += 1000 / 60;
            f = r.step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: true} as ControlInput, 1 / 60, t);
            each?.(f);
        }
        return f!;
    };
    const a = st[0];
    const r = room(a.x - a.dx, a.z - a.dz, Math.atan2(a.dx, a.dz));
    let f: PracticeFrame = steer(r, a.dx, a.dz, 0.1);
    let under = 0;
    const check = (frame: PracticeFrame) => {
        const top = domeBoardwalkTop(frame.x, frame.z);
        if (top !== null && frame.y < top - 0.05) under++;
    };
    for (let k = 1; k < st.length; k++) {
        for (let n = 0; n < 40 && Math.hypot(st[k].x - f.x, st[k].z - f.z) > 0.4; n++) {
            const d = Math.hypot(st[k].x - f.x, st[k].z - f.z);
            f = steer(r, (st[k].x - f.x) / d, (st[k].z - f.z) / d, 0.5, check);
        }
    }
    const end = st[st.length - 1];
    assert.ok(Math.hypot(f.x - end.x, f.z - end.z) < 0.6, `reached the far end (${Math.hypot(f.x - end.x, f.z - end.z).toFixed(2)} m off)`);
    assert.equal(under, 0, "never under the deck's top while on it");
    // Up on the flat deck, pushed sideways: still on it.
    const mid = st[Math.floor(st.length / 2)];
    // (Started on the deck: its deck is its ground.)
    const on = room(mid.x, mid.z, 0);
    f = steer(on, -mid.dz, mid.dx, 4);
    assert.ok(domeBoardwalkTop(f.x, f.z) !== null && Math.abs(f.y - mid.top) < 0.05, "held on the deck by the balustrade");
    assert.equal(f.grounded, false, "drawn at the deck's height, not the ground's under it");
    // From the bank 3 m out beside the ramp's top, pushed across it for 20 s: never through, never inside.
    const q = st[3];
    const bank = room(q.x + q.dz * 3, q.z - q.dx * 3, Math.atan2(-q.dz, q.dx));
    let crossed = 0;
    steer(bank, -q.dz, q.dx, 20, (frame) => {
        if ((frame.x - q.x) * q.dz - (frame.z - q.z) * q.dx < -BOARDWALK.width / 2) crossed++;
        check(frame);
    });
    assert.equal(crossed, 0);
    assert.equal(under, 0);
});
