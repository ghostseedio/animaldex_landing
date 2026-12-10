import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame, ZOO_HOUSE_PORCH} = await import("@/ark-scene/islands/town/tanks");
    const {townSolids} = await import("@/ark-scene/islands/town/solids");
    const OPEN = launchEnclosures();
    const out: string[] = [];
    const W = 1200, H = 360;
    const houses = zooLayout(OPEN).enclosures.filter((e) => e.id === "reptile_house-1" || e.id === "primate_house-1");
    const solids = townSolids(OPEN);
    houses.forEach((e, i) => {
        const f = zooHouseFrame(e);
        const ox = 30 + i * 600, S = 20, base = H - 60;
        const X = (lz: number) => ox + (lz + f.box.d / 2 + 1) * S;
        const L = (h: number) => base - h * S;
        const Y = (y: number) => L(y - f.floor);
        // Side-on section along the house's depth (back wall left, glass front and porch right), at its middle.
        const front = f.box.d / 2 - ZOO_HOUSE_PORCH;
        const own = solids.filter((s) => s.id.startsWith(`zoo-house:${e.id}:`));
        // Drawn: back wall, the glass front, the roof (outline).
        out.push(`<rect x="${X(-f.box.d / 2)}" y="${L(f.height)}" width="${0.3 * S}" height="${f.height * S}" fill="#b9ae96"/>`);
        out.push(`<rect x="${X(front - 0.3)}" y="${L(f.height)}" width="${0.3 * S}" height="${f.height * S}" fill="#9fc3c0"/>`);
        // Before: the plot's fence only (2.6 m, 0.2 m out round the house).
        for (const lz of [-f.box.d / 2 - 0.2, f.box.d / 2 + 0.2]) out.push(`<rect x="${X(lz) - 3}" y="${L(2.6)}" width="6" height="${2.6 * S}" fill="#d0281e"/>`);
        // After: each shell solid crossing the section (its local z span, its base to top), green outlines.
        for (const s of own) {
            if (s.shape !== "box") continue;
            const dx = s.x - f.box.x, dz = s.z - f.box.z, c = Math.cos(f.box.rot), sn = Math.sin(f.box.rot);
            const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
            if (Math.abs(lx) > s.hw) continue;
            out.push(`<rect x="${X(lz - s.hd)}" y="${Y(s.top)}" width="${2 * s.hd * S}" height="${(s.top - s.base) * S}" fill="rgba(26,165,42,.25)" stroke="#1aa52a" stroke-width="2"/>`);
        }
        out.push(`<line x1="${ox}" x2="${ox + 560}" y1="${base}" y2="${base}" stroke="#6d675e" stroke-width="2"/><text x="${ox}" y="${base + 40}" font-family="Helvetica" font-size="15">${e.id.replace(/_/g, " ")} (${f.height} m walls), back wall left, glass front right</text>`);
    });
    const svg = `<svg width="${W}" height="${H + 64}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#efe9da"/><g transform="translate(0,64)">${out.join("")}</g>
<rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/>
<text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">Two zoo houses side on through their middles. Grey: the drawn back wall; pale blue: the drawn glass front.</text>
<text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">Red: all the walkers had before (the plot's 2.6 m fence); green: now (walls, glass, canopy and roof as drawn, roof as three slabs)</text></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(process.argv[2]); console.log("ok");
})();
