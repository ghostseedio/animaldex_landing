/**
 * PC-FEEL signature movement 10, live (coordinator 70, 2026-12-04: "live wall cling: walls, over the eave onto roofs,
 * and back down; the validator accepts clinger poses on building faces. Watchers see it"). A steered wall gecko on the
 * town's server terrain goes up a house's eaves wall at its climb, over the eave onto the roof, walks the roof, back off
 * the eave head first, down the wall and onto the street, every pose the server's validator accepts; a cat pushed into
 * the same wall stays on the street. The page and a watcher draw it on the face by its label (`onWallClip`).
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {onWallClip, onWallFace, wallFaceNear, wallFrame, wallTop} from "@/ark-control/wall-cling";
import {remoteAt} from "@/ark-scene/control/scene-watch";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townPlan} from "@/ark-scene/islands/town/plan";

let terrain: LazyTerrain;
/** A house's lowest side (its eaves'), the point at its foot and the side's outward normal. */
let wall: {fx: number; fz: number; nx: number; nz: number};

before(async () => {
    const open = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    terrain = new LazyTerrain(source, 1 << 21);
    const b = townPlan().buildings.find((q) => q.kind === "house")!;
    const at = b.at as unknown as {x: number; z: number; w: number; d: number; rot: number};
    const sides = [
        [Math.sin(at.rot), Math.cos(at.rot), at.d / 2],
        [-Math.sin(at.rot), -Math.cos(at.rot), at.d / 2],
        [Math.cos(at.rot), -Math.sin(at.rot), at.w / 2],
        [-Math.cos(at.rot), Math.sin(at.rot), at.w / 2]
    ].map(([nx, nz, h]) => {
        const px = at.x + nx * (h + 0.06);
        const pz = at.z + nz * (h + 0.06);
        const f = wallFaceNear(terrain, px, pz, 4, 0.5);
        return {nx, nz, fx: at.x + nx * h, fz: at.z + nz * h, top: f ? wallTop(terrain, f, px, pz, 0.06) : Infinity};
    });
    wall = sides.sort((p, q) => p.top - q.top)[0];
});

const GECKO = "common-wall-gecko";

/** Steer `slug` from 1 m out from the wall: each leg (seconds, the way it pushes), validating at 10 Hz as the server. */
function drive(slug: string, legs: Array<[number, number, number]>, onFrame?: (s: MoverState, leg: number) => void) {
    const a = abilitiesOf(slug);
    const facts = {id: "a", slug, zone: "farm_garden" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain, sig: null};
    const sx = wall.fx + wall.nx;
    const sz = wall.fz + wall.nz;
    let s = startMover({x: sx, y: terrain.height(sx, sz), z: sz, yaw: Math.atan2(-wall.nx, -wall.nz), mode: "ground"}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let frame = 0;
    legs.forEach(([secs, dx, dz], leg) => {
        for (let i = 0; i < 60 * secs; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: dx || dz ? 1 : 0}, 1 / 60, ctx);
            frame++;
            onFrame?.(s, leg);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`leg ${leg} ${v.reason} at y ${s.y.toFixed(2)}`);
            else if (v.kind === "accept" && Math.abs(v.pose.y - s.y) > 0.01) rejected.push(`leg ${leg} y set to ${v.pose.y.toFixed(2)} from ${s.y.toFixed(2)}`);
        }
    });
    return {s, rejected, a};
}

