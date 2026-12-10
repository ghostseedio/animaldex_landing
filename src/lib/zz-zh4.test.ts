import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
test("zh4", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {ZOO_HOUSE_TYPES, zooHouseFrame, ZOO_HOUSE_PORCH, ZOO_HOUSE_WALL} = await import("@/ark-scene/islands/town/tanks"); const {local} = await import("@/ark-scene/islands/town/geom"); const {aquariumHall, inAquariumHall} = await import("@/ark-scene/islands/town/aquarium-hall");
    const OPEN = launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 22);
    const frames: any[] = []; let hall = false;
    for (const e of zooLayout(OPEN).enclosures) { if (e.shared || !ZOO_HOUSE_TYPES.has(e.type)) continue; if (inAquariumHall(e)) { if (!hall) frames.push({id: "hall", ...aquariumHall()!.frame}); hall = true; } else frames.push({id: e.id, ...zooHouseFrame(e)}); }
    let n = 0, before = 0, after = 0, over = 0, overB = 0, overA = 0;
    for (const f of frames) {
        const b = f.box, w = b.w, d = b.d, t0 = ZOO_HOUSE_WALL, front = d / 2 - ZOO_HOUSE_PORCH;
        const pts: Array<[number, number]> = [];
        for (let u = -w / 2 + 0.3; u <= w / 2 - 0.3; u += 0.5) pts.push([u, -d / 2 + t0 / 2], [u, front - t0 / 2]);
        for (let v = -d / 2 + 0.3; v <= front - 0.3; v += 0.5) pts.push([-w / 2 + t0 / 2, v], [w / 2 - t0 / 2, v]);
        for (const [lx, lz] of pts) for (let y = 0.3; y < f.height - 0.1; y += 0.5) {
            const p = local(b, lx, lz); const hits = t.solids.touching(p.x, p.z, f.floor + y, {radius: 0.02, height: 0.05}) as any[];
            n++; if (hits.some((s) => !s.id.includes("zoo-house:"))) before++; if (hits.length) after++;
        }
        // A flyer's line across the house at 1 m under its walls' tops: points inside the shell.
        for (let u = -w / 2 + 1; u <= w / 2 - 1; u += 1) for (let v = -d / 2 + 1; v <= front - 1; v += 1) {
            const p = local(b, u, v); const y = f.floor + f.height + 0.3; const hits = t.solids.touching(p.x, p.z, y, {radius: 0.02, height: 0.05}) as any[];
            over++; if (hits.some((s) => !s.id.includes("zoo-house:"))) overB++; if (hits.length) overA++;
        }
    }
    console.log(`houses ${frames.length}: wall points solid ${before}/${n} (${(100 * before / n).toFixed(1)}%) -> ${after}/${n} (${(100 * after / n).toFixed(1)}%); roof points 0.3 m over the walls solid ${(100 * overB / over).toFixed(1)}% -> ${(100 * overA / over).toFixed(1)}%`);
});
