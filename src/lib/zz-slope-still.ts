// Probe (never commit): a steep wild v3 transect: drawn ground vs the control's ground before (bilinear) and after (mesh).
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {openIsland} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {drawnGroundHeight} = await import("@/ark-scene/grounding/drawn-ground");
    const src: any = await openIsland("wild", {code: "probe"});
    const after = new LazyTerrain(src, 1 << 20), before = new LazyTerrain({...src, ground: undefined}, 1 << 20);
    // Find the steep spot with the worst before-gap on a coarse search.
    let best = {g: 0, x: 0, z: 0};
    for (let x = -380; x < 380; x += 1.7) for (let z = -380; z < 380; z += 1.7) {
        const d = drawnGroundHeight(x, z, 1); if (d < 1) continue;
        const sl = Math.abs(drawnGroundHeight(x + 0.5, z, 1) - drawnGroundHeight(x - 0.5, z, 1)); if (sl < 0.36 || sl > 0.8) continue; const g = Math.abs(before.height(x, z) - d); if (g > best.g && g < 0.25) best = {g, x, z};
    }
    const W = 1100, H = 520, L = 8, N = 800;
    const xs: number[] = [], dr: number[] = [], bf: number[] = [], af: number[] = [];
    for (let i = 0; i <= N; i++) { const x = best.x - L / 2 + (L * i) / N; xs.push(x); dr.push(drawnGroundHeight(x, best.z, 1)); bf.push(before.height(x, best.z)); af.push(after.height(x, best.z)); }
    const lo = Math.min(...dr, ...bf) - 0.2, hi = Math.max(...dr, ...bf) + 0.2;
    const sx = (i: number) => 70 + (i / N) * (W - 100), sy = (h: number) => 40 + (1 - (h - lo) / (hi - lo)) * (H - 100);
    const path = (a: number[]) => a.map((h, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(h).toFixed(1)}`).join("");
    const gb = Math.max(...bf.map((h, i) => Math.abs(h - dr[i]))), ga = Math.max(...af.map((h, i) => Math.abs(h - dr[i])));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>
<text x="20" y="26" font-family="Helvetica" font-size="17">Wild v3 steep slope, x ${best.x.toFixed(1)} to ${(best.x + L).toFixed(1)} at z ${best.z.toFixed(1)}: the ground a body stands on vs the drawn mesh</text>
<path d="${path(dr)}" stroke="#3a7d3a" stroke-width="7" fill="none" opacity="0.45"/>
<path d="${path(bf)}" stroke="#c0392b" stroke-width="2" fill="none" stroke-dasharray="6 4"/>
<path d="${path(af)}" stroke="#1f4e9c" stroke-width="2" fill="none"/>
<text x="80" y="${H - 34}" font-family="Helvetica" font-size="15" fill="#3a7d3a">wide green: drawn ground (1.1 m triangles)</text>
<text x="420" y="${H - 34}" font-family="Helvetica" font-size="15" fill="#c0392b">dashed red: before, bilinear 1 m cells (worst ${(gb * 100).toFixed(1)} cm)</text>
<text x="80" y="${H - 12}" font-family="Helvetica" font-size="15" fill="#1f4e9c">blue: after, the drawn mesh (worst ${(ga * 100).toFixed(1)} cm)</text>
<text x="20" y="${sy(hi - 0.2)}" font-family="Helvetica" font-size="12">${(hi - 0.2).toFixed(1)} m</text><text x="20" y="${sy(lo + 0.2)}" font-family="Helvetica" font-size="12">${(lo + 0.2).toFixed(1)} m</text></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(process.argv[2]);
    console.log("worst", best, "before", gb, "after", ga);
})();
