import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {drawnTrunks} from "@/ark-scene/collide/colliders";
import {inTrunkWood} from "@/ark-control/trees";
test("after", async () => {
    const source = await openIsland("wild", {code: "probe2"});
    const t = new LazyTerrain(source, 1 << 21);
    const trees = (t as any).trees; const trunks = drawnTrunks();
    let inside = 0, n = 0;
    for (const p of trees.list) { if (p.tag === "bark") continue; n++; const T = trunks.get(p.host); if (T && inTrunkWood(T, p.x, p.y, p.z)) inside++; }
    console.log(`after: places ${trees.list.length}, limb/leaf ${n}, inside the drawn trunk ${inside}`);
});
