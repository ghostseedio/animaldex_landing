#!/usr/bin/env -S npx tsx
/**
 * ROBLOX-SYNC: what the Roblox feed costs (build once, then every animal's pose once a second).
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json scripts/ark-feed-bench.mts <voyage.json> [--world v3] [--seconds 120]
 * The voyage file is `/api/ark/voyage`'s answer (or its snapshot). It holds people's names: read in place, never copied;
 * only counts and timings are printed.
 */
import {readFileSync} from "node:fs";
import {loadFeedPoses} from "../src/ark-feed/poses.ts";

const args = process.argv.slice(2);
const value = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
};
const world = (value("--world") ?? "v3") as "v2" | "v3";
const seconds = Number(value("--seconds") ?? "120");
const t0 = performance.now();
const make = await loadFeedPoses(world);
const tLoad = performance.now() - t0;
const {decodeArkSnapshot} = await import("../src/ark-scene/snapshot.ts");
const {arkIslandSnapshot} = await import("../src/lib/ark-islands.ts");
const raw = JSON.parse(readFileSync(args[0], "utf8"));
const snap = decodeArkSnapshot(raw.snapshot ?? raw);
if (!snap) throw new Error("not a snapshot");
const wild = arkIslandSnapshot(snap, "wild").animals;
const feed = make(wild);
const cpu0 = process.cpuUsage();
const start = Date.now() / 1000;
const times: number[] = [];
let n = 0, moving = 0, asleep = 0;
for (let k = 0; k < seconds; k++) {
    const a = performance.now();
    const poses = feed.poseAll(start + k);
    times.push(performance.now() - a);
    n = poses.length;
    if (k === seconds - 1) for (const p of poses) {
        if (p.moving) moving++;
        if (p.asleep) asleep++;
    }
}
const cpu = process.cpuUsage(cpu0);
times.sort((a, b) => a - b);
const q = (f: number) => times[Math.min(times.length - 1, Math.floor(f * times.length))].toFixed(1);
console.log(JSON.stringify({world, wild: wild.length, posed: n, roster: feed.roster.length, loadMs: Math.round(tLoad), buildMs: feed.buildMs, p50: q(0.5), p95: q(0.95), max: q(1), cpuMsPerSecond: ((cpu.user + cpu.system) / 1000 / seconds).toFixed(1), moving, asleep, rssMB: Math.round(process.memoryUsage().rss / 1e6), heapMB: Math.round(process.memoryUsage().heapUsed / 1e6)}));
