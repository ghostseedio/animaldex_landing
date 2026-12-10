// Probe (never commit): a goat jumps at the town zoo's drawn rocks: what refuses the arc?
import "@/lib/ark-world-v3-first";
import {LazyTerrain, CELL, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {startMover, stepMover, NO_INPUT, type MoveContext} from "@/ark-control/movement";
import {leapAllows} from "@/ark-control/rules";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
const OPEN = launchEnclosures();
const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
const t: any = new LazyTerrain(source, 1 << 21);
const rocks = source.rocks;
const slug = process.argv[2] ?? "mountain-goat";
const a = abilitiesOf(slug);
const c: MoveContext = {a, facts: {id: "p", slug, zone: "mountains", area: null, enclosure: null, pen: null}, terrain: t, sig: null, smooth: true} as any;
let tried = 0;
const tally: Record<string, number> = {};
for (const p of rocks.places as any[]) {
    if (tried >= Number(process.argv[3] ?? 25)) break;
    const cx = p.m[12], cz = p.m[14];
    const g = t.height(cx, cz);
    const top = rocks.top(cx, cz);
    if (!top || top.y - g < 0.4 || top.y - g > 1.0) continue;
    for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const dx = -Math.sin(ang), dz = -Math.cos(ang);
        // its take-off: 1.2 m out from the rock's edge along the line
        let edge = 0;
        for (let d = 0; d < 6; d += 0.05) if (rocks.top(cx - dx * d, cz - dz * d)) edge = d; else if (d > edge + 0.3) break;
        const sx = cx - dx * (edge + 1.0), sz = cz - dz * (edge + 1.0);
        const st = standingCell(t, sx, sz, "ground", t.height(sx, sz));
        if (!st.cell || st.cell.depth > 0 || rocks.top(sx, sz) || Math.abs(st.ground - g) > 0.15) continue;
        tried++;
        let s = startMover({x: sx, y: st.ground, z: sz, yaw: Math.atan2(dx, dz), mode: "ground"}, c);
        let why = "landed", firstBlocked: any = null;
        for (let i = 0; i < 120; i++) {
            const next = stepMover(s, {...NO_INPUT, dirX: dx, dirZ: dz, amount: 1, run: true, jump: i === 0} as any, 1 / 60, c);
            if (next.blocked && next.leaping !== undefined && !firstBlocked && (s.leaping || i === 0)) {
                const px = s.x + dx * 0.15, pz = s.z + dz * 0.15;
                const cell = t.cell(px, pz);
                firstBlocked = {i, by: next.blocked, y: +(s.y - st.ground).toFixed(2), blockedCell: Boolean((cell?.flags ?? 0) & CELL.BLOCKED), allows: leapAllows(a, c.facts as any, cell, s.y, t.height(px, pz)), topAhead: rocks.top(px, pz) ? +(rocks.top(px, pz).y - st.ground).toFixed(2) : null, solids: (t.solids?.near(px, pz, 0.01) ?? []).map((q: any) => `${q.kind}:${q.id}:${q.y1?.toFixed?.(2)}`).slice(0, 4), raster: source.sampler?.blocked?.(px, pz, 0) ?? "?"};
            }
            s = next;
            if (!s.leaping && i > 0) break;
        }
        const onTop = s.y > st.ground + 0.3;
        const key = onTop ? "on top" : firstBlocked ? `refused by ${firstBlocked.by}, cell blocked ${firstBlocked.blockedCell}, leapAllows ${firstBlocked.allows}` : "landed short/beyond";
        tally[key] = (tally[key] ?? 0) + 1;
        if (firstBlocked?.blockedCell) console.log(p.id, `rise ${(top.y - g).toFixed(2)}`, key, JSON.stringify(firstBlocked));
        break;
    }
}
console.log("tried", tried, JSON.stringify(tally, null, 1));
