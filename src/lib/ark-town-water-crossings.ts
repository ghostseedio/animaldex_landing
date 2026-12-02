/**
 * Every road over water in the town, checked as drawn (the owner, 2026-12-02: "fix this broken bridge by the dock"; the
 * coordinator: "a test that every bridge's deck spans its water and matches its road", on both layouts). Shared by
 * `ark-town-water-crossings.test.ts` (today's town) and `ark-town-water-crossings-v3.test.ts` (the v3 town).
 *
 * - No street's line runs through a pond, the millpond, the fountain or the harbour's basin.
 * - Every street over the canal crosses on a bridge or a culvert, never on neither:
 *   a bridge's deck carries the whole street (its band is the street's width plus its pavements), its arch springs from
 *   the canal walls' faces, its deck holds the bank's level over the walls and their coping and comes down without a
 *   step, the road's surface is over the coping;
 *   a culvert's street has no canal wall, coping or water drawn on it, and a headwall with its parapet along the
 *   street's edge, coping to coping, on each side the canal's open water meets it.
 * - No lock gate, nor its balance beam, stands on a street or a bridge.
 */
import {bridgeAt, bridgeHeight, canalBridges, canalCulverts, PARAPET} from "@/ark-scene/islands/town/canal-bridges";
import {inBox, inPoly, type Poly} from "@/ark-scene/islands/town/geom";
import {CANAL, CANAL_WIDTH, HARBOUR_BASIN, MILLPOND, TOWN_LEVEL, townPlan, type Street} from "@/ark-scene/islands/town/plan";
import {CANAL_COPING_TOP, CANAL_WALL_FACE, canalWaterLines, canalWallLines, LOCK_BEAM_REACH, lockGatePairs} from "@/ark-scene/islands/town/render/scenery";

const ROAD_TOP = 0.06;

function distanceTo(line: Poly, x: number, z: number): number {
    let best = Infinity;
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const ex = b.x - a.x;
        const ez = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
        best = Math.min(best, Math.hypot(x - a.x - ex * t, z - a.z - ez * t));
    }
    return best;
}

/** Points along a polyline at `offset` to its left, every `step` m. */
function along(line: Poly, offset: number, step = 0.25): Array<{x: number; z: number}> {
    const out: Array<{x: number; z: number}> = [];
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        if (l < 1e-6) continue;
        const nx = -(b.z - a.z) / l;
        const nz = (b.x - a.x) / l;
        const n = Math.max(1, Math.ceil(l / step));
        for (let k = 0; k <= n; k++) out.push({x: a.x + ((b.x - a.x) * k) / n + nx * offset, z: a.z + ((b.z - a.z) * k) / n + nz * offset});
    }
    return out;
}

const band = (s: Street) => s.width / 2 + s.pavement;

