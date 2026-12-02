/**
 * PRACTICE-PEN round 2 (the owner's sweep, 2026-12-01: 121 of 462 town animals could not be steered once "another pen"
 * was fixed). One test per class, on the real town with the zoo open as the owner's read had it:
 *
 * - tank water: an aquarium hall tank's fish, a turtle, a sea star on its bed, a koi in a garden pond: in the water as
 *   drawn, held in by the glass ("a fish out of the water" before);
 * - terrain pins: an owl in a small aviary, a penguin by its fence, a serval in the small cats' plot, drawn where the
 *   walk raster's 2.5 m fences cover the ground: they walk, and never through a fence or out of their pen;
 * - indoors: a gecko on a zoo house's floor (it started "perched" 0.25 m over the ground and could not move), a white-eye
 *   in its cage at home;
 * - the dome: a pond heron flying at the dome's edge stays in it;
 * - and the scene's own placement: a koi stored at a terrace home (no pond, its tank too small) is drawn in water.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {PracticeRoom, type PracticeFrame, type PracticeOptions} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {CELL} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {colliderDistance, type ColliderSet} from "@/ark-scene/collide/colliders";
import {keptInside, keptPlaceOf, type KeptPlace} from "@/ark-scene/islands/town/kept-place";
import type {TownPlace} from "@/ark-scene/islands/town/placement";
import type {ArkAnimal} from "@/ark-scene/types";

/** The zoo's open set and the town's centre as the owner's page had them (2026-12-01). */
const OPEN = ["aquarium-1", "aquarium-2", "aviaries-1", "aviaries-2", "aviaries-3", "aviaries-4", "aviaries-5", "bears_wolves-1", "bears_wolves-3", "bears_wolves-4", "big_cats-3", "childrens_farm-1", "childrens_farm-2", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "insect_house-1", "nocturnal_house-1", "nocturnal_house-2", "penguin_seal_pools-1", "primate_house-1", "primate_house-2", "reptile_house-1", "reptile_house-2", "reptile_house-3", "safari_desert-1", "safari_forest-1", "safari_plains-1", "safari_river-1", "safari_tigers-1", "small_mammals-1", "small_mammals-2", "small_mammals-3", "small_mammals-4", "zoo_carnivores-3", "zoo_dome-1", "zoo_owls-1", "zoo_owls-2", "zoo_owls-3", "zoo_raptors-2", "zoo_raptors-3", "zoo_river-1", "zoo_snakes-1", "zoo_tortoises-1", "zoo_waders-1", "zoo_walkabout-1", "zoo_wetland-1"];
const CENTRE = {x: 601.2, z: -249};

type Town = {terrain: CentredTerrain; colliders: ColliderSet};
let town: Promise<Town> | null = null;
function theTown(): Promise<Town> {
    town ??= (async () => {
        const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
        const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
        const {islandSource} = await import("@/ark-control/islands");
        const colliders = townColliderSet(OPEN, CENTRE);
        const sampler = townWorldSampler(OPEN, CENTRE, colliders);
        const source = await islandSource("town", sampler, {open: OPEN});
        return {terrain: new CentredTerrain("town", sampler.half ?? 300, sampler, CENTRE, {penAt: source.penAt, pens: source.pens}), colliders};
    })();
    return town;
}

const WAYS = [[0, 1], [-1, 0], [0, -1], [1, 0]] as const;

/** Steered one way for `seconds` at 60 fps: every frame, and the last. */
function steer(r: PracticeRoom, dirX: number, dirZ: number, seconds: number): {frames: PracticeFrame[]; last: PracticeFrame} {
    const input: ControlInput = {...NO_INPUT, dirX, dirZ, amount: 1};
    const frames: PracticeFrame[] = [];
    let t = 0;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        t += 1000 / 60;
        frames.push(r.step(input, 1 / 60, t));
    }
    return {frames, last: frames[frames.length - 1]};
}

type Animal = PracticeOptions["animal"];
const animal = (slug: string, zone: Animal["zone"], area: Animal["area"], enclosure: string | null = null): Animal => ({id: `t-${slug}`, slug, zone, area, enclosure});

