#!/usr/bin/env -S npx tsx
/**
 * RATITE SIT: the posed sit (`locomotion/ratite-sit.ts`) on rigs dumped from the scene (the behaviours harness's
 * `--dump`), drawn side on as the mesh's skinned points (rest grey, sat dark, asleep blue; the ground red), a PNG per rig.
 *
 *   npx tsx scripts/ark-ratite-sit-sheet.mts <out dir> <slug.rig.json ...>
 */
import {execFileSync} from "node:child_process";
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {Matrix4, Vector3} from "three";
import {buildLocoRig, restInverses, type RawSkeleton} from "../src/ark-scene/locomotion/skeleton.ts";
import {RatiteSit} from "../src/ark-scene/locomotion/ratite-sit.ts";

const [out, ...files] = process.argv.slice(2);
for (const file of files) {
    const raw = JSON.parse(readFileSync(file, "utf8")) as RawSkeleton & {slug: string; positions: number[]; joints: number[]; weights: number[]};
    const rig = buildLocoRig(raw);
    const sit = new RatiteSit(rig, raw);
    const inv = restInverses(rig);
    const skin = (world: Matrix4[]) => {
        const m = world.map((w, b) => new Matrix4().multiplyMatrices(w, inv[b]));
        const pts: Vector3[] = [];
        for (let i = 0; i < raw.positions.length / 3; i++) {
            const v = new Vector3();
            for (let k = 0; k < 4; k++) {
                const w = raw.weights[i * 4 + k];
                if (w > 0) v.add(new Vector3(raw.positions[i * 3], raw.positions[i * 3 + 1], raw.positions[i * 3 + 2]).applyMatrix4(m[raw.joints[i * 4 + k]]).multiplyScalar(w));
            }
            pts.push(v);
        }
        return pts;
    };
    const sets: Array<[Vector3[], [number, number, number], number]> = [
        [skin(rig.bones.map((b) => b.restWorld.clone())), [190, 190, 190], 0],
        [skin(sit.pose(1, rig.bones.map(() => new Matrix4()))), [30, 30, 30], 1],
        [skin(sit.pose(1, rig.bones.map(() => new Matrix4()), true)), [40, 80, 200], 2]
    ];
    const W = 1500, H = 520, panel = W / 3;
    const img = Buffer.alloc(W * H * 3, 255);
    const all = sets.flatMap(([p]) => p);
    const minZ = Math.min(...all.map((p) => p.z)), maxZ = Math.max(...all.map((p) => p.z));
    const minY = Math.min(...all.map((p) => p.y)), maxY = Math.max(...all.map((p) => p.y));
    const s = Math.min((panel - 40) / (maxZ - minZ), (H - 40) / (maxY - minY));
    const ground = sit.lowest(rig.bones.map((b) => b.restWorld.clone()), null);
    for (const [pts, c, k] of sets) {
        const put = (x: number, y: number, col: [number, number, number]) => {
            if (x < 0 || y < 0 || x >= W || y >= H) return;
            const o = (y * W + x) * 3;
            img[o] = col[0];
            img[o + 1] = col[1];
            img[o + 2] = col[2];
        };
        for (let x = 0; x < panel; x++) put(Math.round(k * panel + x), Math.round(H - 20 - (ground - minY) * s), [220, 40, 40]);
        for (const p of pts) put(Math.round(k * panel + 20 + (sit.fwd * (p.z - (sit.fwd > 0 ? minZ : maxZ))) * s), Math.round(H - 20 - (p.y - minY) * s), c);
    }
    const ppm = path.join(out, `${raw.slug}.ppm`);
    writeFileSync(ppm, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), img]));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", ppm, path.join(out, `${raw.slug}-sit.png`)]);
    console.log(raw.slug, "tip", sit.tipDeg(), JSON.stringify(sit.check()));
}
