import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {solidDistance, spansSolid} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
test("probe", async () => {
    const island = await openIsland("wild", {code: "test"});
    const live = new LazyTerrain(island, 1 << 21);
    const s = (island.solids ?? []).find((q) => q.shape === "circle" && Math.hypot(q.x + 44.4, q.z - 136.1) < 1)!;
    console.log(JSON.stringify(s));
    const a = abilitiesOf("wild-boar");
    console.log("boar r", a.radius, "h", a.height);
    for (const [x, z] of [[-46.42, 133.08], [-46.5, 132.9], [-46.0, 133.6]]) {
        const st = standingCell(live, x, z, "ground", 99);
        console.log(x, z, "ground", st.ground.toFixed(2), "onRock", st.cell?.onRock, "dist", solidDistance(s, x, z, st.ground, a.height).toFixed(3), "spans", spansSolid(s, st.ground, a.height), "rocktop", JSON.stringify(live.rocks?.top(x, z, st.ground + 0.05)?.id));
    }
    for (let y = 2.6; y <= 4.8; y += 0.2) {
        const st = standingCell(live, -46.42, 133.08, "ground", y);
        console.log("hint", y.toFixed(1), "->", st.ground.toFixed(2));
    }
});
