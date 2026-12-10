// Probe (never commit): renders the drawn mesh round each zoo waterhole (solid + decal + water), oblique, to a PNG.
import sharp from "sharp";
const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
const out = process.argv[2];
const W = 520, H = 380;
(async () => {
    const {zooLayout, zooSpotsOf} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const zh = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {dressPaddock, zooFloor, FLOOR_LIFT} = zh;
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const tiles: Buffer[] = [];
    for (const e of zooLayout(OPEN, townPlan()).enclosures) {
        if (e.shared) continue;
        const water = new Geo(), solid = new Geo(), decal = new Geo(), cover = new Geo();
        const plot = dressPaddock(e as never, zooSpotsOf(e), solid, water, townHeight, cover, decal);
        if (!plot || !plot.waters.length) continue;
        for (const w of plot.waters) {
            const mid = plot.p(w.lx, w.lz, 0);
            const R = Math.max(...w.edges) + 2.6;
            // Camera: looking down 38° from the south-west, orthographic, 1 px = 2R/W m across.
            const yaw = 0.7, pitch = (38 * Math.PI) / 180;
            const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
            const scale = W / (2 * R);
            const proj = (x: number, y: number, z: number) => {
                const dx = x - mid[0], dy = y - mid[1], dz = z - mid[2];
                const rx = dx * cy - dz * sy, rz = dx * sy + dz * cy; // right, forward
                const u = rx, v = dy * cp - rz * sp, depth = -(rz * cp + dy * sp); // depth: larger = farther
                return [W / 2 + u * scale, H / 2 - v * scale * 1.0, depth] as const;
            };
            const zS = new Float32Array(W * H).fill(Infinity), cS = new Float32Array(W * H * 3);
            const zW = new Float32Array(W * H).fill(Infinity), cW = new Float32Array(W * H * 3);
            const raster = (pos: number[], col: number[], zb: Float32Array, cb: Float32Array) => {
                for (let t = 0; t < pos.length; t += 9) {
                    let near = false;
                    for (let k = 0; k < 3; k++) if (Math.hypot(pos[t + k * 3] - mid[0], pos[t + k * 3 + 2] - mid[2]) < R * 1.6) near = true;
                    if (!near) continue;
                    const p = [0, 1, 2].map((k) => proj(pos[t + k * 3], pos[t + k * 3 + 1], pos[t + k * 3 + 2]));
                    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
                    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
                    const d = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]);
                    if (Math.abs(d) < 1e-9) continue;
                    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                        const px = x + 0.5, py = y + 0.5;
                        const a = ((p[1][1] - p[2][1]) * (px - p[2][0]) + (p[2][0] - p[1][0]) * (py - p[2][1])) / d;
                        const b = ((p[2][1] - p[0][1]) * (px - p[2][0]) + (p[0][0] - p[2][0]) * (py - p[2][1])) / d;
                        const c = 1 - a - b;
                        if (a < 0 || b < 0 || c < 0) continue;
                        const z = a * p[0][2] + b * p[1][2] + c * p[2][2];
                        const i = y * W + x;
                        if (z >= zb[i]) continue;
                        zb[i] = z;
                        for (let k = 0; k < 3; k++) cb[i * 3 + k] = a * col[t + k] + b * col[t + 3 + k] + c * col[t + 6 + k];
                    }
                }
            };
            // The town's ground (townHeight) under everything, and the enclosure's floor as `scenery.ts` drapes it (cut out of
            // the waterholes where this tree does so).
            const lin = (h: string) => { const n = parseInt(h.slice(1), 16); const f = (v: number) => Math.pow(v / 255, 2.2); return [f(n >> 16), f((n >> 8) & 255), f(n & 255)]; };
            const fp: number[] = [], fcol: number[] = [];
            const G = 0.25, N = Math.ceil((R * 1.6) / G), gc = lin("#5d5a48");
            for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
                const q = (a: number, b: number) => { const x = mid[0] + a * G, z = mid[2] + b * G; return [x, townHeight(x, z), z]; };
                const A = q(i, j), B = q(i + 1, j), C = q(i + 1, j + 1), D = q(i, j + 1);
                fp.push(...A, ...B, ...C, ...A, ...C, ...D);
                for (let k = 0; k < 6; k++) fcol.push(...gc);
            }
            raster(fp, fcol, zS, cS);
            const fl = zooFloor(e.type);
            if (fl) {
                const s = e.slot.at, drape = new Geo();
                drape.drape({x: s.x, y: 0, z: s.z, rot: s.rot}, s.w - 0.4, s.d - 0.4, townHeight, FLOOR_LIFT, () => lin(fl.colour) as never, 2);
                const keep = (zh as any).waterKeep?.(s, plot.waters);
                if (keep) (zh as any).clipSheet(drape, 0, keep);
                raster(drape.pos, drape.col, zS, cS);
            }
            raster(solid.pos, solid.col, zS, cS);
            raster(decal.pos, decal.col, zS, cS);
            if (!process.env.NOWATER) raster(water.pos, water.col, zW, cW);
            const img = Buffer.alloc(W * H * 3);
            const srgb = (v: number) => Math.round(255 * Math.min(1, Math.max(0, Math.pow(Math.max(v, 0), 1 / 2.2))));
            for (let i = 0; i < W * H; i++) {
                let r = cS[i * 3], g = cS[i * 3 + 1], b = cS[i * 3 + 2];
                if (zS[i] === Infinity) { r = 0.6; g = 0.7; b = 0.8; }
                if (zW[i] < zS[i]) {
                    // Through the water: its colour by the length of the ray in it (m), the bed fading under it.
                    const len = (zS[i] === Infinity ? 1 : zS[i] - zW[i]);
                    const a = Math.min(0.9, 0.1 + 0.8 * (1 - Math.exp(-len * 3)));
                    r = r * (1 - a) + cW[i * 3] * a; g = g * (1 - a) + cW[i * 3 + 1] * a; b = b * (1 - a) + cW[i * 3 + 2] * a;
                }
                img[i * 3] = srgb(r); img[i * 3 + 1] = srgb(g); img[i * 3 + 2] = srgb(b);
            }
            const label = Buffer.from(`<svg width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="26" fill="rgba(0,0,0,.55)"/><text x="8" y="18" font-family="Helvetica" font-size="15" fill="#fff">${process.argv[3] ?? ""} ${e.id} pond ${plot.waters.indexOf(w)}${process.env.NOWATER ? " (water hidden)" : ""}</text></svg>`);
            tiles.push(await sharp(img, {raw: {width: W, height: H, channels: 3}}).composite([{input: label, top: 0, left: 0}]).png().toBuffer());
        }
    }
    const cols = 2, rows = Math.ceil(tiles.length / cols);
    await sharp({create: {width: W * cols, height: H * rows, channels: 3, background: "#000"}}).composite(tiles.map((t, k) => ({input: t, left: (k % cols) * W, top: Math.floor(k / cols) * H}))).png().toFile(out);
    console.log("tiles", tiles.length, out);
})();
