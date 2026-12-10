import test from "node:test";
import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
test("dbg practice", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {local, toLocal} = await import("@/ark-scene/islands/town/geom");
    const {isPenguinPool, penguinPool} = await import("@/ark-scene/islands/town/penguin-pool");
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {townWaterLevel, townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    const id = process.env.POOL ?? "penguin_seal_pools-1";
    const OPEN = [id];
    const CENTRE = {x: 601.2, z: -249};
    const pC = townColliderSet(OPEN, CENTRE);
    const pS = townWorldSampler(OPEN, CENTRE, pC);
    const {practiceTownPens} = await import("@/ark-practice/terrain");
    const pens = await practiceTownPens(pS, OPEN, CENTRE);
    const t = new CentredTerrain("town", pS.half ?? 300, pS, CENTRE, pens as never);
    const e = zooLayout(OPEN, townPlan()).enclosures.find((e) => e.id === id)!;
    const fr = isPenguinPool(e) ? penguinPool(e).box : e.slot.at;
    const box = isPenguinPool(e) ? penguinPool(e).pool : (() => { const q = e.pool!.map((c) => toLocal(e.slot.at, c.x, c.z)); return {x0: Math.min(...q.map((c) => c.x)), x1: Math.max(...q.map((c) => c.x)), z0: Math.min(...q.map((c) => c.z)), z1: Math.max(...q.map((c) => c.z))}; })();
    let [ux, uz] = (process.env.DIR ?? "1,0").split(",").map(Number);
    if (process.env.DIR === "beach") { const b = penguinPool(e).beach; const bx = box.x1 + 1.2 - (box.x0 + box.x1) / 2, bz = (b.z0 + b.z1) / 2 - (box.z0 + box.z1) / 2, l = Math.hypot(bx, bz); ux = bx / l; uz = bz / l; }
    const slug = process.env.SLUG ?? "harbor-seal";
    const c = local(fr, (box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2);
    const dx = ux * Math.cos(fr.rot) - uz * Math.sin(fr.rot), dz = ux * Math.sin(fr.rot) + uz * Math.cos(fr.rot);
    const level = t.cell(c.x + CENTRE.x, c.z + CENTRE.z)!.surface!;
    let n = 0;
    (globalThis as any).__HOPDBG = (...a: unknown[]) => { if (n++ < 12) console.log("  hop:", a.map((v) => typeof v === "number" ? v.toFixed(2) : JSON.stringify(v)).join(" ")); };
    const room = new PracticeRoom({animal: {id: "p-1", slug, zone: t.cell(c.x + CENTRE.x, c.z + CENTRE.z)!.zone, area: "zoo", enclosure: e.id} as never, start: {x: c.x + CENTRE.x, z: c.z + CENTRE.z, yaw: Math.atan2(dx, dz), y: level - 0.05}, log: (m: string) => { if (!process.env.NOLOG) console.log("  LOG", m); }, terrain: t as never, now: 0, colliders: (t.colliders ?? pC) as never, waterSurface: (a: number, b: number) => pS.waterSurface!(a, b)});
    let now = 0; let f: any;
    for (let i = 0; i < 60 * Number(process.env.SECS ?? 40); i++) { now += 1000 / 60; f = room.step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1}, 1 / 60, now); if (process.env.TRACE && i % 60 === 0) { const l = toLocal(fr, f.x - CENTRE.x, f.z - CENTRE.z); const cc = t.cell(f.x, f.z)!; { const mv = (room as any).mover; console.log("   mv", mv.speed?.toFixed(3), mv.mode, mv.clip, (room as any).crossing ? "X" : "", (room as any).cling ? "C" : "", (room as any).canopy ? "N" : "", (room as any).behaviour ? "B" : ""); } console.log("   t", (i / 60).toFixed(1), f.mode, "local", l.x.toFixed(2), l.z.toFixed(2), "y", f.y.toFixed(2), "cell h", cc.height.toFixed(2), "d", cc.depth.toFixed(2), "fl", cc.flags); } }
    console.log(slug, f.mode, "y-level", (f.y - level).toFixed(2));
    if (process.env.PROBE) {
        const mv = (room as any).mover; const ctx = (room as any).ctx(); const T = ctx.terrain;
        const {standingCell} = await import("@/ark-control/terrain"); const {pathVerdict} = await import("@/ark-control/rules") as any;
        const nx = mv.x + dx * 0.05, nz = mv.z + dz * 0.05;
        const a0 = standingCell(T, mv.x, mv.z, "ground", mv.y), a1 = standingCell(T, nx, nz, "ground", mv.y);
        console.log("  mover", mv.mode, mv.y.toFixed(3), "here ground", a0.ground.toFixed(3), "onRock", a0.cell?.onRock, "next ground", a1.ground.toFixed(3), "onRock", a1.cell?.onRock);
        console.log("  path", pathVerdict(ctx.a, ctx.facts, T, {x: mv.x, y: mv.y, z: mv.z, mode: "ground"}, {x: nx, y: a1.ground, z: nz, mode: "ground"}));
        for (const s of T.solids.near(mv.x, mv.z, 1.2)) console.log("   solid", s.id, s.kind, s.y0.toFixed(2), s.y1.toFixed(2));
    }
});
test("colliders near", async () => {
    if (!process.env.NEAR) return;
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const {colliderDistance} = await import("@/ark-scene/collide/colliders");
    const id = process.env.POOL!;
    const CENTRE = {x: 601.2, z: -249};
    const pC = townColliderSet([id], CENTRE);
    const pS = townWorldSampler([id], CENTRE, pC);
    const {practiceTownPens} = await import("@/ark-practice/terrain");
    const pens: any = await practiceTownPens(pS, [id], CENTRE);
    const e = zooLayout([id], townPlan()).enclosures.find((e) => e.id === id)!;
    const [lx, lz] = process.env.NEAR.split(",").map(Number);
    const p = local(e.slot.at, lx, lz);
    const x = p.x + CENTRE.x, z = p.z + CENTRE.z;
    for (const c of pens.colliders.near(x, z, 1.5)) console.log("  room", c.id, c.kind, "d", colliderDistance(c, x, z).toFixed(2), "y", c.y0?.toFixed(2), c.y1?.toFixed(2));
    for (const s of pens.solids.near(x, z, 1.5)) console.log("  core", s.id, s.kind, "y", s.y0.toFixed(2), s.y1.toFixed(2));
});
