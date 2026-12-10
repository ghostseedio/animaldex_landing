// Probe (never commit): a body walked in toward each wild shrub stops where? vs where it touches the shrub's drawn core.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {IcosahedronGeometry, Matrix4, Quaternion, Vector3} from "three";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, type AnimalFacts} from "@/ark-control/rules";
const q = (v: number[], p: number) => (v.length ? v.slice().sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))] : NaN);
test("shrubs", {timeout: 3_600_000}, async () => {
    const src = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(src, 1 << 22);
    const {worldDecor} = await import("@/ark-scene/decor");
    const {shrubCore} = await import("@/ark-scene/vegetation");
    const {DECOR_SINK} = await import("@/ark-scene/micro-decor");
    const core = shrubCore();
    // The drawn core's surface points (each ball's 20-faced mesh, its faces sampled), local frame.
    const local: Vector3[] = [];
    for (const b of core) {
        const g = new IcosahedronGeometry(b.r, 0);
        g.scale(1, b.squash, 1);
        g.translate(b.x, b.y, b.z);
        const p = g.getAttribute("position");
        for (let i = 0; i + 2 < p.count; i += 3) {
            const A = new Vector3().fromBufferAttribute(p, i), B = new Vector3().fromBufferAttribute(p, i + 1), C = new Vector3().fromBufferAttribute(p, i + 2);
            for (let u = 0; u <= 6; u++) for (let v = 0; u + v <= 6; v++) local.push(A.clone().multiplyScalar(1 - (u + v) / 6).addScaledVector(B, u / 6).addScaledVector(C, v / 6));
        }
    }
    const items = worldDecor();
    const shrubs = items.map((item, n) => ({item, n})).filter((o) => o.item.kind === "shrub");
    const EVERY = Number(process.env.EVERY ?? 4);
    const out: Record<string, number[]> = {};
    let inside = 0, steps = 0, lines = 0;
    for (const slug of (process.env.SLUGS ?? "red-fox,wild-boar").split(",")) {
        const a = abilitiesOf(slug);
        const facts: AnimalFacts = {id: "p", slug, zone: "grassland" as never, area: null, enclosure: null};
        const gaps: number[] = [];
        for (const {item} of shrubs.filter((_, k) => k % EVERY === 0)) {
            const m = new Matrix4().compose(new Vector3(item.x, item.y - DECOR_SINK, item.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), item.rotation), new Vector3(item.scale, item.scale, item.scale));
            const pts = local.map((v) => v.clone().applyMatrix4(m));
            for (let d = 0; d < 8; d++) {
                const h = (d / 8) * Math.PI * 2 + 0.05;
                const dx = Math.sin(h), dz = Math.cos(h);
                const R = 1.6 * item.scale + a.radius + 0.3;
                let x = item.x - dx * R, z = item.z - dz * R;
                const c0 = t.cell(x, z);
                if (!c0 || c0.depth > 0) continue;
                let y = standingCell(t, x, z, "ground", t.height(x, z)).ground;
                // (A line that starts touching something else is not this shrub's.)
                if ((t.solids?.touching(x, z, y, {radius: a.radius, height: a.height}) ?? []).length) continue;
                lines++;
                // Where the drawn core is first touched along the line: the body's circle over a core point in its band.
                let touch = Infinity;
                for (let s = 0; s <= R; s += 0.01) {
                    const px = item.x - dx * (R - s), pz = item.z - dz * (R - s);
                    const g = t.height(px, pz);
                    if (pts.some((p) => p.y > g + 0.01 && p.y < g + a.height && Math.hypot(p.x - px, p.z - pz) < a.radius)) { touch = s; break; }
                }
                // Where the walkers stop it (the server's rule along the same line, 1 cm a step).
                let stop = R;
                for (let s = 0.01; s <= R; s += 0.01) {
                    const nx = item.x - dx * (R - s), nz = item.z - dz * (R - s);
                    const st = standingCell(t, nx, nz, "ground", y);
                    if (!st.cell || pathVerdict(a, facts, t, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) { stop = s - 0.01; break; }
                    x = nx; z = nz; y = st.ground; steps++;
                    const g = t.height(x, z);
                    if (pts.some((p) => p.y > g + 0.02 && p.y < g + a.height - 0.02 && Math.hypot(p.x - x, p.z - z) < a.radius - 0.02)) inside++;
                }
                if (Number.isFinite(touch)) gaps.push(stop - touch);
            }
        }
        out[slug] = gaps;
        const abs = gaps.map(Math.abs);
        console.log(`${slug}: lines ${gaps.length}, gap (stop − touch) p50 ${q(gaps, 0.5).toFixed(3)} m; |gap| p95 ${q(abs, 0.95).toFixed(3)} max ${q(abs, 1).toFixed(3)} m; stopped short >5 cm ${((100 * gaps.filter((g) => g < -0.05).length) / gaps.length).toFixed(1)}%, into the core >5 cm ${((100 * gaps.filter((g) => g > 0.05).length) / gaps.length).toFixed(1)}%`);
    }
    console.log(`shrubs ${shrubs.length} (every ${EVERY}th), lines ${lines}, steps inside a drawn core ${((100 * inside) / Math.max(steps, 1)).toFixed(1)}% of ${steps}`);
});
