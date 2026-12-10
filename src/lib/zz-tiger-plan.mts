// Probe (never commit): plan view of a flared foot and a steered tiger's eight pushes, before | after.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
import {readFileSync} from "node:fs";
import {flareDistance, flareReach} from "@/ark-control/trunk-flare";
const before = JSON.parse(readFileSync("/tmp/tigertrack-before.json", "utf8"));
const after = JSON.parse(readFileSync("/tmp/tigertrack-after.json", "utf8"));
const W = 520, PAD = 40;
const panels: string[] = [];
const panel = (t: any, label: string, ox: number, oy: number) => {
    const f = t.f;
    const R = flareReach(f) + 4.5;
    const S = (W - 2 * PAD) / (2 * R);
    const px = (x: number) => ox + PAD + (x - (f.x - R)) * S;
    const pz = (z: number) => oy + PAD + (z - (f.z - R)) * S;
    let out = `<rect x="${ox}" y="${oy}" width="${W}" height="${W}" fill="#dfe8d0"/>`;
    // The drawn wood at 10 cm up (dark) and its outline at the ground (light): cells on a 4 cm grid.
    const step = 0.05;
    for (let x = f.x - R; x < f.x + R; x += step) for (let z = f.z - R; z < f.z + R; z += step) {
        const d0 = flareDistance(f, x, z, f.y - 1);
        if (d0 > 0) continue;
        const d1 = flareDistance(f, x, z, f.y + 0.3);
        out += `<rect x="${px(x).toFixed(1)}" y="${pz(z).toFixed(1)}" width="${(step * S + 0.6).toFixed(1)}" height="${(step * S + 0.6).toFixed(1)}" fill="${d1 <= 0 ? "#5b4632" : "#a88f6c"}"/>`;
    }
    for (const r of t.runs) {
        const pts = r.path.map((p: number[]) => `${px(p[0]).toFixed(1)},${pz(p[2]).toFixed(1)}`).join(" ");
        const end = r.path[r.path.length - 1];
        const deep = r.deepest > 0.03;
        out += `<polyline points="${pts}" fill="none" stroke="${deep ? "#d0201b" : "#e07b00"}" stroke-width="2"/>`;
        out += `<circle cx="${px(end[0]).toFixed(1)}" cy="${pz(end[2]).toFixed(1)}" r="${(t.radius * S).toFixed(1)}" fill="${deep ? "#d0201b" : "#e07b00"}" fill-opacity="0.75" stroke="#000" stroke-width="1"/>`;
    }
    const worst = Math.max(...t.runs.map((r: any) => r.deepest));
    out += `<text x="${ox + 12}" y="${oy + 24}" font-family="Helvetica" font-size="17" font-weight="bold" fill="#111">${label}: ${f.asset}, deepest ${worst > 0 ? (worst * 100).toFixed(0) + " cm into the wood" : "none (" + (-worst * 100).toFixed(0) + " cm clear)"}</text>`;
    out += `<text x="${ox + 12}" y="${oy + W - 12}" font-family="Helvetica" font-size="13" fill="#333">dark: drawn wood 0.3 m up · light: its foot at the ground · orange: steered tiger (body disc), red: into the wood</text>`;
    return out;
};
const rows = before.length;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * W + 10}" height="${rows * (W + 10)}"><rect width="100%" height="100%" fill="#fff"/>`;
before.forEach((t: any, i: number) => {
    svg += panel(t, "BEFORE", 0, i * (W + 10));
    svg += panel(after[i], "AFTER", W + 10, i * (W + 10));
});
svg += "</svg>";
await sharp(Buffer.from(svg)).png().toFile("/tmp/tiger-flare-pair.png");
console.log("wrote /tmp/tiger-flare-pair.png");
