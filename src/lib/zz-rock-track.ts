// Probe (never commit): a wall lizard steered across a clear boulder; its track to JSON (argv[2]).
import "@/lib/ark-world-v3-first";
import {writeFileSync} from "node:fs";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {drawnRockSurfaces} = await import("@/ark-scene/collide/rock-surfaces");
    const island = await openIsland("wild", {code: "test"});
    const server = new LazyTerrain(island, 1 << 21);
    const rocks = drawnRockSurfaces();
    const clear = (p: (typeof rocks.places)[number]) => {
        const cx = p.m[12], cz = p.m[14];
        if (rocks.peak(p.id) - server.height(cx, cz) < 0.8) return false;
        for (let x = cx - 3; x <= cx + 3; x += 0.1) {
            const c = server.cell(x, cz);
            if (!c || c.depth > 0 || Math.abs(server.height(x + 0.1, cz) - server.height(x, cz)) > 0.05) return false;
            let other = false;
            // (Its face on this line rising from the ground: no overhang, which a body on its feet only goes under.)
            rocks.spans(x, cz, (id, lo) => (other ||= id !== p.id || lo > server.height(x, cz) + 0.02));
            for (const s of server.solids!.near(x, cz, 0.3)) if (!s.id.startsWith(`${p.id}:`)) other = true;
            if (other) return false;
        }
        return true;
    };
    const tall = (p: (typeof rocks.places)[number]) => rocks.peak(p.id) - server.height(p.m[12], p.m[14]);
    const pool = rocks.places.filter((p) => tall(p) < 3 && clear(p)).sort((a, b) => tall(b) - tall(a));
    console.log(pool.slice(0, 8).map((p) => `${p.id} ${p.shape} ${tall(p).toFixed(2)}`).join("\n"));
    const target = process.env.ID ? rocks.places.find((p) => p.id === process.env.ID)! : pool[0];
    const cx = target.m[12], cz = target.m[14] + Number(process.env.DZ ?? 0), sx = cx - 3;
    const a = abilitiesOf("common-wall-lizard");
    const facts = {id: "a", slug: "common-wall-lizard", zone: "grassland" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    let s = startMover({x: sx, y: server.height(sx, cz), z: cz, yaw: Math.PI / 2, mode: "ground"}, ctx);
    const frames: number[][] = [];
    for (let i = 1; i <= 60 * 30 && s.x < cx + 3; i++) {
        s = stepMover(s, {...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, run: true}, 1 / 60, ctx);
        frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
    }
    writeFileSync(process.argv[2], JSON.stringify({id: target.id, shape: target.shape, cx, cz, frames}));
    console.log(target.id, target.shape, frames.length, s.x.toFixed(2), cx.toFixed(2));
})();
