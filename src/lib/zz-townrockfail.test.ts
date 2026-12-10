import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
test("p", async () => {
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const s = new LazyTerrain(source, 1 << 20);
    const r = source.rocks!;
    for (const [x, z] of [[-103.09, -175.66], [-103.09, -175.5], [-103.09, -175.9], [-103.3, -175.66], [-102.9, -175.66]]) {
        const sp: string[] = [];
        r.spans(x, z, (id, lo, hi) => sp.push(`${id} ${lo.toFixed(3)}..${hi.toFixed(3)}`), s.height(x, z));
        const c = s.cell(x, z);
        console.log(x, z, "h", s.height(x, z).toFixed(3), "tile", townTileHeight(x, z).toFixed(3), "top", r.top(x, z)?.y.toFixed(3), "stand", standingCell(s, x, z, "ground", s.height(x, z)).ground.toFixed(3), "flags", c?.flags, sp.join(" | "));
    }
    for (const p of r.places.filter((p) => ["zoo-rock:708", "zoo-rock:709", "zoo-rock:711"].includes(p.id))) console.log(p.id, p.m.map((v) => v.toFixed(2)).join(","));
});
