import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
test("pt5", async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const OPEN = launchEnclosures();
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const src: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t = new LazyTerrain(src, 1 << 22);
    const [x, z, y] = [163.30, 90.63, 11.53];
    const c0 = t.cell(x, z)!; console.log("cell", JSON.stringify({h: c0.height, flags: c0.flags, floor: c0.floor, roof: c0.roof, pen: c0.pen, penCeiling: c0.penCeiling}));
    const st = standingCell(t as never, x, z, "ground", y); console.log("stand", st.ground, st.cell?.onRoof);
    const a = abilitiesOf("domestic-pigeon" as never);
    const c = {a, facts: {id: "a", slug: "domestic-pigeon", zone: "farm_garden", area: null, enclosure: null}, terrain: t, sig: null, smooth: true} as never;
    let s: any = startMover({x, y: y + 3, z, yaw: 0, mode: "air"} as never, c);
    for (let i = 1; i <= 120; i++) { s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, c); if (i % 20 === 0) console.log(i, s.mode, s.x.toFixed(2), s.y.toFixed(2), s.z.toFixed(2), s.blocked ?? "", s.why ?? ""); }
    console.log(Object.keys(s).join(","));
});