/** Every problem found (empty: every crossing is a bridge or a culvert that fits its road and its water). */
export function waterCrossingProblems(): {problems: string[]; bridges: number; culverts: number; lockPairs: number} {
    const plan = townPlan();
    const problems: string[] = [];
    const streets = plan.streets.filter((s) => s.kind !== "towpath");
    // Other water: no street's line through it.
    for (const s of streets) {
        for (const p of along(s.line, 0, 0.5)) {
            for (const w of plan.waters) if (w.kind !== "harbour" && inPoly(w.poly, p.x, p.z)) problems.push(`${s.id} runs through ${w.id} at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
            if (inBox(HARBOUR_BASIN, p.x, p.z)) problems.push(`${s.id} runs through the harbour's basin at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
            if (((p.x - MILLPOND.x) / MILLPOND.rx) ** 2 + ((p.z - MILLPOND.z) / MILLPOND.rz) ** 2 < 1) problems.push(`${s.id} runs through the millpond`);
        }
    }
    // The canal: each crossing a bridge or a culvert.
    const bridges = canalBridges();
    const culverts = canalCulverts();
    for (const s of streets) {
        const crosses = along(s.line, 0, 0.25).some((p) => distanceTo(CANAL, p.x, p.z) < CANAL_WIDTH / 2);
        const isBridge = bridges.some((b) => b.street === s.id);
        const isCulvert = culverts.some((c) => c.street === s.id);
        if (crosses && !isBridge && !isCulvert) problems.push(`${s.id} crosses the canal on neither a bridge nor a culvert`);
        if (isBridge && isCulvert) problems.push(`${s.id} is both a bridge and a culvert`);
    }
    for (const b of bridges) {
        const s = plan.streets.find((t) => t.id === b.street)!;
        if (Math.abs(b.band - band(s)) > 1e-6) problems.push(`${b.street}'s bridge carries ${(2 * b.band).toFixed(2)} m, its street ${(2 * band(s)).toFixed(2)} m`);
        // The deck's line across the canal: the arch's springings at the walls' faces, the bank's level over the coping.
        const faceV = (offset: number) => {
            // Where the street's line meets the canal wall's line at `offset` (m along the street from the crossing).
            let best = Infinity;
            for (const p of along(CANAL, offset, 0.05)) {
                const ox = p.x - b.x;
                const oz = p.z - b.z;
                const u = -ox * b.dz + oz * b.dx;
                if (Math.abs(u) < 0.06) best = Math.min(best, Math.abs(ox * b.dx + oz * b.dz));
            }
            return best;
        };
        for (const side of [-1, 1]) {
            const face = faceV(side * CANAL_WALL_FACE);
            const copingOut = faceV(side * (CANAL_WALL_FACE + 0.55 + 0.15));
            if (b.spanHalf + 0.05 < face) problems.push(`${b.street}'s arch (half span ${b.spanHalf.toFixed(2)}) falls short of the canal wall's face at ${face.toFixed(2)}`);
            if (b.bankHalf + 0.05 < copingOut) problems.push(`${b.street}'s deck leaves the bank's level at ${b.bankHalf.toFixed(2)}, before the coping's outer edge at ${copingOut.toFixed(2)}`);
        }
        if (b.reach <= b.bankHalf + 1) problems.push(`${b.street}'s hump has no room to come down (${b.reach} m against ${b.bankHalf.toFixed(2)})`);
        // Along the deck, across its band: no step, and the road over the canal's coping wherever the coping is under it.
        for (const u of [-b.band + 0.1, 0, b.band - 0.1]) {
            let last: number | null = null;
            for (let v = -b.reach + 0.05; v < b.reach; v += 0.25) {
                const x = b.x + b.dx * v - b.dz * u;
                const z = b.z + b.dz * v + b.dx * u;
                const h = bridgeHeight(x, z, () => TOWN_LEVEL);
                if (h === null) {
                    problems.push(`${b.street}'s deck is missing at u ${u.toFixed(2)}, v ${v.toFixed(2)}`);
                    break;
                }
                if (last !== null && Math.abs(h - last) > 0.08) problems.push(`${b.street}'s deck steps ${(h - last).toFixed(2)} m at v ${v.toFixed(2)}`);
                last = h;
                const d = distanceTo(CANAL, x, z);
                if (d > CANAL_WALL_FACE - 0.01 && d < CANAL_WALL_FACE + 0.56 && h + ROAD_TOP < CANAL_COPING_TOP) problems.push(`${b.street}: the canal's coping stands through the road at (${x.toFixed(1)}, ${z.toFixed(1)})`);
            }
        }
    }
    for (const c of culverts) {
        const s = plan.streets.find((t) => t.id === c.street)!;
        const local = (x: number, z: number) => ({u: -(x - c.x) * c.dz + (z - c.z) * c.dx, v: (x - c.x) * c.dx + (z - c.z) * c.dz});
        const onIt = (x: number, z: number) => {
            const {u, v} = local(x, z);
            return Math.abs(u) < band(s) && Math.abs(v) < CANAL_WIDTH + 6;
        };
        for (const side of [-1, 1] as const) {
            for (const line of canalWallLines(CANAL, side)) {
                for (const offset of [CANAL_WALL_FACE, CANAL_WALL_FACE + 0.55]) {
                    const hit = along(line, side * offset).find((p) => onIt(p.x, p.z));
                    if (hit) problems.push(`${c.street}: a canal wall is drawn across it at (${hit.x.toFixed(1)}, ${hit.z.toFixed(1)})`);
                }
            }
        }
        for (const line of canalWaterLines()) {
            for (const offset of [-CANAL_WIDTH / 2, 0, CANAL_WIDTH / 2]) {
                const hit = along(line, offset).find((p) => onIt(p.x, p.z));
                if (hit) problems.push(`${c.street}: the canal's water is drawn on it at (${hit.x.toFixed(1)}, ${hit.z.toFixed(1)})`);
            }
        }
        // Each side the drawn water comes up to: a headwall there, outside the street's band, spanning wall to wall.
        for (const line of canalWaterLines()) {
            for (const end of [line[0], line[line.length - 1]]) {
                const {u, v} = local(end.x, end.z);
                if (Math.abs(v) > CANAL_WIDTH + 6 || Math.abs(u) > band(s) + 3) continue;
                const side = Math.sign(u) as 1 | -1;
                const head = c.heads.find((h) => h.side === side);
                if (!head) {
                    problems.push(`${c.street}: the canal's water ends at its ${side > 0 ? "left" : "right"} edge with no headwall`);
                    continue;
                }
                const a = local(head.ax, head.az);
                const e = local(head.bx, head.bz);
                if (Math.min(Math.abs(a.u), Math.abs(e.u)) < band(s) - 1e-6) problems.push(`${c.street}: its headwall stands on the street`);
                if (Math.abs(a.u - e.u) > 0.01) problems.push(`${c.street}: its headwall is not straight along the street`);
                const lo = Math.min(a.v, e.v);
                const hi = Math.max(a.v, e.v);
                for (const offset of [-(CANAL_WALL_FACE + 0.55), CANAL_WALL_FACE + 0.55]) {
                    const meet = along(CANAL, offset, 0.05).filter((p) => Math.abs(local(p.x, p.z).u - a.u) < 0.1).map((p) => local(p.x, p.z).v);
                    for (const m of meet) if (m < lo - 1e-6 || m > hi + 1e-6) problems.push(`${c.street}: its headwall (${lo.toFixed(2)}…${hi.toFixed(2)}) stops short of the coping at ${m.toFixed(2)}`);
                }
            }
        }
    }
    // The lock: no gate leaf nor beam on a street or a bridge.
    const pairs = lockGatePairs(plan);
    for (const p of pairs) {
        for (let k = -LOCK_BEAM_REACH; k <= LOCK_BEAM_REACH + 1e-6; k += 0.25) {
            const x = p.cx + p.nx * k;
            const z = p.cz + p.nz * k;
            for (const s of streets) if (distanceTo(s.line, x, z) < band(s) + PARAPET.thick) problems.push(`the lock's ${p.end > 0 ? "lower" : "upper"} gates reach onto ${s.id} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
            if (bridgeAt(x, z)) problems.push(`the lock's gates reach onto a bridge at (${x.toFixed(1)}, ${z.toFixed(1)})`);
        }
    }
    return {problems: Array.from(new Set(problems)), bridges: bridges.length, culverts: culverts.length, lockPairs: pairs.length};
}
