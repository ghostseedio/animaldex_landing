// Probe (never commit): a macaque steered across one buttress fin, square to it; its track (argv[2]).
import "@/lib/ark-world-v3-first";
import {writeFileSync} from "node:fs";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {finPlaces, finSurfaces} = await import("@/lib/zz-finplaces");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const fins = finSurfaces();
    const slug = process.env.SLUG ?? "long-tailed-macaque";
    const a = abilitiesOf(slug);
    const facts = {id: "a", slug, zone: "rainforest" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    for (const p of finPlaces()) {
        if (process.env.ID && p.id !== process.env.ID) continue;
        if (p.r < 0.7) continue;
        const cx = p.m[12], cz = p.m[14], d = 2.2 * p.r;
        // (The fin's middle on a circle 2.2 radii out: where the fin is tallest there.)
        let best = -Infinity, th = 0;
        for (let k = 0; k < 720; k++) {
            const t = (k / 720) * Math.PI * 2;
            let hi = -Infinity;
            fins.spans(cx + Math.cos(t) * d, cz + Math.sin(t) * d, (_id, _lo, h) => (hi = Math.max(hi, h)));
            if (hi > best) { best = hi; th = t; }
        }
        const fx = cx + Math.cos(th) * d, fz = cz + Math.sin(th) * d;
        const g = server.height(fx, fz);
        if (best - g < 0.8) continue;
        // (Square across it: along the circle's tangent, from 1.2 m one side.)
        const dx = -Math.sin(th), dz = Math.cos(th);
        const sx = fx - dx * 1.2, sz = fz - dz * 1.2;
        let clear = true;
        for (let s = -1.2; s <= 1.2; s += 0.05) for (const so of server.solids!.near(fx + dx * s, fz + dz * s, 0.3)) if (so.kind !== "trunk" || so.id) clear &&= !(so.kind === "rock" || so.kind === "log");
        if (!clear || (server.cell(sx, sz)?.depth ?? 1) > 0) continue;
        let s = startMover({x: sx, y: server.height(sx, sz), z: sz, yaw: Math.atan2(dx, dz), mode: "ground"}, ctx);
        const frames: number[][] = [];
        for (let i = 1; i <= 60 * 8; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: false}, 1 / 60, ctx);
            frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
        }
        const end = frames[frames.length - 1];
        writeFileSync(process.argv[2], JSON.stringify({id: p.id, cx: fx, cz: fz, h: Math.atan2(dx, dz), finTop: best, frames}));
        console.log(p.id, "r", p.r.toFixed(2), "fin top over ground", (best - g).toFixed(2), "went", ((end[0] - sx) * dx + (end[2] - sz) * dz).toFixed(2), "of 2.4, ymax", (Math.max(...frames.map((f) => f[1])) - g).toFixed(2), "mode", s.mode);
        return;
    }
})();
