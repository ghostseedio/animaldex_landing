import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
test("stand", async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const OPEN = launchEnclosures();
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const src: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const server = new LazyTerrain(src, 1 << 20);
    const {CentredTerrain, practiceTownPens} = await import("@/ark-practice/terrain");
    const {drawnSolidTerrain} = await import("@/ark-practice/room");
    const centre = {x: 686.4, z: -284.3};
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const pens: any = await practiceTownPens(sampler, OPEN, centre);
    const base = new CentredTerrain("town", src.half, sampler, centre, pens);
    const practice: any = pens.colliders ? drawnSolidTerrain(base as never, pens.colliders) : base;
    const out: any = {};
    for (const [name, x, z, y] of JSON.parse(process.env.PTS!)) {
        const a = standingCell(server as never, x, z, "ground", y); const b = standingCell(practice, x + centre.x, z + centre.z, "ground", y);
        out[name] = {server: a.cell?.onRoof ? a.ground : null, serverGround: a.ground, practice: b.cell?.onRoof ? b.ground : null, practiceGround: b.ground};
    }
    console.log("JSON" + JSON.stringify(out));
});
