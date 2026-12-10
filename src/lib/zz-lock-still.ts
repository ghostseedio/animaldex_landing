// Probe (never commit): plan view of the lock gates before/after and a steered fox's path over the walkways (live).
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {lockGateLeaves, WALKWAY_WIDTH} = await import("@/ark-scene/islands/town/lock-gates");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {abilitiesOf} = await import("@/ark-control/species");
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const live = new LazyTerrain(source, 1 << 20);
    const plan = townPlan();
    const box = plan.lock;
    const leaves = lockGateLeaves(plan);
    const pair = leaves[0].pair;
    // Before: the pair's centre on the lock's box line (0.35 m off the canal's).
    const bc = {x: box.x + pair.dir.x * pair.end * 3, z: box.z + pair.dir.z * pair.end * 3};
    const off = {x: bc.x - pair.cx, z: bc.z - pair.cz};
    const X0 = 10.5, Z0 = 115, SPAN = 12, S = 70, W = SPAN * S, H = 8 * S;
    const X = (x: number) => (x - X0) * S, Y = (z: number) => H - (z - Z0) * S;
    let svg = "";
    for (let x = X0; x < X0 + SPAN; x += 0.1) for (let z = Z0; z < Z0 + 8; z += 0.1) {
        const h = live.height(x + 0.05, z + 0.05);
        const col = h > 2.72 ? "#a49e94" : h > 2.5 ? "#c9c1a8" : h > 1.15 ? "#7d776c" : "#3f6f7a";
        svg += `<rect x="${X(x).toFixed(1)}" y="${(Y(z) - 0.1 * S).toFixed(1)}" width="${(0.1 * S + 0.5).toFixed(1)}" height="${(0.1 * S + 0.5).toFixed(1)}" fill="${col}"/>`;
    }
    const leaf = (l: any, d: {x: number; z: number}, col: string, dash: string) => `<line x1="${X(l.hx + d.x)}" y1="${Y(l.hz + d.z)}" x2="${X(l.mx + d.x)}" y2="${Y(l.mz + d.z)}" stroke="${col}" stroke-width="${WALKWAY_WIDTH * S}" stroke-opacity="0.75" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
    for (const l of leaves.filter((l) => l.pair === pair)) svg += leaf(l, off, "#d0281e", "12,8");
    for (const l of leaves.filter((l) => l.pair === pair)) svg += leaf(l, {x: 0, z: 0}, "#5a4632", "");
    // A steered fox from one towpath to the other over the walkways, live.
    const [a, b] = [leaves.find((l) => l.pair === pair && l.side === -1)!, leaves.find((l) => l.pair === pair && l.side === 1)!];
    const out = (l: any, k: number) => ({x: l.hx + (l.hx - l.mx) * k, z: l.hz + (l.hz - l.mz) * k});
    const a0 = abilitiesOf("red-fox");
    const ctx = {a: a0, facts: {id: "w", slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null}, terrain: live, sig: null, smooth: true, wire: true} as never;
    const from = out(a, 0.4);
    const way = [{x: a.mx, z: a.mz}, out(b, 0.4)];
    let s = startMover({x: from.x, y: live.height(from.x, from.z), z: from.z, yaw: 0, mode: "ground"} as never, ctx);
    const pts: string[] = [];
    let ys: number[] = [];
    for (let i = 0; i < 3600 && way.length; i++) {
        const g = way[0]; const dx = g.x - s.x, dz = g.z - s.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { way.shift(); continue; }
        s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx);
        if (i % 6 === 0) { pts.push(`${X(s.x).toFixed(1)},${Y(s.z).toFixed(1)}`); ys.push(s.y); }
    }
    svg += `<polyline points="${pts.join(" ")}" fill="none" stroke="#f4c20d" stroke-width="5"/>`;
    const full = `<svg width="${W}" height="${H + 70}" xmlns="http://www.w3.org/2000/svg"><g transform="translate(0,70)">${svg}</g>
<rect width="${W}" height="70" fill="rgba(0,0,0,.75)"/>
<text x="10" y="24" font-family="Helvetica" font-size="12" fill="#fff">The lock's upper gates from above (grey: coping/towpath, blue: water). Red dashed: the gates before (0.35 m off the canal's line,</text>
<text x="10" y="44" font-family="Helvetica" font-size="12" fill="#fff">short of the west wall, into the east one, not stood on). Brown: now, wall to wall, walkways stood on. Yellow: a steered fox's</text>
<text x="10" y="64" font-family="Helvetica" font-size="12" fill="#fff">path, live: towpath → walkway → mitre → walkway → towpath, on its feet at ${Math.min(...ys).toFixed(2)}–${Math.max(...ys).toFixed(2)} m (water 1.15 m)</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile(process.argv[2]); console.log("ok", Math.min(...ys), Math.max(...ys));
})();
