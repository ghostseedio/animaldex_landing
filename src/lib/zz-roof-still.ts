// Probe (never commit): the drawn roofs round a point, with a pigeon-sized marker where it stands, before and after.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
import {readFileSync} from "node:fs";
const W = 560, H = 400;
(async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const pts = JSON.parse(readFileSync("/tmp/stand-pts.json", "utf8")) as Array<[string, number, number, number]>;
    const before = JSON.parse(readFileSync("/tmp/stand-before-up.json", "utf8"));
    const after = JSON.parse(readFileSync("/tmp/stand-after.json", "utf8"));
    const tiles: Buffer[] = [];
    for (const [name, px, pz, py] of pts.filter((p) => p[0] !== "slope")) {
        const near = townPlan().buildings.filter((b) => Math.hypot(b.at.x - px, b.at.z - pz) < 16);
        const tris: number[] = []; for (const b of near) tris.push(...buildingSolid(b));
        for (const [when, y, note] of [["before (practice)", before[name].practice, before[name].practice === null ? `refused: falls to ${before[name].practiceGround.toFixed(2)} m, into the house` : `stands at ${before[name].practice.toFixed(2)} m: ${((before[name].practice - py) * 100).toFixed(0)} cm over the drawn roof`], ["after (practice = server)", after[name].practice, `stands at ${after[name].practice.toFixed(3)} m: ${((after[name].practice - py) * 100).toFixed(1)} cm off the drawn roof`]] as const) {
            const yaw = name === "valley" ? Number(process.env.VYAW ?? 0.3) : 0.9, pitch = ((name === "valley" ? 58 : 34) * Math.PI) / 180, R = 4.5;
            const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), scale = W / (2 * R);
            const proj = (x: number, yy: number, z: number) => { const dx = x - px, dy = yy - py, dz = z - pz; const rx = dx * cy - dz * sy, rz = dx * sy + dz * cy; return [W / 2 + rx * scale, H / 2 + 20 - (dy * cp - rz * sp) * scale, -(rz * cp + dy * sp)] as const; };
            const zb = new Float32Array(W * H).fill(Infinity), cb = new Float32Array(W * H * 3).fill(0);
            for (let i = 0; i < W * H; i++) { cb[i * 3] = 0.62; cb[i * 3 + 1] = 0.74; cb[i * 3 + 2] = 0.86; }
            const L = [0.4, 0.8, 0.45]; const ll = Math.hypot(...L);
            const raster = (pos: number[], col: (n: number[]) => number[]) => {
                for (let t = 0; t + 8 < pos.length; t += 9) {
                    const ux = pos[t + 3] - pos[t], uy = pos[t + 4] - pos[t + 1], uz = pos[t + 5] - pos[t + 2], vx = pos[t + 6] - pos[t], vy = pos[t + 7] - pos[t + 1], vz = pos[t + 8] - pos[t + 2];
                    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); if (n[1] < 0) n = n.map((q) => -q);
                    const p = [0, 1, 2].map((k) => proj(pos[t + k * 3], pos[t + k * 3 + 1], pos[t + k * 3 + 2]));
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
            raster(tris, (n) => { const s = 0.35 + 0.65 * Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / ll); return [0.55 * s, 0.33 * s, 0.27 * s]; });
            if (y !== null) {
                // A pigeon-sized marker: a 12 cm sphere on its feet, and a pole down to the roof's point (its gap).
                const sph: number[] = []; const r = 0.12, cyy = y + r; const N = 10;
                for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
                    const q = (a: number, b: number) => [px + r * Math.sin(a) * Math.cos(b), cyy + r * Math.cos(a), pz + r * Math.sin(a) * Math.sin(b)];
                    const a0 = (i / N) * Math.PI, a1 = ((i + 1) / N) * Math.PI, b0 = (j / N) * Math.PI, b1 = ((j + 1) / N) * Math.PI;
                    sph.push(...q(a0, b0), ...q(a1, b0), ...q(a1, b1), ...q(a0, b0), ...q(a1, b1), ...q(a0, b1));
                }
                raster(sph, () => (when.startsWith("before") ? [0.9, 0.08, 0.05] : [0.1, 0.75, 0.15]));
            }
            const img = Buffer.alloc(W * H * 3); const sr = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
            for (let i = 0; i < W * H; i++) { img[i * 3] = sr(cb[i * 3]); img[i * 3 + 1] = sr(cb[i * 3 + 1]); img[i * 3 + 2] = sr(cb[i * 3 + 2]); }
            const esc = (s2: string) => s2.replace(/&/g, "&amp;").replace(/</g, "&lt;");
            const label = Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="46" fill="rgba(0,0,0,.6)"/><text x="8" y="18" font-family="Helvetica" font-size="15" fill="#fff">${esc(name)} roof, ${when}</text><text x="8" y="38" font-family="Helvetica" font-size="13" fill="#fff">${esc(note)}</text></svg>`);
            tiles.push(await sharp(img, {raw: {width: W, height: H, channels: 3}}).composite([{input: label, top: 0, left: 0}]).png().toBuffer());
        }
    }
    await sharp({create: {width: W * 2, height: H * Math.ceil(tiles.length / 2), channels: 3, background: "#000"}}).composite(tiles.map((t, k) => ({input: t, left: (k % 2) * W, top: Math.floor(k / 2) * H}))).png().toFile(process.argv[2]);
    console.log("ok", tiles.length);
})();
