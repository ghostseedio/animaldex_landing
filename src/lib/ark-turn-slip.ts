/**
 * Turning on the spot, measured from what is drawn (the owner, 2026-12-23: "rotate on the spot and use their legs, not
 * glide-turn"): an animal ordered to spin, through the real locomotion layer (`LocoLayer.pose`), each foot's sole read back
 * from the row the renderers draw. A foot is down when it is on the ground by its height, never because the driver says so.
 */

import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import {Matrix4, Quaternion, Vector3} from "three";
import {abilitiesOf} from "@/ark-control/species";
import * as layer from "@/ark-scene/locomotion/layer";
import {buildLocoRig, restInverses, rowToWorld, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import type {LocoInput, LocoRig} from "@/ark-scene/locomotion/types";

const ROOT = path.resolve(process.cwd(), "src/ark-scene/locomotion");
const DIRS = ["fixtures-turn", "fixtures", "fixtures-waders"];

type Fixture = RawSkeleton & {/** The baked idle's first frame (half floats), for a rig its clips pose. */ idle?: number[]};
/** The rigs that bake their own gaits among the fixtures (`rig-clips.ts` bakedGaitRig: their files' code). */
const BAKED = new Set(["domestic-cat", "domestic-dog", "domestic-horse", "domestic-rabbit"]);

export function turnFixture(slug: string): {rig: LocoRig; idle: Uint16Array | null; baked: boolean} {
    const dir = DIRS.find((d) => readdirSync(path.join(ROOT, d)).includes(`${slug}.json`));
    if (!dir) throw new Error(`no fixture for ${slug}`);
    const raw = JSON.parse(readFileSync(path.join(ROOT, dir, `${slug}.json`), "utf8")) as Fixture;
    return {rig: buildLocoRig(raw), idle: raw.idle ? Uint16Array.from(raw.idle) : null, baked: dir === "fixtures-turn" && BAKED.has(slug)};
}

export type TurnSlip = {
    /** How far a foot drifts along the ground while it is down, step by step: the middle one, the 95th of a hundred, the worst (leg lengths). */
    slip: number;
    slip95: number;
    slipMost: number;
    /** Of all the way its feet went, the share made on the ground (1: a turntable; 0: all of it stepped). */
    glide: number;
    /** How far the middle of its body wandered (body lengths), and how far it sank (leg lengths). */
    drift: number;
    sink: number;
    /** Steps each foot took a turn (the fewest), and how fast they came (a second). */
    steps: number;
    cadence: number;
};

/** `turns` whole turns at `rate` (rad/s), begun as the mover begins one, then two seconds' standing. */
export function spinSlip(slug: string, rate: number, turns = 2): TurnSlip {
    const {rig, idle, baked} = turnFixture(slug);
    const length = Math.max(abilitiesOf(slug).D, 0.005);
    const scale = length / rig.length;
    const live = new layer.LocoLayer(rig, idle ?? new Uint16Array(rig.bones.length * 12));
    const animal = layer.newLocoAnimal();
    const turningOnClip = (layer as {turningOnClip?: (a: unknown, r: LocoRig, i: LocoInput) => boolean}).turningOnClip;
    const inv = restInverses(rig);
    const world = rig.bones.map((b) => b.restWorld.clone());
    const instance = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const dt = 1 / 60;
    const legH = rig.legHeight * scale;
    const size = new Vector3(scale, scale, scale);
    const floor = rig.minY;
    const before = 1;
    const spin = (2 * Math.PI * turns) / rate;
    // (An upright rig's leg bones are not its legs: its two feet as its mesh stands, carried by the bone nearest under them.)
    const treads = (rig as {tread?: {left: [number, number, number]; right: [number, number, number]} | null}).tread;
    const feet = rig.sitting && treads ? [treads.left, treads.right].map((contact) => ({contact, foot: Math.max(rig.hips, 0), upper: Math.max(rig.hips, 0)})) : rig.legs;
    const legs = feet.map(() => ({rest: 0, x: 0, z: 0, down: false, sx: 0, sz: 0, far: 0, on: 0, all: 0, steps: 0}));
    const slips: number[] = [];
    let stands: boolean[] = [];
    const mid = {x: 0, y: 0, z: 0};
    let drift = 0, sink = 0;
    const frames = Math.round((before + spin + 2) / dt);
    for (let f = 0; f <= frames; f++) {
        const t = f * dt - before;
        const yaw = 0.3 + rate * Math.min(Math.max(t, 0), spin);
        q.setFromAxisAngle(up, yaw);
        instance.compose(at.set(3, -floor * scale, 5), q, size);
        const input = {instance, scale, yaw, dt, clock: 1000 + t, seed: 0.37, ground: () => ({height: 0, nx: 0, ny: 1, nz: 0}), grounded: true, clipNow: !idle && t > 0 && t < spin ? "walk" : "idle", clipFrom: null, clipPhase: 0, bakedGaits: baked} as LocoInput;
        if (turningOnClip && (baked || rig.sitting)) (input as {turning?: boolean}).turning = turningOnClip(animal, rig, input);
        live.pose(animal, input, idle ? [0, 0, 0] : null, null, 0, 0);
        rowToWorld(rig, live.live.data, 0, world);
        let mx = 0, my = 0, mz = 0;
        feet.forEach((leg, i) => {
            const l = legs[i];
            // (An upright rig's hip bone sits at its tail: its body is over its feet.)
            const hip = "end" in leg ? at.setFromMatrixPosition(world[leg.upper]).applyMatrix4(instance) : at.set(...leg.contact).applyMatrix4(inv[leg.foot]).applyMatrix4(world[leg.foot]).applyMatrix4(instance);
            mx += hip.x / legs.length;
            my += hip.y / legs.length;
            mz += hip.z / legs.length;
            const sole = at.set(...leg.contact).applyMatrix4(inv[leg.foot]).applyMatrix4(world[leg.foot]).applyMatrix4(instance);
            if (f === 0) Object.assign(l, {rest: sole.y, x: sole.x, z: sole.z});
            // (A second to settle on its feet first.)
            if (t < 0) l.rest = sole.y;
            const down = sole.y - l.rest < Math.max(0.015 * legH, 1e-5);
            if (t >= 0) {
                const went = Math.hypot(sole.x - l.x, sole.z - l.z);
                l.all += went;
                if (down) l.on += went;
                if (down && !l.down) Object.assign(l, {sx: sole.x, sz: sole.z, far: 0});
                if (down) l.far = Math.max(l.far, Math.hypot(sole.x - l.sx, sole.z - l.sz));
                if (!down && l.down) {
                    if (stands[i]) slips.push(l.far / legH);
                    l.steps++;
                }
            } else Object.assign(l, {sx: sole.x, sz: sole.z, far: 0});
            Object.assign(l, {x: sole.x, z: sole.z, down});
        });
        if (t < 0) {
            const low = Math.min(...legs.map((l) => l.rest));
            stands = legs.map((l) => l.rest - low < 0.12 * legH);
            Object.assign(mid, {x: mx, y: my, z: mz});
        } else {
            drift = Math.max(drift, Math.hypot(mx - mid.x, mz - mid.z) / length);
            sink = Math.max(sink, (mid.y - my) / legH);
        }
    }
    legs.forEach((l, i) => l.down && stands[i] && slips.push(l.far / legH));
    slips.sort((a, b) => a - b);
    const on = legs.filter((_, i) => stands[i]);
    const steps = Math.min(...on.map((l) => l.steps));
    return {
        slip: slips[Math.floor(slips.length / 2)] ?? 0,
        slip95: slips[Math.min(slips.length - 1, Math.floor(slips.length * 0.95))] ?? 0,
        slipMost: slips[slips.length - 1] ?? 0,
        glide: on.reduce((s, l) => s + l.on, 0) / Math.max(on.reduce((s, l) => s + l.all, 0), 1e-9),
        drift,
        sink,
        steps: steps / turns,
        cadence: steps / spin
    };
}
