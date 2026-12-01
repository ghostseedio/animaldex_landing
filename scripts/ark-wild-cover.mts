/**
 * WORLD-LAYOUT (the owner, 2026-12-02: "reduce trees i.e. expand open land"): the wild island's cover types measured
 * from its placed trees, the same probe for v2 and v3. No WebGL: the scenery lists and the manifest's crowns.
 *
 *   ARK_WORLD=v3 npx tsx scripts/ark-wild-cover.mts [map.png]
 *
 * Every tree the island draws (the decor's, the forest fill's, the jungle's) as a disc of its crown (the asset's bounds
 * across, scaled, 0.85 of it). Land on a 4 m grid (over the sea, not fresh water); a cell is under canopy if a crown
 * covers it. By 20 m block of land, its canopy share: jungle (in the jungle band, ≥ 30 %), forest (≥ 40 %), woodland
 * (scattered trees and groves, 10–40 %), open (< 10 %). Prints the land, the canopy share and each type's share.
 */

import sharp from "sharp";

const world = (process.env.ARK_WORLD ?? "v3") as "v2" | "v3";
// (The world before any module builds from it, as the page and src/lib/ark-world-v3-first.ts set it.)
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = world;
const png = process.argv[2] ?? `/tmp/wild-${world}-cover.png`;

const {worldDecor, forestFill} = await import("../src/ark-scene/decor");
const {wildJungle} = await import("../src/ark-scene/islands/wild/jungle");
const {assetTreePlacement} = await import("../src/ark-scene/tree-pick");
const {sampleWildGround} = await import("../src/ark-scene/islands/wild/ground");
const {habitatBandOf} = await import("../src/ark-scene/islands/wild/habitat");
const {WILD_HALF} = await import("../src/ark-scene/islands/wild/frame");
const manifest = (await import("../src/ark-scene/assets-manifest.json", {with: {type: "json"}})).default as unknown as {assets: Record<string, {bounds?: {min: number[]; max: number[]}}>};

type Item = {x: number; z: number; kind: string; scale: number; asset?: string; src?: string};
const items: Item[] = [...(worldDecor() as Item[]).map((d) => ({...d, src: "decor"})), ...(forestFill() as Item[]).map((d) => ({...d, src: "fill"})), ...(wildJungle().trees as Item[]).map((d) => ({...d, src: "jungle"}))];
const crowns: Array<{x: number; z: number; r: number}> = [];
const byBand = new Map<string, {decor: number; fill: number; jungle: number; area: number}>();
for (const item of items) {
    const placed = assetTreePlacement(item as never);
    if (!placed) continue;
    const b = manifest.assets[placed.id]?.bounds;
    const half = b ? Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]), Math.abs(b.min[2]), Math.abs(b.max[2])) : 3;
    crowns.push({x: item.x, z: item.z, r: half * placed.scale * 0.85});
    const band = habitatBandOf(sampleWildGround(item.x, item.z) as never, item.x, item.z) ?? "none";
    const row = byBand.get(band) ?? {decor: 0, fill: 0, jungle: 0, area: 0};
    row[item.src as "decor" | "fill" | "jungle"]++;
    row.area += Math.PI * (half * placed.scale * 0.85) ** 2;
    byBand.set(band, row);
}

const CELL = 4;
const n = Math.floor((WILD_HALF * 2) / CELL);
const land = new Uint8Array(n * n);
const canopy = new Uint8Array(n * n);
const jungle = new Uint8Array(n * n);
const landByBand = new Map<string, number>();
for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
        const x = -WILD_HALF + (i + 0.5) * CELL;
        const z = -WILD_HALF + (j + 0.5) * CELL;
        const s = sampleWildGround(x, z) as {height: number; fresh?: number; freshLevel?: number | null};
        if (s.height <= 0.3 || (s.fresh ?? 0) > 0.5) continue;
        land[j * n + i] = 1;
        const band = habitatBandOf(s as never, x, z) ?? "none";
        if (band === "jungle") jungle[j * n + i] = 1;
        landByBand.set(band, (landByBand.get(band) ?? 0) + 1);
    }
for (const c of crowns) {
    const i0 = Math.max(0, Math.floor((c.x - c.r + WILD_HALF) / CELL));
    const i1 = Math.min(n - 1, Math.floor((c.x + c.r + WILD_HALF) / CELL));
    const j0 = Math.max(0, Math.floor((c.z - c.r + WILD_HALF) / CELL));
    const j1 = Math.min(n - 1, Math.floor((c.z + c.r + WILD_HALF) / CELL));
    for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
            const x = -WILD_HALF + (i + 0.5) * CELL;
            const z = -WILD_HALF + (j + 0.5) * CELL;
            if ((x - c.x) ** 2 + (z - c.z) ** 2 <= c.r * c.r) canopy[j * n + i] = 1;
        }
}
const B = 5;
const counts = {jungle: 0, forest: 0, woodland: 0, open: 0};
const image = Buffer.alloc(n * n * 3, 0);
let landCells = 0;
let canopyCells = 0;
for (let bj = 0; bj < n; bj += B)
    for (let bi = 0; bi < n; bi += B) {
        let l = 0;
        let c = 0;
        let jg = 0;
        for (let j = bj; j < Math.min(bj + B, n); j++)
            for (let i = bi; i < Math.min(bi + B, n); i++) {
                const k = j * n + i;
                if (!land[k]) continue;
                l++;
                c += canopy[k];
                jg += jungle[k];
            }
        if (!l) continue;
        landCells += l;
        canopyCells += c;
        const f = c / l;
        const type = jg > l / 2 && f >= 0.3 ? "jungle" : f >= 0.4 ? "forest" : f >= 0.1 ? "woodland" : "open";
        counts[type] += l;
        const colour = {jungle: [20, 110, 40], forest: [40, 80, 50], woodland: [120, 150, 70], open: [215, 200, 140]}[type];
        for (let j = bj; j < Math.min(bj + B, n); j++)
            for (let i = bi; i < Math.min(bi + B, n); i++) {
                const k = j * n + i;
                const px = land[k] ? (canopy[k] ? colour.map((v) => v * 0.7) : colour) : [30, 60, 110];
                image[k * 3] = px[0];
                image[k * 3 + 1] = px[1];
                image[k * 3 + 2] = px[2];
            }
    }
await sharp(image, {raw: {width: n, height: n, channels: 3}}).resize(n * 2, n * 2, {kernel: "nearest"}).png().toFile(png);
const pct = (v: number) => `${((100 * v) / landCells).toFixed(1)} %`;
if (process.env.BANDS) for (const [band, l] of [...landByBand].sort((a, b) => b[1] - a[1])) {
    const row = byBand.get(band);
    console.log(`${band.padEnd(14)} land ${((l * CELL * CELL) / 1e4).toFixed(2)} ha  trees decor ${row?.decor ?? 0} fill ${row?.fill ?? 0} jungle ${row?.jungle ?? 0}  crown/land ${(((row?.area ?? 0) / (l * CELL * CELL)) * 100).toFixed(0)} %`);
}
console.log(JSON.stringify({world, landHa: +((landCells * CELL * CELL) / 1e4).toFixed(2), trees: crowns.length, canopy: pct(canopyCells), open: pct(counts.open), woodland: pct(counts.woodland), forest: pct(counts.forest), jungle: pct(counts.jungle), map: png}));
