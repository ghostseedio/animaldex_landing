import assert from "node:assert/strict";
import {test} from "node:test";
import {BROOD_NEST_REACH, broodNestSite, type BroodTown} from "@/ark-scene/brood-sites";
import {inKeep, type KeepBox} from "@/ark-scene/collide/resolve";
import {townWorldOrigin} from "@/ark-scene/islands";
import {launchEnclosures, townAreas, zooLayout} from "@/ark-scene/islands/town/areas";
import {eaveNestAt, eaveNestNear, ledgeNestOn} from "@/ark-scene/islands/town/eave-draw";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {EAVE_HOLE, eaveEntrance, eaveNestSize, nestProfile, nestRadius, SOFFIT_GAP} from "@/ark-scene/props/nest-kinds";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {TOWN_HALF, townPlan} from "@/ark-scene/islands/town/plan";
import {maskBox, penKeep} from "@/ark-scene/islands/town/placement";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townZooTrees} from "@/ark-scene/islands/town/trees";
import {WALL_FACE} from "@/ark-scene/wall-climb";
import type {ArkBrood} from "@/lib/ark-broods";

// BROODS (2026-11-30): the first live brood, a Eurasian Collared Dove's two eggs in the town's farm garden, drew nothing:
// its nest was looked for among the wild island's limbs and shrubs, 470 m off across the strait. On the town, a raised
// nest is sited on the town's own scenery, and a kept bird's inside its own enclosure.

const ORIGIN = townWorldOrigin();
const OPEN = launchEnclosures();
const SAMPLER = townWorldSampler(OPEN, ORIGIN);
const town = (keep: KeepBox | null = null): BroodTown => ({
    origin: ORIGIN,
    contains: (x, z) => Math.abs(x - ORIGIN.x) <= TOWN_HALF && Math.abs(z - ORIGIN.z) <= TOWN_HALF,
    heightAt: (x, z) => townHeight(x - ORIGIN.x, z - ORIGIN.z),
    zooOpen: () => OPEN,
    points: (tag, near) => SAMPLER.attachPoints(tag, near),
    keep: () => keep
});
const brood = (slug: string, name: string, zone: string): Pick<ArkBrood, "model_slug" | "name" | "zone" | "kind" | "species_profile_id" | "parents" | "carer"> => ({model_slug: slug, name, zone, kind: `${slug}-kind`, species_profile_id: `${slug}-kind`, parents: ["a", "b"], carer: "a"});
const far = (site: {x: number; z: number}, home: {x: number; z: number}) => Math.hypot(site.x - home.x, site.z - home.z);

test("a town tree-nester's nest is on a town tree's limb within reach, 1.4 to 7 m up (the live collared dove's home)", () => {
    // (The live dove's home slot as the scene placed it: 52.8 m west and 141.1 m south of the town's middle.)
    const home = {x: ORIGIN.x - 52.82, z: ORIGIN.z - 141.07};
    const dove = brood("eurasian-collared-dove", "Eurasian Collared Dove", "farm_garden");
    assert.equal(broodNestSite(dove, home, 0.29, () => null), null, "without the town: nothing (the bug: the wild island's limbs only)");
    const site = broodNestSite(dove, home, 0.29, () => null, town());
    assert.ok(site, "a site on the town");
    assert.ok(far(site, home) <= BROOD_NEST_REACH, `within reach (${far(site, home).toFixed(1)} m)`);
    const up = site.y - townHeight(site.x - ORIGIN.x, site.z - ORIGIN.z);
    assert.ok(up >= 1.3 && up <= 7, `up in a tree (${up.toFixed(2)} m over the ground)`);
    assert.equal(site.hidden, false);
});

