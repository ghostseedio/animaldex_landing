import sharp from "sharp";
import {readFileSync} from "node:fs";
(async () => {
    const after = readFileSync("/tmp/xs-after.txt", "utf8").trim().split("\n").map((l) => l.split(" ").map(Number));
    // Before (main at 87527ccf1, same section): the walkers' ground at the coping was the bank's tile sloping into the bed.
    const before: Record<string, number> = {"9.5": 0.6, "16.5": -0.2};
    const W = 900, H = 520, S = 60, x0 = 7, y0 = -1.5;
    const X = (x: number) => 40 + (x - x0) * S, Y = (y: number) => H - 40 - (y - y0) * S * 1.5;
    let svg = "";
    // The drawn walls: the coping (0.55 m) on a stone face down into the water.
    for (const [a, b] of [[9.25, 9.8], [16.2, 16.75]]) svg += `<rect x="${X(a)}" y="${Y(2.78)}" width="${(b - a) * S}" height="${Y(-1.5) - Y(2.78)}" fill="#a49e94" stroke="#6d675e"/>`;
    svg += `<rect x="${X(9.8)}" y="${Y(1.15)}" width="${(16.2 - 9.8) * S}" height="${Y(-0.55) - Y(1.15)}" fill="#3f6f7a" opacity="0.5"/>`;
    const line = (pts: number[][], col: string, dash = "") => `<polyline points="${pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="4" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
    svg += line(after.map(([x, g]) => [x, before[String(x)] ?? g]), "#d0281e", "10,6");
    svg += line(after.map(([x, g]) => [x, g]), "#1aa52a");
    for (const x of [9.5, 16.5]) svg += `<circle cx="${X(x)}" cy="${Y(before[String(x)])}" r="7" fill="#d0281e"/><circle cx="${X(x)}" cy="${Y(2.78)}" r="7" fill="#1aa52a"/>`;
    const full = `<svg width="${W}" height="${H + 64}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#e9e2cf"/><g transform="translate(0,64)">${svg}</g>
<rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/>
<text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">The town canal side on (grey: its drawn walls and coping; blue: the water). Where a walker's feet are, 0.5 m steps:</text>
<text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">red dashed: before, on the coping it stood on the bank's ground under it, up to 3 m inside the wall; green: now, on the coping</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile(process.argv[2]); console.log("ok");
})();
