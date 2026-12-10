import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
test("what", async () => {
    const src = await openIsland("town", {code: "probe"});
    const t = new LazyTerrain(src, 1 << 20);
    for (const [x, z] of [[-123.65, -86.71], [-122.42, -86.10]]) {
        const st = standingCell(t, x, z, "ground", 3.9);
        console.log(x, z, JSON.stringify({g: st.ground, cell: st.cell && {flags: st.cell.flags, deck: st.cell.deck, roof: st.cell.roof, onRock: st.cell.onRock, pen: st.cell.pen}}));
        for (const s of t.solids!.near(x, z, 0.3)) console.log("  solid", s.id, s.kind, s.shape, s.y0.toFixed(2), s.y1.toFixed(2));
        let r = ""; t.rocks!.spans(x, z, (id, lo, hi) => (r += ` ${id} ${lo.toFixed(2)}..${hi.toFixed(2)}`), t.height(x, z)); console.log("  rocks", r, "deck", src.deckAt?.(x, z), "pool", JSON.stringify(src.poolAt?.(x, z)));
    }
});