test("an eaves nester's nest is under a town house's eave as drawn, against its wall, where its young are drawn", () => {
    const faces = SAMPLER.attachPoints("house_wall").filter((p) => p.id.includes(":eave:") && p.id.endsWith(WALL_FACE));
    assert.ok(faces.length > 0, "the town has eaves");
    const face = faces[Math.floor(faces.length / 2)];
    const home = {x: face.x + 12, z: face.z - 9};
    const sparrow = brood("house-sparrow", "House Sparrow", "urban_wildlife");
    const site = broodNestSite(sparrow, home, 0.16, () => null, town());
    assert.ok(site, "a site on the town");
    assert.ok(far(site, home) <= BROOD_NEST_REACH, `within reach (${far(site, home).toFixed(1)} m)`);
    // (The same place `eaveNestNear` gives for its size; under its building's drawn overhang.)
    const radius = nestRadius(nestProfile({model_slug: "house-sparrow", name: "House Sparrow", zone: "farm_garden"}), 0.16);
    const size = eaveNestSize({form: "ball"}, radius);
    const nest = eaveNestNear(home.x - ORIGIN.x, home.z - ORIGIN.z, BROOD_NEST_REACH, size.depth, size.tall, radius)!;
    assert.ok(Math.hypot(nest.x + ORIGIN.x - site.x, nest.z + ORIGIN.z - site.z) < 1e-6 && Math.abs(nest.y - site.y) < 1e-6, "its young's place");
    const over = surfacesAt(buildingSolid(townPlan().buildings.find((b) => b.id === nest.building)!), nest.x, nest.z).filter((h) => h > nest.y);
    const gap = Math.min(...over) - (nest.y + size.tall);
    assert.ok(gap > 0 && (!nest.under || gap < 0.1), `its top under the soffit (${gap.toFixed(3)} m; under an overhang: ${nest.under})`);
    // (Coordinator 70, 12-05: a sparrow's is inside, a cavity's entrance in the wall's face right under the soffit (a box's
    // hole where no roof overhangs), its eggs inside and its young looking out; a swallow's mud cup is on the wall.)
    const hole = site.cavity!;
    assert.ok(hole, "a sparrow's nest is in a cavity");
    assert.ok(Math.abs(hole.x - (site.x - nest.nx * size.depth)) < 1e-6 && Math.abs(hole.z - (site.z - nest.nz * size.depth)) < 1e-6, "in the wall's face behind the nest");
    assert.ok(Math.abs(hole.y + hole.width * EAVE_HOLE.slot - (nest.y + size.tall + SOFFIT_GAP)) < 1e-6 && !hole.box, "a slot whose top is the soffit");
    assert.equal(broodNestSite(brood("barn-swallow", "Barn Swallow", "farm_garden"), home, 0.17, () => null, town())?.cavity, undefined);
});

test("every town eave: the nest and its young in one place under the drawn overhang, nothing drawn through either; ledge and tower nests on their drawn surfaces", () => {
    // (The owner 2026-12-04, a Eurasian Tree Sparrow's brood on a dark-roofed house: the nest halfway down the wall, the
    // young up on the roof's edge half in the roof. Before, of the town's 334 planned eaves: 154 such splits, 181 nests
    // and 280 young with a drawn surface through them; of its 28 ledge, tower and belfry nest places, 21 off any surface.)
    const profile = nestProfile({model_slug: "eurasian-tree-sparrow", name: "Eurasian Tree Sparrow", zone: "farm_garden"});
    assert.equal(profile.site, "eaves");
    const radius = nestRadius(profile, 0.14);
    const {depth, tall} = eaveNestSize(profile, radius);
    const plan = townPlan();
    const solids = new Map<string, number[]>();
    const solidOf = (id: string) => solids.get(id) ?? solids.set(id, buildingSolid(plan.buildings.find((b) => b.id === id)!)).get(id)!;
    const around = (x: number, z: number, r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => ({x: x + dx, z: z + dz}));
    const through = (solid: number[], x: number, z: number, lo: number, hi: number, r: number) => around(x, z, r).some((p) => surfacesAt(solid, p.x, p.z).some((h) => h > lo && h < hi));
    let eaves = 0;
    let gaps = 0;
    const bad: string[] = [];
    for (const s of townAreas().spots) {
        if (s.where !== "eave") continue;
        eaves++;
        const solid = solidOf(s.place);
        const nest = eaveNestAt(s.x, s.y, s.z, depth, tall, radius);
        if (!nest) {
            bad.push(`${s.place}: no nest`);
            continue;
        }
        if (!nest.under) gaps++;
        // (Its young sit on its floor, `index.ts` youngEaveNest.)
        if (through(solid, nest.x, nest.z, nest.y + 0.005, nest.y + tall - 0.005, radius)) bad.push(`${s.place}: through the nest at ${nest.y.toFixed(2)}`);
        // (A sparrow's cavity's entrance: nothing drawn across it just out from the wall, lip to top; a box's on the wall.)
        const hole = eaveEntrance(nest, depth, tall, radius);
        const top = hole.y + hole.width * (hole.box ? EAVE_HOLE.hole : EAVE_HOLE.slot);
        const across = [-0.45, 0, 0.45].map((k) => ({x: hole.x + hole.nx * 0.01 + hole.nz * k * hole.width, z: hole.z + hole.nz * 0.01 - hole.nx * k * hole.width}));
        if (across.some((p) => surfacesAt(solid, p.x, p.z).some((h) => h > hole.y + 0.003 && h < top - 0.003))) bad.push(`${s.place}: across the entrance`);
    }
    assert.equal(eaves, 334);
    assert.ok(gaps <= 4, `under no overhang: ${gaps}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of ${eaves}`);
    let ledges = 0;
    const off: string[] = [];
    for (const p of [...SAMPLER.attachPoints("cliff_ledge"), ...SAMPLER.attachPoints("tree_hollow")]) {
        const part = /^town:(ledge|tall|belfry):(\d+):/.exec(p.id);
        if (!part) continue;
        const on = ledgeNestOn(Number(part[2]), p.x - ORIGIN.x, p.y, p.z - ORIGIN.z, 0.16, 0.15);
        if (!on) continue;
        ledges++;
        const solid = solidOf(townAreas().spots[Number(part[2])].place);
        if (!surfacesAt(solid, on.x, on.z).some((h) => Math.abs(h - on.y) < 0.01)) off.push(`${p.id}: off its surface`);
        if (through(solid, on.x, on.z, on.y + 0.005, on.y + 0.16, 0.15)) off.push(`${p.id}: a surface through it`);
    }
    assert.ok(ledges >= 24, `ledge nests: ${ledges}`);
    assert.deepEqual(off, []);
});

