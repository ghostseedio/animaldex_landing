/**
 * The zoo's halls stand their residents and a steered visitor on the floor they draw (lane SURFACES, the owner 12-05:
 * "a proboscis monkey sunk into its enclosure's floor, only its head and back showing; a lot of these enclosures have
 * sinking ground"). On world v3 the primate houses kept the raised outdoor pool they had before they were halls
 * (`areas.ts` enclosureOn), built on the page and the server alike at the ground's height under the hall's plinth floor:
 * its bed 0.3 m under that floor and its water 5 cm over it, so a body walked down into it to its back. A hall has no
 * raised pool now.
 *
 * - Every hall (every house type open): the walkers' ground over its inside is its drawn floor or a drawn thing on it
 *   (rockwork, a log: over the floor), never under the floor by more than 3 cm, and no water.
 * - A steered proboscis monkey, iguana and fox, pushed across each hall from a grid of starts, live and in practice:
 *   never more than 3 cm under the floor.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {zooLayout, launchEnclosures} from "@/ark-scene/islands/town/areas";
import {ZOO_TYPES} from "@/ark-scene/islands/town/zoo-types";
import {zooHouseFrame, ZOO_HOUSE_TYPES} from "@/ark-scene/islands/town/tanks";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {local} from "@/ark-scene/islands/town/geom";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";

/** Every house type open: the launch set and a second of each house type. */
const open = Array.from(new Set([...launchEnclosures(), ...Array.from(ZOO_HOUSE_TYPES).flatMap((t) => [`${t}-1`, `${t}-2`])])).sort();
const halls = zooLayout(open).enclosures.filter((e) => !e.shared && ZOO_HOUSE_TYPES.has(e.type));
let live: Terrain;
let practice: Terrain;

before(async () => {
    const sampler = townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0}));
    const source = await islandSource("town", sampler, {open, code: "test"});
    live = new LazyTerrain(source, 1 << 21);
    const centre = {x: 0, z: 0};
    practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, open, centre));
});

test("no hall has a raised pool; the primate houses are halls", () => {
    assert.ok(halls.some((e) => e.type === "primate_house"));
    for (const e of zooLayout(open).enclosures) if (ZOO_TYPES[e.type].form === "house") assert.equal(e.pool, null, `${e.id} has a raised pool`);
});

test("every hall's inside: the walkers' ground is its floor or a drawn thing on it, never under it, and no water", () => {
    for (const e of halls) {
        const f = zooHouseFrame(e);
        for (let u = -0.48; u <= 0.48; u += 0.04) {
            for (let v = -0.48; v <= 0.48; v += 0.04) {
                const p = local(f.inner, u * f.inner.w, v * f.inner.d);
                const st = standingCell(live, p.x, p.z, "ground", 99);
                assert.ok(st.ground > f.floor - 0.03, `${e.id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}: ${st.ground.toFixed(2)} under its floor ${f.floor.toFixed(2)}`);
                assert.equal(st.cell?.depth ?? 0, 0, `${e.id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}: water in the hall`);
            }
        }
    }
});

test("a steered monkey, iguana and fox pushed across every hall, live and in practice: never under its floor", () => {
    for (const e of halls) {
        const f = zooHouseFrame(e);
        for (const [name, terrain] of [["live", live], ["practice", practice]] as const) {
            for (const slug of ["proboscis-monkey", "green-iguana", "red-fox"]) {
                const a = abilitiesOf(slug);
                const facts = {id: "m", slug, zone: "rainforest" as const, area: "zoo" as const, enclosure: e.id, pen: null};
                const ctx = {a, facts, terrain, sig: null};
                for (const [u, v, dx, dz] of [[-0.35, -0.35, 1, 0.6], [0.35, 0.35, -1, -0.6], [0.3, -0.3, -0.5, 1], [-0.3, 0.3, 0.5, -1]]) {
                    const p = local(f.inner, u * f.inner.w, v * f.inner.d);
                    let s = startMover({x: p.x, y: standingCell(terrain, p.x, p.z, "ground", 99).ground, z: p.z, yaw: 0, mode: "ground"}, ctx as never);
                    let low = Infinity;
                    for (let i = 0; i < 60 * 8; i++) {
                        s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1}, 1 / 60, ctx as never);
                        low = Math.min(low, s.y);
                    }
                    assert.ok(low > f.floor - 0.03, `${name} ${slug} in ${e.id}: down to ${low.toFixed(2)}, its floor ${f.floor.toFixed(2)}`);
                }
            }
        }
    }
});

test("every hall's plinth reaches 0.3 m under the lowest ground along its sides: no hall hangs over its slope", async () => {
    const {plinthDepth} = await import("@/ark-scene/islands/town/render/zoo-houses");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    for (const e of halls) {
        const f = zooHouseFrame(e);
        const foot = f.floor - plinthDepth(f);
        for (let k = 0; k <= 40; k++) {
            const t = k / 40 - 0.5;
            for (const [u, v] of [[t * f.box.w, -f.box.d / 2], [t * f.box.w, f.box.d / 2], [-f.box.w / 2, t * f.box.d], [f.box.w / 2, t * f.box.d]]) {
                const p = local(f.box, u, v);
                assert.ok(foot < townHeight(p.x, p.z) - 0.25, `${e.id}: its plinth's foot ${foot.toFixed(2)} over the ground ${townHeight(p.x, p.z).toFixed(2)} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
            }
        }
    }
});
