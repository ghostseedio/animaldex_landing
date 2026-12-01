/**
 * ZOO-FIX (the owner, 2026-12-01: "this palm cockatoo seems stuck - it was hitting the avirary walls before and not
 * realising it's an obstale and changing direction"): a zoo aviary resident's flights are planned inside its aviary
 * (`behaviour-schedule.ts` FlightRoom, `islands/town/placement.ts` flightRoomOf), so the scene's bound never has to pin
 * it against the mesh. Before: its goals, its rounds and its soars ignored the enclosure; a macaw's flight went 180 m out
 * of the dome and was drawn pressed against the glass, an owl's 200 m out of its aviary.
 *
 * - Each aviary flyer (the dome's and the small aviaries') through two Ark hours, a day one and a night one: every pose
 *   its schedule plans is inside its aviary's walls and under its roof with 10 cm to spare, and the scene's bound
 *   (keepInPen, keepInDome) moves none of them.
 * - Its flight room: the dome's under its shell, an aviary's under its vault; null for an animal outside one.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type {ArkAnimal} from "@/ark-scene/types";
import {flightRoomOf, keepInDome, keepInPen, maskBox, penKeep, placeTownAnimals, domeFloor} from "@/ark-scene/islands/town/placement";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {poseOnTrip, scheduleWorld, tripAt, withLazyRoost, type Trip} from "@/ark-scene/behaviour-schedule";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {modelBase} from "@/ark-scene/grounding/base";
import {arkBody} from "@/ark-scene/stats";
import {islandHours} from "@/lib/ark-clock";
import {DOME, domeShell} from "@/ark-scene/islands/town/dome";
import {aviaryRoof} from "@/ark-scene/islands/town/render/zoo-barriers";
import {inPoly} from "@/ark-scene/islands/town/geom";

/** Today's aviary flyers that flew out (the real voyage, 2026-12-01), each in the aviary its arrival gave it. */
const FLYERS: Array<[string, ArkAnimal["zone"], string, ArkAnimal["activity"]]> = [
    ["palm-cockatoo", "rainforest", "aviaries-1", "diurnal"],
    ["blue-and-yellow-macaw", "rainforest", "aviaries-3", "diurnal"],
    ["scarlet-macaw", "rainforest", "aviaries-3", "diurnal"],
    ["greater-flamingo", "wetland", "aviaries-1", "any"],
    ["brahminy-kite", "seashore", "aviaries-4", "diurnal"],
    ["buffy-fish-owl", "wetland", "aviaries-2", "nocturnal"],
    ["barn-owl", "farm_garden", "aviaries-2", "nocturnal"],
    ["spotted-wood-owl", "rainforest", "aviaries-2", "nocturnal"],
    ["barred-eagle-owl", "woodland", "aviaries-3", "nocturnal"],
    ["lesser-whistling-duck", "wetland", "aviaries-4", "nocturnal"]
];

function edge(poly: Array<{x: number; z: number}>, x: number, z: number): number {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
        best = Math.min(best, Math.hypot(x - a.x - vx * t, z - a.z - vz * t));
    }
    return (inPoly(poly, x, z) ? 1 : -1) * best;
}

