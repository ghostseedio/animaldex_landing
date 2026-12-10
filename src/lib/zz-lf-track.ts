// Probe (never commit): an ibis steered in toward a butte, square to it; its track (argv[2]).
import "@/lib/ark-world-v3-first";
import {writeFileSync} from "node:fs";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {lfPlaces: colPlaces, lfSurfaces} = await import("@/lib/zz-lfplaces");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const cols = await lfSurfaces();
    const slug = process.env.SLUG ?? "common-wall-lizard";
    const a = abilitiesOf(slug);
    const facts = {id: "a", slug, zone: "desert" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    for (const p of colPlaces()) {
        if (p.asset !== (process.env.ASSET ?? "outcrop-a")) continue;
        if (process.env.ID && p.id !== process.env.ID) continue;
        const cx = p.m[12], cz = p.m[14];
        for (let k = 0; k < 24; k++) {
            const th = (k / 24) * Math.PI * 2;
            const dx = -Math.cos(th), dz = -Math.sin(th);
            const L = 1.3 * p.r + 1;
            const sx = cx - dx * L, sz = cz - dz * L;
            // (A clear line: no other column on it, no other solid, dry.)
            let clear = (server.cell(sx, sz)?.depth ?? 1) === 0;
            for (let s = 0; s <= 2 * L && clear; s += 0.25) {
                const x = sx + dx * s, z = sz + dz * s;
                cols.spans(x, z, (id) => (clear &&= id === p.id));
                for (const so of server.solids!.near(x, z, 0.4)) if (!so.id.startsWith(p.id)) clear = false;
            }
            if (!clear) continue;
            let s = startMover({x: sx, y: server.height(sx, sz), z: sz, yaw: Math.atan2(dx, dz), mode: "ground"}, ctx);
            const frames: number[][] = [];
            for (let i = 1; i <= 60 * Number(process.env.SECS ?? 20); i++) {
                s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: false}, 1 / 60, ctx);
                frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
            }
            const end = frames[frames.length - 1];
            let inside = 0, air = 0, airMax = 0;
            for (const f of frames) { const g = server.height(f[0], f[2]); const u = Math.max(cols.reach(f[0], f[2], f[1] + 0.03, f[1] + 0.03, g + 0.005, g)?.y ?? g, g); let beside = false; for (let r = 0.01; r <= 0.05 && !beside; r += 0.01) for (let k = 0; k < 16 && !beside; k++) cols.spans(f[0] + Math.sin(k * Math.PI / 8) * r, f[2] + Math.cos(k * Math.PI / 8) * r, (_id, lo, hi) => (beside ||= lo <= f[1] + 0.02 && hi >= f[1] - 0.005), g); if (f[1] - u > 0.05 && !beside) { air++; airMax = Math.max(airMax, f[1] - u); } }
            for (const f of frames) { let i2 = false; cols.spans(f[0], f[2], (id, lo, hi) => (i2 ||= f[1] < hi - 0.02 && f[1] + a.height > lo + 0.02), server.height(f[0], f[2])); if (i2) inside++; }
            writeFileSync(process.argv[2], JSON.stringify({id: p.id, cx, cz, sx, sz, h: Math.atan2(dx, dz), frames}));
            console.log(p.id, "start", L.toFixed(1), "went", ((end[0] - sx) * dx + (end[2] - sz) * dz).toFixed(2), "ymax over start", (Math.max(...frames.map((f) => f[1])) - frames[0][1]).toFixed(2), "frames inside", inside, "mid air", air, "max", airMax.toFixed(2), "mode", s.mode);
            return;
        }
    }
})();
