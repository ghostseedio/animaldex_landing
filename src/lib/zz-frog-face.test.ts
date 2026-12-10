import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
test("frog face", async () => {
  const island = await openIsland("wild", {code: "test"});
  const {PracticeRoom} = await import("@/ark-practice/room");
  const terrain = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
  for (const yaw of [3.6, 4.4]) for (const run of [false, true]) { const log: string[] = [];
    const room = new PracticeRoom({animal: {id: "f", slug: "common-frog", zone: "wetland", area: null}, start: {x: -102.07, z: -33.37, yaw}, terrain, now: 0, log: (l: string) => log.push(l)} as never);
    let now = 0; let f: any; let last = 0; const trace: string[] = [];
    for (let i = 0; i < 600; i++) {
      now += 1000 / 60;
      f = room.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1, run}, 1 / 60, now);
      if (i % 20 === 0 || (i > 300 && i < 330)) trace.push(`${i}:${f.x.toFixed(2)},${f.y.toFixed(2)},${f.z.toFixed(2)} ${f.clip} ${f.speed?.toFixed(2)}`);
      if (f.corrections !== last) { log.push(`#${i} corr ${f.corrections} at ${f.x.toFixed(2)},${f.y.toFixed(2)},${f.z.toFixed(2)} ${f.mode}/${f.clip} ${f.lastReason ?? f.reason ?? ""}`); last = f.corrections; }
    }
    console.log("yaw", yaw, "run", run, "end", f.x.toFixed(2), f.y.toFixed(2), f.z.toFixed(2), f.mode, "corrections", f.corrections, log.slice(0, 8).join(" | ")); if (yaw === 3.6 && !run) console.log(trace.join("\n"));
  }
});
