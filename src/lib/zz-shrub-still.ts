// Probe (never commit): one wild shrub from above: the drawn core and leaves, the old collider and the new, a fox's stops.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {IcosahedronGeometry, Matrix4, Quaternion, Vector3} = await import("three");
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {pathVerdict} = await import("@/ark-control/rules");
    const {worldDecor} = await import("@/ark-scene/decor");
    const {shrubCore} = await import("@/ark-scene/vegetation");
    const {DECOR_SINK} = await import("@/ark-scene/micro-decor");
    const src = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(src, 1 << 20);
    const a = abilitiesOf("red-fox");
    const facts = {id: "p", slug: "red-fox", zone: "grassland", area: null, enclosure: null} as never;
    const items = worldDecor();
    // A big lone shrub on open dry ground.
    const pick = items.find((it) => it.kind === "shrub" && it.scale > 1.15 && (t.cell(it.x, it.z)?.depth ?? 1) <= 0 && (t.solids?.near(it.x, it.z, 3) ?? []).every((s) => s.id.startsWith(`shrub:${items.indexOf(it)}:`)))!;
    const m = new Matrix4().compose(new Vector3(pick.x, pick.y - DECOR_SINK, pick.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), pick.rotation), new Vector3(pick.scale, pick.scale, pick.scale));
    const core = shrubCore();
    const W = 900, S = 170, cx = W / 2, cy = W / 2 + 30;
    const X = (x: number) => cx + (x - pick.x) * S, Y = (z: number) => cy + (z - pick.z) * S;
    let svg = "";
    // Leaves' reach (soft): each blob's 1.12 r + a card, faint.
    const tris: string[] = [];
    for (const b of core) {
        const blobR = b.r / (0.82 * 0.5);
        const w = new Vector3(b.x, b.y, b.z).applyMatrix4(m);
        svg += `<circle cx="${X(w.x)}" cy="${Y(w.z)}" r="${(blobR * (1.12 + 0.6) * pick.scale) * S}" fill="#7fbf6a" opacity="0.25"/>`;
        const g = new IcosahedronGeometry(b.r, 0); g.scale(1, b.squash, 1); g.translate(b.x, b.y, b.z); g.applyMatrix4(m);
        const p = g.getAttribute("position");
        for (let i = 0; i + 2 < p.count; i += 3) tris.push(`<polygon points="${[i, i + 1, i + 2].map((k) => `${X(p.getX(k)).toFixed(1)},${Y(p.getZ(k)).toFixed(1)}`).join(" ")}" fill="#2f6b2a"/>`);
    }
    svg += tris.join("");
    // Old: one circle 0.5 m at its scale.
    svg += `<circle cx="${X(pick.x)}" cy="${Y(pick.z)}" r="${0.5 * pick.scale * S}" fill="none" stroke="#d0281e" stroke-width="3" stroke-dasharray="9,6"/>`;
    // New: the cores' circles (the walkers').
    for (const s of t.solids!.near(pick.x, pick.z, 2)) if (s.shape === "circle") svg += `<circle cx="${X(s.x)}" cy="${Y(s.z)}" r="${s.r * S}" fill="none" stroke="#1aa52a" stroke-width="2.5"/>`;
    // A fox walked in from 8 ways: where it stops now (green), and where the old circle stopped it (red).
    for (let d = 0; d < 8; d++) {
        const h = (d / 8) * Math.PI * 2 + 0.05, dx = Math.sin(h), dz = Math.cos(h);
        const R = 2.2;
        let x = pick.x - dx * R, z = pick.z - dz * R, y = t.height(x, z);
        for (let s = 0.01; s <= R; s += 0.01) {
            const nx = pick.x - dx * (R - s), nz = pick.z - dz * (R - s);
            const st = standingCell(t, nx, nz, "ground", y);
            if (!st.cell || pathVerdict(a, facts, t, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
            x = nx; z = nz; y = st.ground;
        }
        const old = 0.5 * pick.scale + a.radius;
        svg += `<circle cx="${X(pick.x - dx * old)}" cy="${Y(pick.z - dz * old)}" r="${a.radius * S}" fill="#d0281e" opacity="0.45"/>`;
        svg += `<circle cx="${X(x)}" cy="${Y(z)}" r="${a.radius * S}" fill="#1aa52a" opacity="0.55"/>`;
    }
    const full = `<svg width="${W}" height="${W + 60}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#e9e2cf"/>${svg}
<rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/>
<text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">A wild shrub from above (${pick.x.toFixed(1)}, ${pick.z.toFixed(1)}, scale ${pick.scale.toFixed(2)}): dark green = its drawn core (solid), pale = its leaves (soft)</text>
<text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">red dashed + red: the old collider and where it stopped a fox; green: the cores' colliders now and where a fox stops</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile(process.argv[2]);
    console.log("ok", pick.x, pick.z);
})();
