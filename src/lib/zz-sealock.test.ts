import "@/lib/ark-world-v3-first";
import test from "node:test";
test("probe", async () => {
    const {CANAL, HARBOUR_BASIN, townPlan, CANAL_WIDTH} = await import("@/ark-scene/islands/town/plan");
    const {sampleTownGround} = await import("@/ark-scene/islands/town/ground");
    const {townWaterSurface, townStillWater} = await import("@/ark-scene/islands/town/drawn-ground");
    const {lockGatePairs} = await import("@/ark-scene/islands/town/lock-gates");
    const {inBox} = await import("@/ark-scene/islands/town/geom");
    const plan = townPlan();
    console.log("lock", plan.lock, "pairs", lockGatePairs(plan).map((p) => [p.end, p.cx.toFixed(1), p.cz.toFixed(1)]));
    console.log("basin", HARBOUR_BASIN);
    const n = CANAL.length;
    console.log("canal end pts", CANAL.slice(n - 3), "first", CANAL[0]);
    const a = CANAL[n - 2], b = CANAL[n - 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z); const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
    for (let s = -30; s <= 14; s += 1) {
        const x = b.x + dx * s, z = b.z + dz * s;
        const row: string[] = [];
        for (const u of [-6, -4, -2, 0, 2, 4, 6]) {
            const px = x - dz * u, pz = z + dx * u;
            const g = sampleTownGround(px, pz);
            const w = townWaterSurface(px, pz);
            const st = townStillWater(px, pz);
            row.push(`${g.surface.slice(0, 4)}${g.height.toFixed(2)}/${w === null ? (Number.isNaN(st as number) ? "SEA" : "-") : w.toFixed(2)}${inBox(HARBOUR_BASIN, px, pz, 0) ? "H" : ""}`);
        }
        console.log(`s${s} ${x.toFixed(1)},${z.toFixed(1)} ` + row.join(" "));
    }
});
test("culvert", async () => {
    const {canalCulverts} = await import("@/ark-scene/islands/town/canal-bridges");
    const {lockGatePairs, lockPairOnStreet, LOCK_BEAM_REACH} = await import("@/ark-scene/islands/town/lock-gates");
    const {CANAL, townPlan} = await import("@/ark-scene/islands/town/plan");
    const {polylineNearest} = await import("@/ark-scene/islands/town/geom");
    for (const c of canalCulverts()) console.log("culvert", c.street, c.x.toFixed(2), c.z.toFixed(2), "band", c.band.toFixed(2), "dir", c.dx.toFixed(2), c.dz.toFixed(2), "canal", c.cx.toFixed(2), c.cz.toFixed(2), JSON.stringify(c.heads.map((h) => [h.side, h.ax.toFixed(1), h.az.toFixed(1), h.bx.toFixed(1), h.bz.toFixed(1)])));
    const box = townPlan().lock;
    const dir = polylineNearest(CANAL, box.x, box.z).dir;
    for (let k = -4; k <= 4; k += 0.5) {
        const {point} = polylineNearest(CANAL, box.x + dir.x * k, box.z + dir.z * k);
        console.log(k, point.x.toFixed(2), point.z.toFixed(2), lockPairOnStreet(point.x, point.z, -dir.z, dir.x));
    }
});
