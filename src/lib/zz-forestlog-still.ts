// Probe (never commit): a bearded dragon steered square across a forest log (logging), before and after; cutaway still.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {ForestSurfaces, forestShapes} = await import("@/ark-control/forest");
    const {RockSurfaces} = await import("@/ark-control/rock-surfaces");
    const {ForestPieces, forestPieces} = await import("@/ark-scene/forestry/forest-pieces");
    const {forestStandTrees} = await import("@/ark-scene/forestry/forest-stand-trees");
    const {loggingsAround} = await import("@/ark-scene/positions/forestry");
    const stands = (await import("@/ark-scene/positions/forest-stands.json")).default as never;
    const {drawnGroundHeight} = await import("@/ark-scene/grounding/drawn-ground");
    const island = await openIsland("wild", {code: "test"});
    const before = new LazyTerrain(island, 1 << 20);
    const after = new LazyTerrain(island, 1 << 20);
    const trees = forestStandTrees(stands);
    const groundOf = (x: number, z: number) => after.height(x, z);
    const pieces = new ForestPieces();
    const layer = new ForestSurfaces(after);
    let pick: {m: number[]; h: number; day: number} | null = null;
    for (let day = 303.05; day < 900 && !pick; day += 0.05) {
        const gs = loggingsAround(stands, 303, day);
        forestPieces(gs, trees, day, groundOf, pieces);
        if (!pieces.logs.n) continue;
        layer.update(gs, trees, day, groundOf, pieces);
        for (let i = 0; i < pieces.logs.n && !pick; i++) {
            const m = Array.from(pieces.logs.m[i].elements);
            const along = Math.atan2(m[0], m[2]);
            const L = Math.hypot(m[0], m[1], m[2]);
            const cx = m[12] + m[0] * 0.5;
            const cz = m[14] + m[2] * 0.5;
            const h = along + Math.PI / 2;
            const dx = Math.sin(h);
            const dz = Math.cos(h);
            let ok = L > 3;
            for (let s = -2.5; s <= 2.5 && ok; s += 0.1) {
                const x = cx + dx * s;
                const z = cz + dz * s;
                const c = after.cell(x, z);
                if (!c || c.depth > 0 || Math.abs(after.height(x + 0.1 * dx, z + 0.1 * dz) - after.height(x, z)) > 0.04) ok = false;
                if (after.solids!.near(x, z, 0.5).length) ok = false;
                let other = false;
                after.rocks!.spans(x, z, (id) => (other ||= id !== `forest:logs:${i}`), after.height(x, z));
                if (other) ok = false;
            }
            if (ok) pick = {m: [...m.slice(0, 12), cx, m[13], cz, m[15]], h, day};
        }
    }
    if (!pick) throw new Error("none");
    const run = (terrain: InstanceType<typeof LazyTerrain>) => {
        const {h} = pick!;
        const cx = pick!.m[12];
        const cz = pick!.m[14];
        const dx = Math.sin(h);
        const dz = Math.cos(h);
        const a = abilitiesOf("central-bearded-dragon");
        const facts = {id: "a", slug: "central-bearded-dragon", zone: "grassland" as const, area: null, enclosure: null};
        const ctx = {a, facts, terrain, sig: null, smooth: true};
        const sx = cx - dx * 2.5;
        const sz = cz - dz * 2.5;
        let s = startMover({x: sx, y: terrain.height(sx, sz), z: sz, yaw: h, mode: "ground"}, ctx);
        const frames: number[][] = [];
        for (let i = 1; i <= 60 * 20; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: false}, 1 / 60, ctx);
            frames.push([s.x, s.y, s.z, s.yaw, s.pitch, s.roll ?? 0]);
            if ((s.x - cx) * dx + (s.z - cz) * dz > 2.4) break;
        }
        return {id: "forest:log", shape: "forest log", cx, cz, h, frames};
    };
    const t0 = run(after);
    layer.clear();
    const tb = run(before);
    console.log("day", pick.day.toFixed(2), "after rise", (Math.max(...t0.frames.map((f) => f[1])) - t0.frames[0][1]).toFixed(3), "before rise", (Math.max(...tb.frames.map((f) => f[1])) - tb.frames[0][1]).toFixed(3));
    // (Turned about the log's middle so the dragon's line runs along +x: its heading h becomes +x, yaw pi/2.)
    const rot = Math.PI / 2 - t0.h, cr0 = Math.cos(rot), sr0 = Math.sin(rot);
    const R2 = (x: number, z: number): [number, number] => { const dx = x - t0.cx, dz = z - t0.cz; return [t0.cx + dx * cr0 + dz * sr0, t0.cz - dx * sr0 + dz * cr0]; };
    const turnF = (f: number[]) => { const [x, z] = R2(f[0], f[2]); return [x, f[1], z, f[3] + rot, f[4], f[5]]; };
    const t = {...t0, frames: t0.frames.map(turnF)};
    const shape = forestShapes().get("forest:log")!;
    const m = (() => { const k = [...pick!.m]; k[12] = pick!.m[12] - pick!.m[0] * 0.5; k[14] = pick!.m[14] - pick!.m[2] * 0.5; return k; })();
    const rock: number[] = [];
    for (let i = 0; i < shape.index.length; i += 3) {
        const v: number[] = [];
        for (let k = 0; k < 3; k++) {
            const q = shape.index[i + k] * 3, x = shape.positions[q], y = shape.positions[q + 1], z = shape.positions[q + 2];
            const [wx, wz] = R2(m[0] * x + m[4] * y + m[8] * z + m[12], m[2] * x + m[6] * y + m[10] * z + m[14]);
            v.push(wx, m[1] * x + m[5] * y + m[9] * z + m[13], wz);
        }
        // (Cut along the lizard's line: the half toward the camera taken away.)
        // (Clipped to a 1 m slice behind the line: the log's quads run its whole length.)
        let poly: number[][] = [[v[0], v[1], v[2]], [v[3], v[4], v[5]], [v[6], v[7], v[8]]];
        for (const [sgn, c] of [[1, t.cz], [-1, t.cz - 1]] as const) {
            const out: number[][] = [];
            for (let k = 0; k < poly.length; k++) {
                const A = poly[k], B = poly[(k + 1) % poly.length];
                const ia = sgn * (A[2] - c) <= 0, ib = sgn * (B[2] - c) <= 0;
                if (ia) out.push(A);
                if (ia !== ib) { const u = (c - A[2]) / (B[2] - A[2]); out.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, c]); }
            }
            poly = out;
        }
        for (let k = 1; k + 1 < poly.length; k++) rock.push(...poly[0], ...poly[k], ...poly[k + 1]);
    }
    // The cut's own outline: where the lizard's line crosses the drawn rock (`spans`), as a thin band in front.
    const surfaces = new RockSurfaces(new Map(forestShapes()), [{id: t.id, shape: "forest:log", m}]);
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
        for (const f of liz) raster(lizard(f[0], f[1], f[2], f[3], f[4], f[5], 2.4), (n) => { const s = 0.55 + 0.45 * lit(n); return colour.map((c) => c * s); }, false);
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
    const onTop = (fr: number[][]) => fr === fb ? fr.reduce((a, p) => (Math.abs(p[0] - t.cx) < Math.abs(a[0] - t.cx) ? p : a)) : fr.reduce((a, p) => (p[1] - gAt(p[0], p[2]) > a[1] - gAt(a[0], a[2]) ? p : a));
    const offB = (() => { const p = onTop(fb); const dx = p[0] - t0.cx; const wx = t0.cx + dx * cr0, wz = t0.cz + dx * sr0; const top = surfaces.top(wx, wz, p[1] + 2)?.y ?? -Infinity; return p[1] - Math.max(top, drawnGroundHeight(wx, wz, 1)); })();
    const tiles = [
        await render(view, every(fb), `before: a bearded dragon steered across a felled tree's log (Ark day ${pick!.day.toFixed(1)}), cut along its line`, `the terrain does not know the log: it walks straight through it`, [0.9, 0.1, 0.05]),
        await render(view, every(f), "after: the same line (a pose every 1.5 s)", `up its side and over the drawn bark, body normal to it (top ${(peak - f[0][1]).toFixed(2)} m)`, [0.1, 0.75, 0.15]),
        await render({x: onTop(fb)[0], y: onTop(fb)[1] - 0.2, R: 0.6}, [onTop(fb)], "before, close: over the log's middle", `${(offB * 100).toFixed(0)} cm from the drawn bark (yellow): inside the log`, [0.9, 0.1, 0.05]),
        await render({x: onTop(f)[0], y: onTop(f)[1] - 0.2, R: 0.6}, [onTop(f)], "after, close: on the log's top", "feet on the drawn bark", [0.1, 0.75, 0.15]),
    ];
    await sharp({create: {width: W * 2, height: H * 2, channels: 3, background: "#000"}}).composite(tiles.map((b, k) => ({input: b, left: (k % 2) * W, top: Math.floor(k / 2) * H}))).png().toFile(process.argv[2]);
    console.log("ok", offB.toFixed(3));
})();
