import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
test("dbg", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {local, toLocal} = await import("@/ark-scene/islands/town/geom");
    const OPEN = ["bears_wolves-1"];
    const s = townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0}));
    const src = await islandSource("town", s, {open: OPEN});
    const t = new LazyTerrain(src, 1 << 20);
    const e = zooLayout(OPEN, townPlan()).enclosures.find((e) => e.id === "bears_wolves-1")!;
    const q = e.pool!.map((c) => toLocal(e.slot.at, c.x, c.z));
    const box = {x0: Math.min(...q.map((c) => c.x)), x1: Math.max(...q.map((c) => c.x)), z0: Math.min(...q.map((c) => c.z)), z1: Math.max(...q.map((c) => c.z))};
    for (const slug of [process.env.SLUG ?? "brown-bear"]) {
        const c = local(e.slot.at, (box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2);
        const dir = {x: Math.cos(e.slot.at.rot), z: Math.sin(e.slot.at.rot)};
        const world = ControlWorld.of({town: {terrain: t}});
        let clock = 0;
        const m = new ControlMover(world, {id: "00000000-0000-4000-8000-000000000001", slug, zone: t.cell(c.x, c.z)!.zone, area: "zoo", enclosure: e.id} as never, {x: c.x, z: c.z, yaw: Math.atan2(dir.x, dir.z)} as never, {selfCheck: true, now: () => clock});
        const seen = new Map<string, number>();
        (globalThis as any).__HOPDBG = (...a: unknown[]) => { const k = a.map((v) => typeof v === "number" ? v.toFixed(2) : JSON.stringify(v)).join(" "); if ((seen.get(k) ?? 0) < 2) console.log("  hop:", k); seen.set(k, (seen.get(k) ?? 0) + 1); };
        let p: any;
        for (let i = 0; i < 600; i++) { clock += 1000 / 60; p = m.step({...NO_INPUT, dirX: dir.x, dirZ: dir.z, amount: 1}, 1 / 60); }
        console.log(slug, p.mode, "dist from centre", Math.hypot(p.x - c.x, p.z - c.z).toFixed(2), "edge at", ((box.x1 - box.x0) / 2).toFixed(2));
    }
});