function room(t: Town, a: Animal, start: PracticeOptions["start"], kept: KeptPlace | null, log?: (l: string) => void): PracticeRoom {
    return new PracticeRoom({animal: a, start, terrain: t.terrain, now: 0, colliders: t.colliders, kept, log});
}

test("practice, tank water: a hall tank's fish swims in its water and the glass holds it; a turtle swims, a sea star walks the bed, a koi swims its pond", async () => {
    const t = await theTown();
    const {aquariumHall} = await import("@/ark-scene/islands/town/aquarium-hall");
    const hall = aquariumHall()!;
    const ocean = hall.tanks.find((h) => h.tank.form === "ocean")!.tank;
    const kept = keptPlaceOf({tank: ocean} as unknown as TownPlace, CENTRE)!;
    assert.equal(kept.water, "salt");
    const start = {x: kept.box.x, z: kept.box.z, yaw: 0, y: (kept.floor + kept.top) / 2};
    const shark = animal("blacktip-reef-shark", "coral_reef", "zoo", "aquarium-1");
    // Before: no tank in practice's terrain, the hall's dry floor.
    assert.throws(() => room(t, shark, start, null), /fish out of the water/);
    for (const a of [shark, animal("green-sea-turtle", "coral_reef", "zoo", "aquarium-1")]) {
        let best = 0;
        for (const [dx, dz] of WAYS) {
            const lines: string[] = [];
            const r = room(t, a, start, kept, (l) => lines.push(l));
            // (Long enough to meet the glass every way.)
            const {frames, last} = steer(r, dx, dz, 8);
            best = Math.max(best, Math.hypot(last.x - start.x, last.z - start.z));
            assert.ok(frames.every((f) => f.mode === "swim"), `${a.slug} swims (${Array.from(new Set(frames.map((f) => f.mode))).join(",")})`);
            assert.ok(frames.every((f) => keptInside(kept, f.x, f.z) >= 0), `${a.slug} never through the glass`);
            assert.ok(frames.every((f) => f.y >= kept.floor - 0.2 && f.y <= kept.top + 0.25), `${a.slug} in the water`);
            assert.equal(lines.filter((l) => l.includes("refused (enclosure)")).length, 0, "its tank is its own pen");
        }
        assert.ok(best > 2, `${a.slug} swims about its tank (${best.toFixed(2)} m)`);
    }
    // A sea star on the tank's bed: the bed is its floor (it walks, at its own slow pace).
    const star = room(t, animal("chocolate-chip-sea-star", "coral_reef", "zoo", "aquarium-1"), {...start, y: kept.floor}, kept);
    const crawl = steer(star, 0, 1, 4).last;
    assert.equal(crawl.mode, "ground");
    assert.ok(Math.abs(crawl.y - kept.floor) < 0.05 && crawl.z - start.z > abilitiesOf("chocolate-chip-sea-star").walk, `on the bed, crawling (${crawl.z - start.z})`);
    // A koi in a house's garden pond.
    const {homeSites, displayTank} = await import("@/ark-scene/islands/town/tanks");
    const {townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const pond = Array.from(homeSites(townHouseholds()).values()).find((s) => s?.displays.pond)!.displays.pond!;
    const pondKept = keptPlaceOf({display: pond, tank: displayTank(pond)} as unknown as TownPlace, CENTRE)!;
    assert.equal(pondKept.form, "pond");
    // (Drawn 4 cm over the bed, as the town draws its pond fish: the mover swims 0.1 m over it.)
    const koiStart = {x: pondKept.box.x, z: pondKept.box.z, yaw: 0, y: pondKept.floor + 0.04};
    const koi = animal("koi", "farm_garden", "house");
    assert.throws(() => room(t, koi, koiStart, null), /fish out of the water/, "(before: on the pond's dry ground)");
    let moved = 0;
    for (const [dx, dz] of WAYS) {
        const {frames, last} = steer(room(t, koi, koiStart, pondKept), dx, dz, 3);
        moved = Math.max(moved, Math.hypot(last.x - koiStart.x, last.z - koiStart.z));
        assert.ok(frames.every((f) => f.mode === "swim" && keptInside(pondKept, f.x, f.z) >= 0), "swims, in its pond");
    }
    assert.ok(moved > 0.3, `the koi swims its pond (${moved.toFixed(2)} m)`);
});

test("practice, terrain pins: drawn where the walk raster's 2.5 m fences cover the ground, an owl, a penguin and a serval walk; never through a fence or out of their pen", async () => {
    const t = await theTown();
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {inPoly} = await import("@/ark-scene/islands/town/geom");
    const layout = zooLayout(OPEN).enclosures;
    const clear = (x: number, z: number) => t.colliders.near(x, z, 0.01).every((c) => c.soft || colliderDistance(c, x, z) >= 0.3);
    for (const [where, slug, zone] of [["zoo_owls-3", "barn-owl", "woodland"], ["penguin_seal_pools-1", "humboldt-penguin", "seashore"], ["zoo_carnivores-3", "serval", "grassland"]] as const) {
        const e = layout.find((x) => x.id === where)!;
        const pen = t.terrain.penOf(e.id)!;
        // A point in its pen the raster blocks but no drawn thing stands on (where the town draws such an animal).
        let at: {x: number; z: number} | null = null;
        const xs = e.mask.map((p) => p.x);
        const zs = e.mask.map((p) => p.z);
        for (let x = Math.min(...xs); x <= Math.max(...xs) && !at; x += 0.25) {
            for (let z = Math.min(...zs); z <= Math.max(...zs) && !at; z += 0.25) {
                const wx = x + CENTRE.x;
                const wz = z + CENTRE.z;
                if (!inPoly(e.mask, x, z) || t.terrain.penAt(wx, wz) !== pen || !clear(wx, wz)) continue;
                if (t.terrain.cell(wx, wz)!.flags & CELL.BLOCKED) at = {x: wx, z: wz};
            }
        }
        assert.ok(at, `${where}: the raster blocks open ground in its pen`);
        const start = {...at!, yaw: 0, y: t.terrain.height(at!.x, at!.z)};
        let best = 0;
        for (const [dx, dz] of WAYS) {
            const {frames, last} = steer(room(t, animal(slug, zone, "zoo", where), start, null), dx, dz, 3);
            best = Math.max(best, Math.hypot(last.x - start.x, last.z - start.z));
            assert.ok(frames.every((f) => t.terrain.penAt(f.x, f.z) === pen), `${slug}: never out of its pen`);
            assert.ok(frames.every((f) => t.colliders.near(f.x, f.z, 0.01).every((c) => c.soft || c.kind !== "fence" || colliderDistance(c, f.x, f.z) >= 0)), `${slug}: never in a fence`);
        }
        assert.ok(best > 0.3, `${slug} walks (${best.toFixed(2)} m)`);
    }
});

test("practice, indoors: a gecko on a zoo house's floor walks it within the walls; a white-eye walks its cage at home, under its lid", async () => {
    const t = await theTown();
    const {zooLayout, townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const {homeSites, zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const e = zooLayout(OPEN).enclosures.find((x) => x.id === "reptile_house-1")!;
    const kept = keptPlaceOf({where: "indoor", enclosure: e} as unknown as TownPlace, CENTRE)!;
    assert.equal(kept.form, "house");
    assert.equal(kept.floor, zooHouseFrame(e).floor);
    const start = {x: kept.box.x, z: kept.box.z, yaw: 0, y: kept.floor};
    const gecko = animal("leopard-gecko", "desert", "zoo", "reptile_house-1");
    const reach = (k: KeptPlace | null, seconds: number) => {
        let best = 0;
        for (const [dx, dz] of WAYS) {
            const {frames, last} = steer(room(t, gecko, start, k), dx, dz, seconds);
            best = Math.max(best, Math.hypot(last.x - start.x, last.z - start.z));
            if (k) assert.ok(frames.every((f) => keptInside(k, f.x, f.z) >= 0 && Math.abs(f.y - k.floor) < 0.05), "on its floor, within the walls");
        }
        return best;
    };
    // Before: drawn on the floor 0.25 m over the ground, it was "perched" there and went nowhere.
    const pace = abilitiesOf("leopard-gecko").walk;
    assert.ok(reach(null, 2) < pace * 0.2, "(before: held where it was drawn)");
    assert.ok(reach(kept, 2) > pace * 1.5, "it walks its house's floor at its pace");
    assert.ok(reach(kept, 30) < Math.hypot(kept.box.w, kept.box.d) / 2, "and its walls hold it");
    // A cage bird at home: it walks its cage's tray at its own pace, never out through the bars, never up through the lid.
    const site = Array.from(homeSites(townHouseholds()).values()).find((s) => s && s.displays.cage)!;
    const cage = keptPlaceOf({display: site.displays.cage} as unknown as TownPlace, CENTRE)!;
    const bird = animal("oriental-white-eye", "woodland", "house");
    const bStart = {x: cage.box.x, z: cage.box.z, yaw: 0, y: cage.floor + 0.2};
    let best = 0;
    for (const [dx, dz] of WAYS) {
        const {frames, last} = steer(room(t, bird, bStart, cage), dx, dz, 6);
        best = Math.max(best, Math.hypot(last.x - bStart.x, last.z - bStart.z));
        assert.ok(frames.every((f) => keptInside(cage, f.x, f.z) >= 0 && f.y <= cage.top), "in its cage");
    }
    assert.ok(best > abilitiesOf("oriental-white-eye").walk, `it walks its cage (${best.toFixed(2)} m)`);
});

test("practice, the dome: a pond heron flying at the dome's edge never leaves it (its pen read at the point, not the cell's middle)", async () => {
    const t = await theTown();
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const e = zooLayout(OPEN).enclosures.find((x) => x.id === "zoo_dome-1")!;
    const pen = t.terrain.penOf(e.id)!;
    const cx = e.mask.reduce((s, p) => s + p.x, 0) / e.mask.length + CENTRE.x;
    const cz = e.mask.reduce((s, p) => s + p.z, 0) / e.mask.length + CENTRE.z;
    const heron = animal("chinese-pond-heron", "wetland", "zoo", "zoo_dome-1");
    let flew = 0;
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const start = {x: cx, z: cz, yaw: a, y: t.terrain.height(cx, cz) + 6};
        const {frames, last} = steer(room(t, heron, start, null), Math.sin(a), Math.cos(a), 10);
        flew = Math.max(flew, Math.hypot(last.x - cx, last.z - cz));
        const out = frames.find((f) => t.terrain.penAt(f.x, f.z) !== pen);
        assert.equal(out, undefined, `heading ${k}: out of the dome at ${out ? `${out.x.toFixed(1)}, ${out.z.toFixed(1)} y ${out.y.toFixed(1)}` : ""}`);
    }
    assert.ok(flew > 5, `it flies about the dome (${flew.toFixed(1)} m)`);
});

test("the town draws a koi stored at a terrace home (no pond, its tank too small) in water, never on the lawn", async () => {
    const {forgetTownPlacements, placeTownAnimals} = await import("@/ark-scene/islands/town/placement");
    const {townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const terrace = townHouseholds().filter((h) => h.kind === "terrace_home");
    let checked = 0;
    for (const home of terrace.slice(0, 5)) {
        const koi = {id: `00000000-0000-4000-8000-00000000k0${checked}`, species_profile_id: "t-koi", kind_species_profile_id: null, name: "Koi", scientific_name: "Cyprinus rubrofuscus", model_slug: "koi", placeholder: false, zone: "farm_garden", area: "house", island: "town", enclosure: null, container: home.id, slot: null, slot_rank: null, arrived_at: "2026-11-28T08:34:09Z", origin: "arrived", brought_by: {label: "", named: false}, mine: false} as unknown as ArkAnimal;
        forgetTownPlacements();
        const info = placeTownAnimals([koi]).town.get(koi.id);
        assert.ok(info, "placed");
        const kept = keptPlaceOf(info, {x: 0, z: 0});
        assert.ok(kept && kept.water, `${home.id}: in a tank or a pond (${info!.where} at ${info!.place})`);
        checked++;
    }
    assert.equal(checked, 5);
});
