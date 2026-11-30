import assert from "node:assert/strict";
import {test} from "node:test";
import {BROOD_NEST_REACH, broodNestSite, type BroodTown} from "@/ark-scene/brood-sites";
import {inKeep, type KeepBox} from "@/ark-scene/collide/resolve";
import {townWorldOrigin} from "@/ark-scene/islands";
import {EAVE_BELOW, launchEnclosures, zooLayout} from "@/ark-scene/islands/town/areas";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {TOWN_HALF} from "@/ark-scene/islands/town/plan";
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

test("an eaves nester's nest is under a town house's eave, against its wall", () => {
    const faces = SAMPLER.attachPoints("house_wall").filter((p) => p.id.includes(":eave:") && p.id.endsWith(WALL_FACE));
    assert.ok(faces.length > 0, "the town has eaves");
    const face = faces[Math.floor(faces.length / 2)];
    const home = {x: face.x + 12, z: face.z - 9};
    const sparrow = brood("house-sparrow", "House Sparrow", "urban_wildlife");
    const site = broodNestSite(sparrow, home, 0.16, () => null, town());
    assert.ok(site, "a site on the town");
    assert.ok(far(site, home) <= BROOD_NEST_REACH, `within reach (${far(site, home).toFixed(1)} m)`);
    // (Its back to a wall's face, out from it by the nest's depth; its top under that eave's line.)
    const wall = faces.reduce((best, p) => (Math.hypot(p.x - site.x, p.z - site.z) < Math.hypot(best.x - site.x, best.z - site.z) ? p : best));
    assert.ok(Math.hypot(wall.x - site.x, wall.z - site.z) < 0.4, `against the wall (${Math.hypot(wall.x - site.x, wall.z - site.z).toFixed(2)} m out)`);
    assert.ok(site.y < wall.y + EAVE_BELOW && site.y > wall.y - 0.6, `under the eave (${(wall.y + EAVE_BELOW - site.y).toFixed(2)} m under its line)`);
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
