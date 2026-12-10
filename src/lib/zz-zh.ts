import "@/lib/ark-world-v3-first";
import {readFileSync} from "node:fs";
import {zooLayout, launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {inBox} from "@/ark-scene/islands/town/geom";
const d = JSON.parse(readFileSync("/Users/lennybeadle/AnimalDex-work/surfaces/probe/sweep/town-dec4-sweep.json", "utf8"));
const enc = zooLayout(launchEnclosures(), townPlan()).enclosures;
const by: Record<string, {n: number; m2: number; h: number[]}> = {};
for (const c of d.cases.filter((c: any) => c.label.includes("zoo-houses"))) {
    const x = c.x - 898, z = c.z + 372;
    const e = enc.find((q) => inBox(q.slot.at, x, z, 1));
    const k = `${c.what} ${c.label.split("|")[2] ?? c.label} in ${e ? e.type : "?"}`;
    const o = (by[k] ??= {n: 0, m2: 0, h: []}); o.n++; o.m2 += c.area; o.h.push(c.height);
}
for (const [k, o] of Object.entries(by).sort((a, b) => b[1].m2 - a[1].m2)) console.log(k, o.n, o.m2.toFixed(1), "heights", o.h.slice(0, 6).join(","));
