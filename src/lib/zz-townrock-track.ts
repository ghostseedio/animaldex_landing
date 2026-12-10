// Probe (never commit): a red fox steered across a zoo boulder in the town; its track to JSON (argv[2]).
import "@/lib/ark-world-v3-first";
import {writeFileSync} from "node:fs";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {townDrawnRocks} = await import("@/ark-scene/islands/town/drawn-rocks");
    const {solidDistance} = await import("@/ark-control/solids");
    const island = await openIsland("town", {code: "test"});
    const server = new LazyTerrain(island, 1 << 21);
    const truth = townDrawnRocks(island.open ?? []);
    const slug = process.env.SLUG ?? "red-fox";
    let pick: {i: number; h: number; L: number} | null = null;
    const why = {sized: 0, other: 0, water: 0, near: 0, solid: 0, kinds: {} as Record<string, number>};
    for (let i = 0; i < truth.places.length && !pick; i++) {
        const p = truth.places[i];
        const sx = Math.hypot(p.m[0], p.m[1], p.m[2]);
        const sy = Math.hypot(p.m[4], p.m[5], p.m[6]);
        if (sx < 0.5 || sx > 2 || sy < 0.5 || sy > 1.8) continue;
        why.sized++;
        for (const h of [0.3, 1.087, 1.87, 2.66, 3.44, 4.23, 5.0, 5.8]) {
            const dx = Math.sin(h), dz = Math.cos(h);
            let ok = true;
            const L = sx + 1.2;
            for (let s = -L; s <= L && ok; s += 0.1) {
                const x = p.m[12] + dx * s, z = p.m[14] + dz * s;
                const c = server.cell(x, z);
                if (!c || c.depth > 0) { ok = false; why.water++; }
                { const g = server.height(x, z); truth.spans(x, z, (id, _lo, hi) => { if (ok && id !== p.id && hi > g + 0.02) { ok = false; why.other++; } }, g); }
                if (ok && Math.abs(s) > sx + 0.4 && truth.top(x, z)) { ok = false; why.near++; }
                if (ok) for (const so of server.solids?.near(x, z, 0.4) ?? []) if (so.kind !== "rock" && ok && solidDistance(so, x, z) < 0.3) { ok = false; why.solid++; why.kinds[so.kind] = (why.kinds[so.kind] ?? 0) + 1; }
            }
            if (ok) { pick = {i, h, L}; break; }
        }
    }
    if (!pick) throw new Error("none " + JSON.stringify(why));
    const p = truth.places[pick.i];
    const h = pick.h, cx = p.m[12], cz = p.m[14], dx = Math.sin(h), dz = Math.cos(h);
    const a = abilitiesOf(slug);
    const L = pick.L;
    const pen = server.cell(cx - dx * L, cz - dz * L)!.pen;
    const facts = {id: "a", slug, zone: "grassland" as const, area: "zoo", enclosure: server.penInfo(pen)?.keys[0] ?? null, pen};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    const sx = cx - dx * L, sz = cz - dz * L;
    let s = startMover({x: sx, y: server.height(sx, sz), z: sz, yaw: h, mode: "ground"}, ctx as never);
    const frames: number[][] = [];
    for (let k = 1; k <= 60 * 20; k++) {
        s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: false}, 1 / 60, ctx as never);
        frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
        if ((s.x - cx) * dx + (s.z - cz) * dz > L - 0.2) break;
    }
    writeFileSync(process.argv[2], JSON.stringify({id: p.id, shape: p.shape, cx, cz, h, frames, m: p.m}));
    const end = frames[frames.length - 1];
    console.log(p.id, p.shape, "pen", pen, frames.length, "end along", ((end[0] - cx) * dx + (end[2] - cz) * dz).toFixed(2), "rise", (Math.max(...frames.map((f) => f[1])) - frames[0][1]).toFixed(3));
})();
