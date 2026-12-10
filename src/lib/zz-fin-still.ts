// Probe (never commit): a cutaway of a drawn boulder along a lizard's line, the lizard posed on it, before and after.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
import {readFileSync} from "node:fs";
(async () => {
    const {drawnRockShape, drawnRockPlaces, drawnRockSurfaces} = await import("@/ark-scene/collide/rock-surfaces");
    const {drawnGroundHeight} = await import("@/ark-scene/grounding/drawn-ground");
    const t0 = JSON.parse(readFileSync("/tmp/fintrack-after.json", "utf8"));
    const tb = JSON.parse(readFileSync("/tmp/fintrack-before.json", "utf8"));
    // (Turned about the log's middle so the dragon's line runs along +x: its heading h becomes +x, yaw pi/2.)
    const rot = Math.PI / 2 - t0.h, cr0 = Math.cos(rot), sr0 = Math.sin(rot);
    const R2 = (x: number, z: number): [number, number] => { const dx = x - t0.cx, dz = z - t0.cz; return [t0.cx + dx * cr0 + dz * sr0, t0.cz - dx * sr0 + dz * cr0]; };
    const turnF = (f: number[]) => { const [x, z] = R2(f[0], f[2]); return [x, f[1], z, f[3] + rot, f[4], f[5]]; };
    const t = {...t0, frames: t0.frames.map(turnF)};
    const place = drawnRockPlaces().find((p) => p.id === t.id)!;
    const shape = drawnRockShape(place.shape)!;
    const m = place.m;
    const rock: number[] = [];
    for (let i = 0; i < shape.index.length; i += 3) {
        const v: number[] = [];
        for (let k = 0; k < 3; k++) {
            const q = shape.index[i + k] * 3, x = shape.positions[q], y = shape.positions[q + 1], z = shape.positions[q + 2];
            const [wx, wz] = R2(m[0] * x + m[4] * y + m[8] * z + m[12], m[2] * x + m[6] * y + m[10] * z + m[14]);
            v.push(wx, m[1] * x + m[5] * y + m[9] * z + m[13], wz);
        }
        // (Cut along the lizard's line: the half toward the camera taken away.)
        if (v[2] > t.cz && v[5] > t.cz && v[8] > t.cz) continue;
        rock.push(...v);
    }
    // The cut's own outline: where the lizard's line crosses the drawn rock (`spans`), as a thin band in front.
    const surfaces = drawnRockSurfaces();
    const outline = (R: number): number[] => {
        const out: number[] = [];
        const w = R / 300;
        const pts: Array<[number, number]> = [];
        for (let x = t.cx - 3; x <= t.cx + 3; x += 0.004) { const dx = x - t0.cx; surfaces.spans(t0.cx + dx * cr0, t0.cz + dx * sr0, (id, lo, hi) => { if (id === t.id) { pts.push([x, hi]); if (Number.isFinite(lo)) pts.push([x, lo]); } }); }
        for (const [x, y] of pts) out.push(x - w, y - w, t.cz + 0.002, x + w, y - w, t.cz + 0.002, x + w, y + w, t.cz + 0.002, x - w, y - w, t.cz + 0.002, x + w, y + w, t.cz + 0.002, x - w, y + w, t.cz + 0.002);
        return out;
    };
    const ground: number[] = [];
    const G = 0.1;
    for (let x = t.cx - 4; x < t.cx + 4; x += G) for (let z = t.cz - 2.5; z < t.cz; z += G) {
        const h = (a: number, b: number) => { const dx = a - t0.cx, dz = b - t0.cz; return drawnGroundHeight(t0.cx + dx * cr0 - dz * sr0, t0.cz + dx * sr0 + dz * cr0, 1); };
        ground.push(x, h(x, z), z, x + G, h(x + G, z), z, x + G, h(x + G, z + G), z + G, x, h(x, z), z, x + G, h(x + G, z + G), z + G, x, h(x, z + G), z + G);
    }
    const lizard = (x: number, y: number, z: number, yaw: number, pitch: number, roll: number, S = 1) => {
        const L = 0.19 * S, w = 0.05 * S, h = 0.03 * S;
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
        const R = (lx: number, ly: number, lz: number) => {
            // YXZ: Ry · Rx · Rz.
            const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
            const y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp;
            return [x1 * cy + z2 * sy + x, y2 + y, -x1 * sy + z2 * cy + z];
        };
        const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
            const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((p) => R(p[0], p[1], p[2]));
            const out: number[] = [];
            for (const [a, b, c2, d] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]) out.push(...c[a], ...c[b], ...c[c2], ...c[a], ...c[c2], ...c[d]);
            return out;
        };
        return [...box(-w / 2, w / 2, 0, h, -L / 2, L / 2), ...box(-w / 3, w / 3, 0, h * 0.9, L / 2, L / 2 + L * 0.25), ...box(-w / 6, w / 6, 0, h * 0.4, -L / 2 - L * 0.5, -L / 2)];
    };
    const W = 640, H = 420;
    const render = async (view: {x: number; y: number; R: number}, liz: number[][], title: string, note: string, colour: number[]) => {
        const pitch = (12 * Math.PI) / 180, cp = Math.cos(pitch), sp = Math.sin(pitch), scale = W / (2 * view.R);
        const proj = (x: number, y: number, z: number) => { const dx = x - view.x, dy = y - view.y, dz = z - t.cz; return [W / 2 + dx * scale, H / 2 + 10 - (dy * cp - dz * sp) * scale, -(dz * cp + dy * sp)] as const; };
        const zb = new Float32Array(W * H).fill(Infinity), cb = new Float32Array(W * H * 3);
        for (let i = 0; i < W * H; i++) { cb[i * 3] = 0.62; cb[i * 3 + 1] = 0.74; cb[i * 3 + 2] = 0.86; }
        const L = [0.35, 0.8, 0.5], ll = Math.hypot(...L);
        const raster = (pos: number[], col: (n: number[]) => number[], twoSided = true) => {
            for (let q = 0; q + 8 < pos.length; q += 9) {
                const ux = pos[q + 3] - pos[q], uy = pos[q + 4] - pos[q + 1], uz = pos[q + 5] - pos[q + 2], vx = pos[q + 6] - pos[q], vy = pos[q + 7] - pos[q + 1], vz = pos[q + 8] - pos[q + 2];
                let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
                if (twoSided && n[2] < 0) n = n.map((v) => -v);
                const p = [0, 1, 2].map((k) => proj(pos[q + k * 3], pos[q + k * 3 + 1], pos[q + k * 3 + 2]));
                const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
                const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
                const d = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]); if (Math.abs(d) < 1e-9) continue;
                const c = col(n);
                for (let yy = y0; yy <= y1; yy++) for (let x = x0; x <= x1; x++) {
                    const a = ((p[1][1] - p[2][1]) * (x + 0.5 - p[2][0]) + (p[2][0] - p[1][0]) * (yy + 0.5 - p[2][1])) / d, b = ((p[2][1] - p[0][1]) * (x + 0.5 - p[2][0]) + (p[0][0] - p[2][0]) * (yy + 0.5 - p[2][1])) / d, e = 1 - a - b;
                    if (a < 0 || b < 0 || e < 0) continue; const z = a * p[0][2] + b * p[1][2] + e * p[2][2]; const i = yy * W + x; if (z >= zb[i]) continue; zb[i] = z; cb[i * 3] = c[0]; cb[i * 3 + 1] = c[1]; cb[i * 3 + 2] = c[2];
                }
            }
        };
        const lit = (n: number[]) => 0.35 + 0.65 * Math.abs((n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / ll);
        raster(ground, (n) => { const s = lit(n); return [0.42 * s, 0.55 * s, 0.3 * s]; });
        raster(rock, (n) => { const s = lit(n); return [0.58 * s, 0.56 * s, 0.53 * s]; });
        raster(outline(view.R), () => [1, 0.85, 0.2], false);
        for (const f of liz) raster(lizard(f[0], f[1], f[2], f[3], f[4], f[5], 4), (n) => { const s = 0.55 + 0.45 * lit(n); return colour.map((c) => c * s); }, false);
        const img = Buffer.alloc(W * H * 3); const s8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
        for (let i = 0; i < W * H * 3; i++) img[i] = s8(cb[i]);
        const esc = (s2: string) => s2.replace(/&/g, "&amp;").replace(/</g, "&lt;");
        const label = Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="48" fill="rgba(0,0,0,.6)"/><text x="8" y="19" font-family="Helvetica" font-size="15" fill="#fff">${esc(title)}</text><text x="8" y="39" font-family="Helvetica" font-size="13" fill="#fff">${esc(note)}</text></svg>`);
        return sharp(img, {raw: {width: W, height: H, channels: 3}}).composite([{input: label, top: 0, left: 0}]).png().toBuffer();
    };
    const f = t.frames as number[][];
    const fb = (tb.frames as number[][]).map(turnF);
    const peak = Math.max(...f.map((p) => p[1]));
    const view = {x: t.cx, y: f[0][1] + 0.35, R: 1.6};
    const every = (fr: number[][]) => fr.filter((_, i) => i % 90 === 0);
    const gAt = (vx: number, vz: number) => { const dx = vx - t0.cx, dz = vz - t0.cz; return drawnGroundHeight(t0.cx + dx * cr0 - dz * sr0, t0.cz + dx * sr0 + dz * cr0, 1); };
    const onTop = (fr: number[][]) => fr.reduce((a, p) => (p[1] - gAt(p[0], p[2]) > a[1] - gAt(a[0], a[2]) ? p : a));
    const offB = (() => { const p = onTop(fb); const dx = p[0] - t0.cx; const wx = t0.cx + dx * cr0, wz = t0.cz + dx * sr0; const top = surfaces.top(wx, wz, p[1] + 2)?.y ?? -Infinity; return p[1] - Math.max(top, drawnGroundHeight(wx, wz, 1)); })();
    const fbIn = fb.filter((p) => { const dx = p[0] - t0.cx; let inside = false; surfaces.spans(t0.cx + dx * cr0, t0.cz + dx * sr0, (id, lo, hi) => (inside ||= id === t.id && p[1] < hi - 0.02 && p[1] + 0.4 > lo)); return inside; });
    const climbing = f.filter((p) => Math.abs(Math.abs(p[4]) - Math.PI / 2) < 0.05);
    const side = climbing[Math.floor(climbing.length * 0.3)];
    const wide = {x: t.cx, y: f[0][1] + 1.1, R: 2.0};
    const tiles = [
        await render(wide, fb.filter((_, i) => i % 20 === 0).filter((p) => Math.abs((p[0] - t.cx)) < 1.6), "before: a long-tailed macaque steered across a buttress fin (2.4 m tall), cut along its line", `no collision: it walks straight through it (${fbIn.length} frames inside the fin)`, [0.9, 0.1, 0.05]),
        await render(wide, f.filter((_, i) => i % 25 === 0), "after: the same line (a pose every 0.4 s)", "up its side held to it, over its edge, down the far side", [0.1, 0.75, 0.15]),
        await render({x: fbIn[Math.floor(fbIn.length / 2)][0], y: fbIn[0][1] + 0.3, R: 0.8}, [fbIn[Math.floor(fbIn.length / 2)]], "before, close: inside the fin (yellow: the fin cut along its line)", "its body in the wood", [0.9, 0.1, 0.05]),
        await render({x: side[0] - 0.1, y: side[1] + 0.2, R: 0.8}, [side], "after, close: on the fin's side", `pitch ${(side[4] * 180 / Math.PI).toFixed(0)} deg, belly to the fin, feet on it`, [0.1, 0.75, 0.15]),
    ];
    await sharp({create: {width: W * 2, height: H * 2, channels: 3, background: "#000"}}).composite(tiles.map((b, k) => ({input: b, left: (k % 2) * W, top: Math.floor(k / 2) * H}))).png().toFile(process.argv[2]);
    console.log("ok", fbIn.length, climbing.length);
})();
