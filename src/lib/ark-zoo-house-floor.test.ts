import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {launchEnclosures, zooLayout} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {zooHouseFrame, ZOO_HOUSE_TYPES} from "@/ark-scene/islands/town/tanks";
import {zooEnclosureFor} from "@/ark-control/zoo-pens";

/**
 * A steered zoo house resident starts and stays on the house's floor as drawn (coordinator 70 for the owner, 2026-12-05:
 * "Some enclosures, like the LIZARD enclosure: when trying to control the lizard it suddenly SINKS into the ground").
 * The houses (reptile, nocturnal, insect, primate, the aquarium hall) stand on a plinth, their floor 0.25 m over the
 * town's ground at their highest corner (`tanks.ts` zooHouseFrame). Before lane SURFACES' town ground (ec5159e1b) the
 * server knew only the town's ground under them: a live start stood the animal there, under the drawn floor, and a
 * lizard a few centimetres tall vanished into it. Measured on the census (every zoo animal the town draws in a house or
 * its own-floored home, started as the server starts it and steered four ways): 199 of 199 started under the drawn
 * floor before, 0 of 199 now (the primate house's 7 that go lower are wading in its pool).
 */

const OPEN = launchEnclosures();
let terrain: LazyTerrain;

before(async () => {
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    terrain = new LazyTerrain(source, 1 << 21);
});

const houses = () => zooLayout(OPEN).enclosures.filter((e) => !e.shared && ZOO_HOUSE_TYPES.has(e.type) && e.type !== "aquarium");

test("each zoo house's floor is the server's ground across its hall", () => {
    const list = houses();
    assert.ok(list.some((e) => e.type === "reptile_house"), "a reptile house is open");
    for (const e of list) {
        const f = zooHouseFrame(e);
        const c = Math.cos(f.inner.rot);
        const s = Math.sin(f.inner.rot);
        let on = 0;
        let all = 0;
        for (let u = -0.4; u <= 0.4001; u += 0.1) {
            for (let v = -0.4; v <= 0.4001; v += 0.1) {
                const lx = u * f.inner.w;
                const lz = v * f.inner.d;
                const x = f.inner.x + lx * c - lz * s;
                const z = f.inner.z + lx * s + lz * c;
                all++;
                // (On the floor, or on its rockwork or a pool's rim set on it: never under it.)
                const h = terrain.height(x, z);
                assert.ok(h >= f.floor - 0.01, `${e.id} at ${x.toFixed(2)},${z.toFixed(2)}: ground ${h.toFixed(3)} under the floor ${f.floor.toFixed(3)}`);
                if (Math.abs(h - f.floor) < 0.01) on++;
            }
        }
        assert.ok(on / all > 0.8, `${e.id}: ${on} of ${all} points on the floor itself`);
    }
});

test("a lizard steered in the reptile house starts on its floor as the server starts it and walks on it, never under", () => {
    const world = ControlWorld.of({town: {terrain: terrain as never}});
    // (Each in the house the town draws its kind in, `zoo-pens.ts`: the lizards live in the reptile house's first.)
    const kinds = [{slug: "leopard-gecko", zone: "desert"}, {slug: "central-bearded-dragon", zone: "desert"}, {slug: "african-pygmy-hedgehog", zone: "grassland"}] as const;
    let houses_ = 0;
    for (const e of houses()) {
        const kind = kinds.find((k) => zooEnclosureFor(terrain, {model_slug: k.slug, enclosure: e.id, area: "zoo"}) === e.id);
        if (!kind) continue;
        houses_++;
        const f = zooHouseFrame(e);
        for (const [dx, dz] of [[0, 1], [-1, 0], [0, -1], [1, 0]]) {
            let clock = 0;
            // (No height asked: the server's own start, the ground's mode at its ground there.)
            const m: ControlMover = new ControlMover(world, {id: "00000000-0000-4000-8000-00000000a11d", slug: kind.slug, zone: kind.zone, area: "zoo", enclosure: e.id}, {x: f.inner.x, z: f.inner.z, yaw: 0}, {selfCheck: true, now: () => clock});
            let pose = m.pose();
            assert.ok(Math.abs(pose.y - f.floor) < 0.01, `${e.id}: starts at ${pose.y.toFixed(3)}, the floor ${f.floor.toFixed(3)}`);
            let low = Infinity;
            for (let i = 0; i < 180; i++) {
                clock += 1000 / 60;
                pose = m.step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1}, 1 / 60);
                low = Math.min(low, pose.y);
            }
            assert.ok(low >= f.floor - 0.01, `${e.id} way ${dx},${dz}: down to ${low.toFixed(3)}, the floor ${f.floor.toFixed(3)}`);
            assert.equal((m as unknown as {corrections: number}).corrections, 0, `${e.id} way ${dx},${dz}: corrected`);
        }
    }
    assert.ok(houses_ >= 2, `houses with a kind drawn in them: ${houses_}`);
});
