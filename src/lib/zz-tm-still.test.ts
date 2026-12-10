import "@/lib/ark-world-v3-first";
import test from "node:test";
import sharp from "sharp";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {moundTop, savannaMounds} from "@/ark-scene/mounds";
test("still", {timeout: 600_000}, async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
    const ms = savannaMounds();
    const pick = [ms.map((m, k) => ({m, k})).sort((a, b) => moundTop(b.m) - moundTop(a.m))[0], ms.map((m, k) => ({m, k})).find((e) => e.m.form === "slumped")!];
    const W = 1100, H = 380; let svg = "";
    pick.forEach(({m, k}, i) => {
        const ox = 30 + i * 550, S = 90, base = H - 60;
        const g0 = m.y;
        const X = (u: number) => ox + (u + 2.8) * S, Y = (y: number) => base - (y - g0) * S;
        const ground: number[][] = [], now: number[][] = [];
        for (let u = -2.8; u <= 2.8; u += 0.05) { const x = m.x + u, z = m.z; const g = t.height(x, z); ground.push([u, g]); const r = t.rocks?.top(x, z, g0 + 6); now.push([u, r && r.y > g ? r.y : g]); }
        const line = (p: number[][], col: string, dash = "") => `<polyline points="${p.map(([u, y]) => `${X(u).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="4" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
        svg += `<polygon points="${now.map(([u, y]) => `${X(u).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")} ${X(2.8)},${Y(g0 - 0.3)} ${X(-2.8)},${Y(g0 - 0.3)}" fill="#b5764c" opacity="0.55"/>`;
        svg += line(ground, "#d0281e", "10,6") + line(now, "#1aa52a");
        svg += `<text x="${ox}" y="${base + 40}" font-family="Helvetica" font-size="15">mound:${k} (${m.form}, drawn ${moundTop(m).toFixed(1)} m), west to east through its middle</text>`;
    });
    const full = `<svg width="${W}" height="${H + 64}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#efe9da"/><g transform="translate(0,64)">${svg}</g><rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/><text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">Two of the savanna's old termite mounds side on. Brown: the mound as drawn (its mesh, as the walkers now have it).</text><text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">Red dashed: where a walker stood before (the ground: it walked through the mound); green: now, on and round the mound as drawn</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile("/Users/lennybeadle/AnimalDex-work/surfaces/probe/stills/collision-dec4/7-termite-mound-before-after.png");
});
