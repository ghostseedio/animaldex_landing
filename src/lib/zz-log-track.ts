// Probe (never commit): a bearded dragon steered square across a fallen log; its track to JSON (argv[2]).
import "@/lib/ark-world-v3-first";
import {writeFileSync} from "node:fs";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {drawnLogPlaces} = await import("@/lib/zz-logplaces");
    const island = await openIsland("wild", {code: "test"});
    const server = new LazyTerrain(island, 1 << 21);
    const logs = drawnLogPlaces();
    const pick = () => {
        for (const p of logs) {
            if (!p.shape.includes("mossy-a")) continue;
            const cx = p.m[12], cz = p.m[14];
            const along = Math.atan2(p.m[0], p.m[2]);
            const h = along + Math.PI / 2, dx = Math.sin(h), dz = Math.cos(h);
            let ok = true;
            for (let s = -2.5; s <= 2.5 && ok; s += 0.1) {
                const x = cx + dx * s, z = cz + dz * s;
                const c = server.cell(x, z);
                if (!c || c.depth > 0 || Math.abs(server.height(x + 0.1 * dx, z + 0.1 * dz) - server.height(x, z)) > 0.03) ok = false;
                for (const so of server.solids!.near(x, z, 0.4)) if (!so.id.startsWith(`${p.id}:`)) ok = false;
            }
            if (ok) return {p, h};
        }
        throw new Error("none");
    };
    const {p, h} = process.env.ID ? (() => { const p = logs.find((l) => l.id === process.env.ID)!; return {p, h: Math.atan2(p.m[0], p.m[2]) + Math.PI / 2}; })() : pick();
    const cx = p.m[12], cz = p.m[14], dx = Math.sin(h), dz = Math.cos(h);
    const a = abilitiesOf("central-bearded-dragon");
    const facts = {id: "a", slug: "central-bearded-dragon", zone: "grassland" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    const sx = cx - dx * 2.5, sz = cz - dz * 2.5;
    let s = startMover({x: sx, y: server.height(sx, sz), z: sz, yaw: h, mode: "ground"}, ctx);
    const frames: number[][] = [];
    for (let i = 1; i <= 60 * 20; i++) {
        s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: false}, 1 / 60, ctx);
        frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
        if ((s.x - cx) * dx + (s.z - cz) * dz > 2.4) break;
    }
    writeFileSync(process.argv[2], JSON.stringify({id: p.id, shape: p.shape, cx, cz, h, frames}));
    const end = frames[frames.length - 1];
    console.log(p.id, p.shape, frames.length, "end along", ((end[0] - cx) * dx + (end[2] - cz) * dz).toFixed(2), "ymax", Math.max(...frames.map((f) => f[1])).toFixed(3), "y0", frames[0][1].toFixed(3));
})();
