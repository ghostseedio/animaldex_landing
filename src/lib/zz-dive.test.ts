import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {PracticeRoom} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
test("dive", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const {isPenguinPool, penguinPool, penguinFloorAt} = await import("@/ark-scene/islands/town/penguin-pool");
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {townWaterLevel, townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    const OPEN = ["penguin_seal_pools-1"];
    const CENTRE = {x: 601.2, z: -249};
    const live = new LazyTerrain(await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN}), 1 << 18);
    const pC = townColliderSet(OPEN, CENTRE);
    const pS = townWorldSampler(OPEN, CENTRE, pC);
    const mod: any = await import("@/ark-practice/terrain");
    const pens = typeof mod.practiceTownPens === "function" ? await mod.practiceTownPens(pS, OPEN, CENTRE) : await (async () => { const s: any = await islandSource("town", pS, {open: OPEN}); return {penAt: s.penAt, pens: s.pens, pools: s.pools ?? null}; })();
    const practice = new CentredTerrain("town", pS.half ?? 300, pS, CENTRE, pens);
    const e = zooLayout(OPEN, townPlan()).enclosures.find(isPenguinPool)!;
    const p = penguinPool(e);
    const world = ControlWorld.of({town: {terrain: live}});
    let n = 0;
    for (const slug of ["california-sea-lion", "harbor-seal", "gentoo-penguin", "polar-bear"]) {
        for (const [fx, fz] of [[0.3, 0.5], [0.5, 0.3], [0.2, 0.7]]) {
            const lx = p.pool.x0 + (p.pool.x1 - p.pool.x0) * fx, lz = p.pool.z0 + (p.pool.z1 - p.pool.z0) * fz;
            const w = local(p.box, lx, lz);
            const depth = p.level - penguinFloorAt(p, lx, lz);
            const out: string[] = [];
            for (const side of ["live", "practice"]) {
                let step: (v: number) => any;
                if (side === "live") {
                    let clock = 0;
                    const m = new ControlMover(world, {id: `00000000-0000-4000-8000-0000000002${String(++n).padStart(2, "0")}`, slug, zone: live.cell(w.x, w.z)!.zone, area: "zoo", enclosure: e.id} as never, {x: w.x, z: w.z, yaw: 0, y: p.level - 0.05, mode: "paddle"} as never, {selfCheck: true, now: () => clock});
                    step = (v) => { clock += 1000 / 60; return m.step({...NO_INPUT, vertical: v}, 1 / 60); };
                } else {
                    let now = 0;
                    const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: practice.cell(w.x + CENTRE.x, w.z + CENTRE.z)!.zone, area: "zoo", enclosure: e.id} as never, start: {x: w.x + CENTRE.x, z: w.z + CENTRE.z, yaw: 0, y: p.level - 0.05}, terrain: practice as never, now: 0, colliders: (practice as any).colliders ?? pC, waterSurface: (a: number, b: number) => pS.waterSurface!(a, b)});
                    step = (v) => { now += 1000 / 60; return room.step({...NO_INPUT, vertical: v}, 1 / 60, now); };
                }
                let f: any; let minY = Infinity; let swam = 0;
                for (let i = 0; i < 120; i++) { f = step(-1); minY = Math.min(minY, f.y); if (f.mode === "swim") swam++; }
                out.push(`${side}: ${f.mode} swim frames ${swam}/120, lowest ${(p.level - minY).toFixed(2)} m under the surface`);
            }
            console.log(slug, `depth ${depth.toFixed(2)}`, "|", out.join(" | "));
        }
    }
});
