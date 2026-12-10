import sharp from "sharp";
import {readFileSync} from "node:fs";
import {townPlan} from "@/ark-scene/islands/town/plan";
(async () => {
    const before = JSON.parse(readFileSync("/tmp/gr-before.json", "utf8")), after = JSON.parse(readFileSync("/tmp/gr-after.json", "utf8"));
    const W = 900, S = 60; const panels: string[] = [];
    for (const [k, i] of [[0, 2], [1, 7]] as const) {
        const b = after[i].box; const ox = k * W / 2;
        const X = (x: number) => ox + W / 4 + (x - b.x) * S, Y = (z: number) => 360 + (z - b.z) * S;
        let svg = `<g>`;
        for (const h of townPlan().buildings) { const a = h.at; if (Math.hypot(a.x - b.x, a.z - b.z) > 20) continue; const c = Math.cos(a.rot), s = Math.sin(a.rot); const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const lx = u * a.w / 2, lz = v * a.d / 2; return `${X(a.x + lx * c - lz * s)},${Y(a.z + lx * s + lz * c)}`; }).join(" "); svg += `<polygon points="${pts}" fill="#b9a88f" stroke="#7d6b55"/>`; }
        const c = Math.cos(b.rot), s = Math.sin(b.rot); const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const lx = u * b.w / 2, lz = v * b.d / 2; return `${X(b.x + lx * c - lz * s)},${Y(b.z + lx * s + lz * c)}`; }).join(" ");
        svg += `<polygon points="${pts}" fill="none" stroke="#d0281e" stroke-width="3" stroke-dasharray="9,6"/>`;
        const line = (p: number[][], col: string) => `<polyline points="${p.map(([x, z]) => `${X(x).toFixed(1)},${Y(z).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="4"/><circle cx="${X(p.at(-1)![0])}" cy="${Y(p.at(-1)![1])}" r="${0.15 * S}" fill="${col}"/>`;
        svg += line(before[i].path, "#d0281e") + line(after[i].path, "#1aa52a") + `</g>`;
        panels.push(svg);
    }
    const full = `<svg width="${W}" height="760" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#dfe8c9"/><clipPath id="l"><rect x="0" y="64" width="${W / 2}" height="700"/></clipPath><clipPath id="r"><rect x="${W / 2}" y="64" width="${W / 2}" height="700"/></clipPath><g clip-path="url(#l)">${panels[0]}</g><g clip-path="url(#r)">${panels[1]}</g><line x1="${W / 2}" y1="64" x2="${W / 2}" y2="760" stroke="#555"/>
<rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/>
<text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">Two back gardens from above (town v3). Red dashed: a garden room's site, nothing drawn (no pets kept in it); brown: houses</text>
<text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">A domestic cat walked across: red = before (stopped by the invisible wall); green = now (walks on through)</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile(process.argv[2]); console.log("ok");
})();