test("a zoo bird's nest is inside its own aviary, never outside the net", () => {
    const layout = zooLayout(OPEN);
    const trees = townZooTrees(layout);
    // (An open aviary with a tree under its net; its keep box is its enclosure's, as the scene gives a zoo animal.)
    const keepOf = (mask: (typeof layout.enclosures)[number]["mask"]) => penKeep(maskBox(mask), 0.3, ORIGIN.x, ORIGIN.z);
    const aviary = layout.enclosures.find((e) => !e.shared && e.type === "aviaries" && trees.some((t) => !t.low && inKeep(keepOf(e.mask), t.x + ORIGIN.x, t.z + ORIGIN.z)));
    assert.ok(aviary, "an open aviary with a tree");
    const keep = keepOf(aviary.mask);
    const finch = brood("zebra-finch", "Zebra Finch", "zoo");
    // (Its home anywhere in the aviary, on a 1 m grid: its nest is always inside; and from some of them a limb or shrub
    // outside the net is nearer than the aviary's own birch, so the keep box is what holds it in.)
    let homes = 0;
    let nearerOutside = 0;
    for (let u = -0.9; u <= 0.9; u += 1 / keep.hx) {
        for (let v = -0.9; v <= 0.9; v += 1 / keep.hz) {
            const home = {x: keep.x + keep.hx * u * keep.cos - keep.hz * v * keep.sin, z: keep.z + keep.hx * u * keep.sin + keep.hz * v * keep.cos};
            if (!inKeep(keep, home.x, home.z)) continue;
            homes++;
            const kept = broodNestSite(finch, home, 0.1, () => null, town(keep));
            assert.ok(kept, "a site in the aviary");
            assert.ok(inKeep(keep, kept.x, kept.z), `inside its aviary from (${home.x.toFixed(1)}, ${home.z.toFixed(1)}): (${kept.x.toFixed(1)}, ${kept.z.toFixed(1)})`);
            const free = broodNestSite(finch, home, 0.1, () => null, town());
            if (free && !inKeep(keep, free.x, free.z)) nearerOutside++;
        }
    }
    assert.ok(homes > 50, `homes tried: ${homes}`);
    assert.ok(nearerOutside > 0, "from some homes a site outside the net is nearer (else the test proves nothing)");
});

test("a bank nester on the town draws nothing (no earth bank there), and a wild home is as before", () => {
    const home = {x: ORIGIN.x - 52.82, z: ORIGIN.z - 141.07};
    assert.equal(broodNestSite(brood("common-kingfisher", "Common Kingfisher", "farm_garden"), home, 0.16, () => null, town()), null);
    // (The town's scenery is never asked for a home on the wild island.)
    const asked: string[] = [];
    const watching: BroodTown = {...town(), points: (tag, near) => (asked.push(tag), SAMPLER.attachPoints(tag, near))};
    broodNestSite(brood("eurasian-collared-dove", "Eurasian Collared Dove", "farm_garden"), {x: 10, z: 20}, 0.29, () => null, watching);
    assert.deepEqual(asked, []);
});