test("a steered wall gecko goes up a house's wall, over the eave onto its roof, back off it and down, every pose accepted", () => {
    const street = terrain.height(wall.fx + wall.nx, wall.fz + wall.nz);
    let top = -Infinity;
    let onFaceFrames = 0;
    let roofFrames = 0;
    let downFaceFrames = 0;
    const climbs: number[] = [];
    let last: MoverState | null = null;
    const a = abilitiesOf(GECKO);
    const {s, rejected} = drive(
        GECKO,
        // Into the wall (up it and over), then out (back over the eave and head first down), then on out onto the street.
        [
            [80, -wall.nx, -wall.nz],
            [30, wall.nx, wall.nz],
            [90, wall.nx, wall.nz]
        ],
        (st, leg) => {
            top = Math.max(top, st.y);
            const face = onWallFace(terrain, a, st.x, st.z, st.y);
            if (face) {
                assert.ok(onWallClip(a, st.mode, st.clip), `on the face its label is the climb's (${st.clip})`);
                if (leg === 0) onFaceFrames++;
                else downFaceFrames++;
                if (last && last.y < st.y && leg === 0) climbs.push((st.y - last.y) * 60);
            }
            if (standingCell(terrain, st.x, st.z, "ground", st.y).cell?.onRoof) roofFrames++;
            last = st;
        }
    );
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.ok(onFaceFrames > 60 * 30, `held on the face going up (${onFaceFrames} frames)`);
    assert.ok(roofFrames > 60, `on the roof (${roofFrames} frames)`);
    assert.ok(top > street + 5, `up over the eave (${(top - street).toFixed(2)} m over the street)`);
    assert.ok(downFaceFrames > 60 * 30, `held on the face going down (${downFaceFrames} frames)`);
    // (At its own climb: 0.079 m/s for the wall gecko, the stored figure.)
    const mean = climbs.reduce((t, v) => t + v, 0) / climbs.length;
    assert.ok(Math.abs(mean - a.climb) < 0.01, `up the face at its climb (${mean.toFixed(3)} vs ${a.climb})`);
    // (Off the face and on its feet on the town's ground where it ended: down at the street's height, it walks on out
    // across the street and since the kerbs are steps (lane SURFACES 12-05, `rules.ts` kerbStep) up onto the far
    // pavement, 0.16 m over the street.)
    const under = standingCell(terrain, s.x, s.z, "ground", s.y).ground;
    assert.ok(s.mode === "ground" && Math.abs(s.y - under) < 0.02 && s.y < street + 0.25 && !onWallFace(terrain, a, s.x, s.z, s.y), `back down on the town's ground (${s.y.toFixed(2)}, its ground ${under.toFixed(2)}, the street ${street.toFixed(2)})`);
});

test("a cat pushed into the same wall stays on the street (it climbs trees and rocks, never a house's wall)", () => {
    assert.ok(!abilitiesOf("domestic-cat").clings);
    const street = terrain.height(wall.fx + wall.nx, wall.fz + wall.nz);
    let top = -Infinity;
    drive("domestic-cat", [[15, -wall.nx, -wall.nz]], (st) => (top = Math.max(top, st.y)));
    assert.ok(top < street + 0.3, `never up the wall (${(top - street).toFixed(2)} m)`);
});

test("a watcher draws a clinger on the face by its label; a cat's climb label on its feet is no wall", () => {
    const pose = {x: 1, y: 4, z: 2, yaw: 0, mode: "ground" as const, clip: "climb" as const, speed: 0.08, pitch: 0, roll: 0};
    const on = remoteAt(pose as never, {x: 10, z: 20}, true);
    assert.equal(on.wall, true);
    assert.equal(on.base, 4, "at its own height, not the ground's");
    const off = remoteAt(pose as never, {x: 10, z: 20}, false);
    assert.equal(off.wall, undefined);
    assert.equal(off.base, undefined);
    assert.equal(remoteAt({...pose, clip: "walk"} as never, {x: 0, z: 0}, true).wall, undefined);
});

test("its frame on the face: facing the wall up it, away down it, sideways along it; feet on the face", () => {
    // A face out along +x, the gecko 0.06 m out from it.
    const up = wallFrame(5.06, 3, 0, -Math.PI / 2, 1, 0, 0.06);
    assert.deepEqual([up.x, up.ty, up.nx, up.ny].map((v) => +v.toFixed(6)), [5, 1, 1, 0]);
    const down = wallFrame(5.06, 3, 0, Math.PI / 2, 1, 0, 0.06);
    assert.equal(+down.ty.toFixed(6), -1);
    const along = wallFrame(5.06, 3, 0, 0, 1, 0, 0.06);
    assert.deepEqual([along.tx, along.ty, Math.abs(along.tz)].map((v) => +v.toFixed(6)), [0, 0, 1]);
});