test("aviary flyers through a day hour and a night hour: every planned pose inside its aviary with 10 cm to spare, none pinned by the bound", () => {
    const list: ArkAnimal[] = [];
    let i = 0;
    for (const [slug, zone, enclosure, activity] of FLYERS) for (let k = 0; k < 2; k++, i++) list.push({id: `fr-${String(i).padStart(4, "0")}-${slug}`, species_profile_id: `sp-${slug}`, name: slug, scientific_name: null, model_slug: slug, zone, activity, arrived_at: `2026-11-0${1 + (i % 9)}T10:00:00Z`, brought_by: {label: "x", named: false}, mine: false, area: "zoo", island: "town", enclosure} as ArkAnimal);
    const placed = placeTownAnimals(list);
    const set = townColliderSet(placed.open, {x: 0, z: 0});
    const world = scheduleWorld(townWorldSampler(placed.open, {x: 0, z: 0}, set));
    const hoursAt = (epoch: number) => islandHours(epoch * 1000, 0);
    const floor = domeFloor();
    let poses = 0;
    let aloft = 0;
    let rooms = 0;
    const bad: string[] = [];
    for (const a of list) {
        const info = placed.town.get(a.id)!;
        const e = info.enclosure;
        if (!e || e.type !== "aviaries") continue;
        const place = placed.places.get(a.id)!;
        const plan = modelBase(a.model_slug)?.plan ?? null;
        const length = arkBody(a, plan).display;
        const room = flightRoomOf(info, length);
        assert.ok(room, `${a.model_slug} in ${e.id} has a flight room`);
        rooms++;
        const own = withLazyRoost({id: a.id, zone: a.zone, home: {x: place.x, y: place.ground, z: place.z}, length, sea: false, range: info.range, kept: true, keep: penKeep(maskBox(e.mask), info.enclosureMargin!), room}, () => null);
        const profile = behaviourProfile(a.model_slug, plan);
        const half = Math.min(length / 2, 3);
        const tall = length * 0.6;
        for (const start of [Date.UTC(2026, 11, 1, 10) / 1000, Date.UTC(2026, 11, 1, 22) / 1000]) {
            let trip: Trip | null = null;
            for (let t = 0; t < 3600; t += 3) {
                const epoch = start + t;
                if (!trip || epoch < trip.start || epoch >= trip.end) trip = tripAt(world, profile, own, epoch, hoursAt, a.activity ?? null, trip);
                const at = poseOnTrip(world, trip, epoch);
                poses++;
                if (at.aloft) aloft++;
                const dome = e.slot.annex === "dome";
                const rho = Math.hypot(at.x - DOME.x, at.z - DOME.z);
                const side = dome ? DOME.r - rho - half : edge(e.mask, at.x, at.z) - half;
                const roof = (dome ? floor + domeShell(Math.min(rho + half, DOME.r)) : aviaryRoof(e.slot.at, at.x, at.z)) - (at.y + tall);
                if (Math.min(side, roof) < 0.1) bad.push(`${a.model_slug} (${e.id}) at ${t} s: ${side.toFixed(2)} m to its wall, ${roof.toFixed(2)} m to its roof`);
                const pose = {x: at.x, z: at.z, base: at.y};
                keepInPen(maskBox(e.mask), info.enclosureMargin!, pose);
                if (dome) keepInDome(length, pose);
                if (Math.hypot(pose.x - at.x, pose.z - at.z) > 0.05 || Math.abs(pose.base - at.y) > 0.05) bad.push(`${a.model_slug} (${e.id}) at ${t} s pinned by the bound`);
            }
        }
    }
    assert.ok(rooms >= 10, `${rooms} aviary flyers`);
    assert.ok(aloft > 50, `${aloft} poses aloft: they fly`);
    assert.ok(poses > 20000, `${poses} poses`);
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${poses} poses at or through the mesh`);
});

test("a flight room: the dome's under its shell, an aviary's under its vault; none for an animal outside an aviary", () => {
    const list: ArkAnimal[] = FLYERS.slice(0, 2).map(([slug, zone, enclosure], i) => ({id: `fr-room-${i}`, species_profile_id: `sp-${slug}`, name: slug, scientific_name: null, model_slug: slug, zone, arrived_at: "2026-11-01T10:00:00Z", brought_by: {label: "x", named: false}, mine: false, area: "zoo", island: "town", enclosure}) as ArkAnimal);
    list.push({id: "fr-room-meerkat", species_profile_id: "sp-meerkat", name: "meerkat", scientific_name: null, model_slug: "meerkat", zone: "grassland", arrived_at: "2026-11-01T10:00:00Z", brought_by: {label: "x", named: false}, mine: false, area: "zoo", island: "town"} as ArkAnimal);
    const placed = placeTownAnimals(list);
    let seen = 0;
    for (const a of list) {
        const info = placed.town.get(a.id)!;
        const room = flightRoomOf(info, 0.5);
        if (info.enclosure?.type !== "aviaries") {
            assert.equal(room, null, `${a.model_slug}: no flight room outside an aviary`);
            continue;
        }
        seen++;
        assert.ok(room);
        const place = placed.places.get(a.id)!;
        assert.ok(room.inside(place.x, place.z), `${a.model_slug}: its home is in its room`);
        // (Far outside: brought back in, inside.)
        const back = room.into(place.x + 400, place.z + 400);
        assert.ok(room.inside(back.x, back.z), `${a.model_slug}: a goal outside is brought in`);
        assert.ok(room.ceiling(place.x, place.z) > place.ground + 1, `${a.model_slug}: room to fly under its roof`);
    }
    assert.ok(seen >= 1);
});
