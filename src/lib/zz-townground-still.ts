// Probe (never commit): a profile across a town road, kerb and pavement: the drawn ground, the control's before and after.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townDrawnHeight, townTileHeight} = await import("@/ark-scene/islands/town/drawn-ground");
    const {townSurfacesFor} = await import("@/ark-scene/islands/town/validate-animals");
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const after = new LazyTerrain(source, 1 << 20);
    const before = new LazyTerrain({...source, ground: undefined, version: source.version + "|before"}, 1 << 20);
    const own = townSurfacesFor([...OPEN].sort(), []);
    const drawn = (x: number, z: number) => townDrawnHeight(x, z, own);
    // A line across a pavement onto a road: a point whose drawn ground is a pavement (>12 cm over the tile) with a road (4-8 cm) 3 m one way.
    let line: {x: number; z: number; dx: number; dz: number} | null = null;
    let seed = 5; const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let k = 0; k < 200000 && !line; k++) {
        const x = (rand() * 2 - 1) * 200, z = (rand() * 2 - 1) * 200;
        if (drawn(x, z) - townTileHeight(x, z) < 0.12) continue;
        for (const h of [0, 1.5708, 3.1416, 4.7124]) {
            const dx = Math.sin(h), dz = Math.cos(h);
            const rx = x + dx * 3, rz = z + dz * 3;
            const lift = drawn(rx, rz) - townTileHeight(rx, rz);
            if (lift < 0.04 || lift > 0.08) continue;
            let ok = true;
            for (let s = -3; s <= 5 && ok; s += 0.1) { const c = after.cell(x + dx * s, z + dz * s); if (!c || c.depth > 0 || c.flags & 32 || c.flags & 4) ok = false; if (Math.abs(townTileHeight(x + dx * s, z + dz * s) - townTileHeight(x, z)) > 0.3) ok = false; }
            if (ok) { line = {x, z, dx, dz}; break; }
        }
    }
    if (!line) throw new Error("none");
    const S0 = -3, S1 = 5;
    const pts: Array<{s: number; d: number; b: number; a: number}> = [];
    for (let s = S0; s <= S1 + 1e-9; s += 0.01) {
        const x = line.x + line.dx * s, z = line.z + line.dz * s;
        const d = drawn(x, z);
        pts.push({s, d, b: standingCell(before, x, z, "ground", d + 0.05).ground, a: standingCell(after, x, z, "ground", d + 0.05).ground});
    }
    const y0 = Math.min(...pts.map((p) => Math.min(p.d, p.b))) - 0.15, y1 = Math.max(...pts.map((p) => p.d)) + 0.35;
    const W = 1280, H = 520, top = 60;
    const X = (s: number) => 40 + ((s - S0) / (S1 - S0)) * (W - 80);
    const Y = (y: number) => top + (H - top - 30) * (1 - (y - y0) / (y1 - y0));
    const path = (k: "d" | "b" | "a") => pts.map((p, i) => `${i ? "L" : "M"}${X(p.s).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(" ");
    const fill = `${path("d")} L${X(S1)},${H - 30} L${X(S0)},${H - 30} Z`;
    const fox = (s: number, y: number, colour: string) => { const w = (0.9 / (S1 - S0)) * (W - 80), h = (0.35 / (y1 - y0)) * (H - top - 30); return `<rect x="${(X(s) - w / 2).toFixed(1)}" y="${(Y(y) - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${colour}" opacity="0.85"/>`; };
    const at = (s: number) => pts.reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a));
    const foxes = [-2, 0.5, 3.2].map((s) => { const p = at(s); return fox(s - 0.25, p.b, "#d0281e") + fox(s + 0.25, p.a, "#1aa52a"); }).join("");
    const gapB = Math.max(...pts.map((p) => Math.abs(p.b - p.d))), gapA = Math.max(...pts.map((p) => Math.abs(p.a - p.d)));
    const scale = `<line x1="${W - 70}" y1="${Y(y0 + 0.1)}" x2="${W - 70}" y2="${Y(y0 + 0.2)}" stroke="#000" stroke-width="3"/><text x="${W - 62}" y="${Y(y0 + 0.15) + 5}" font-family="Helvetica" font-size="13">10 cm</text>`;
    const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${H}" fill="#cfe0ee"/>
<path d="${fill}" fill="#8a8a84"/>
<path d="${path("b")}" fill="none" stroke="#d0281e" stroke-width="3" stroke-dasharray="8,5"/>
<path d="${path("a")}" fill="none" stroke="#1aa52a" stroke-width="2"/>
<path d="${path("d")}" fill="none" stroke="#f4c20d" stroke-width="1.5"/>
${foxes}${scale}
<rect width="${W}" height="54" fill="rgba(0,0,0,.6)"/>
<text x="10" y="22" font-family="Helvetica" font-size="16" fill="#fff">The town ground across a pavement (left), its kerb and a road (right), at ${line.x.toFixed(1)}, ${line.z.toFixed(1)}: grey/yellow = as drawn (heights stretched: the bar is 10 cm)</text>
<text x="10" y="44" font-family="Helvetica" font-size="14" fill="#fff">red dashed + red bodies: the control before (analytic ground, up to ${(gapB * 100).toFixed(0)} cm under the drawn); green: after (on the drawn pavement and road, ${(gapA * 100).toFixed(1)} cm off at most)</text>
</svg>`;
    await sharp(Buffer.from(svg)).png().toFile(process.argv[2]);
    console.log("ok", gapB.toFixed(3), gapA.toFixed(4));
})();
