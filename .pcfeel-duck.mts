import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
import {abilitiesOf} from "@/ark-control/species";
import {restingY, surfaceY} from "@/ark-control/rules";
const island = await openIsland("wild", {code: "test"});
const server = new LazyTerrain(island, 1 << 21);
const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
const {waterSurfaceAt} = await import("@/ark-scene/water-level").catch(() => ({} as any));
console.log("half", island.half, "waterSurfaceAt", typeof waterSurfaceAt);
const pts: [number, number][] = [];
for (const r of [0.6, 0.8, 0.9, 0.95, 1.0, 1.1]) for (const a of [0, 1.5, 3, 4.5]) pts.push([Math.cos(a) * r * island.half, Math.sin(a) * r * island.half]);
for (const [x, z] of pts) {
  for (const [name, t] of [["srv", server], ["prc", practice]] as const) {
    const c = t.cell(x, z);
    const out: string[] = [];
    for (const s of ["wandering-whistling-duck", "mallard"]) {
      const a = abilitiesOf(s);
      out.push(`${s.slice(0, 5)} sink ${a.floatSink.toFixed(2)} y ${restingY(a, "paddle", c, c.height, 0).toFixed(2)}`);
    }
    console.log(name, x.toFixed(0), z.toFixed(0), `h ${c.height.toFixed(2)} d ${c.depth.toFixed(2)} surf ${c.surface?.toFixed?.(2)} water ${c.water} sY ${surfaceY(c).toFixed(2)}`, out.join(" | "));
  }
}
