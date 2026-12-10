import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {lfPlaces as colPlaces, lfSurfaces} from "@/lib/zz-lfplaces";

const SLUGS = (process.env.SLUGS ?? "black-headed-ibis,red-fox,common-wall-lizard,long-tailed-macaque").split(",");
const HEADS = Number(process.env.HEADS ?? 16);
const STEP = 0.04;
const q = (v: number[], p: number) => { if (!v.length) return NaN; const s = v.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

test("landforms probe", {timeout: 3_600_000}, async () => {
  const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
  const truth = await lfSurfaces();
  const places = colPlaces();
  console.log("columns", places.length);
  // Flyers landing on the tops: the ground a landing finds over 24 points of each top, against the drawn top.
  {
    const err: number[] = [];
    const byKind: Record<string, number[]> = {};
    for (const p of places) {
      const cx = p.m[12], cz = p.m[14];
      for (let k = 0; k < 24; k++) {
        const a = k * 2.4, d = (k / 24) * 0.45 * p.r;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const top = truth.top(x, z);
        if (!top) continue;
        const want = Math.max(top.y, server.height(x, z), server.rocks?.top(x, z, top.y + 0.3)?.y ?? -Infinity);
        if (want > top.y + 0.05 && process.env.SKIP_BURIED) continue;
        const st = standingCell(server, x, z, "ground", want + 0.3);
        const e = Math.abs(st.ground - want);
        err.push(e); (byKind[p.asset] ??= []).push(e);
      }
    }
    console.log(`landing on tops: points ${err.length} | off the drawn top >5 cm ${err.filter((e) => e > 0.05).length} | p50 ${(q(err, 0.5) * 100).toFixed(0)} cm p95 ${(q(err, 0.95) * 100).toFixed(0)} cm max ${(Math.max(...err) * 100).toFixed(0)} cm`);
    for (const [k, v] of Object.entries(byKind).sort()) console.log(`   ${k.padEnd(7)} p95 ${(q(v, 0.95) * 100).toFixed(0)} cm max ${(Math.max(...v) * 100).toFixed(0)} cm`);
  }
  for (const slug of SLUGS) {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: "p", slug, zone: "grassland" as never, area: null, enclosure: null};
    let steps = 0, inRock = 0, lines = 0, through = 0, stopped = 0, air = 0, onIt = 0;
    const depth: number[] = [], over: number[] = [];
    const dbg: string[] = [], dbgA: string[] = [];
    let skipped = 0;
    const per: Record<string, {steps: number; air: number; inr: number; over: number[]}> = {};
    for (const p of places) {
      const cx = p.m[12], cz = p.m[14];
      for (let k = 0; k < HEADS; k++) {
        lines++;
        const ang = (k / HEADS) * Math.PI * 2 + 0.11;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        const L = 1.6 * p.r + 1;
        let x = cx + dx * L, z = cz + dz * L;
        let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
        let crossed = false, wasIn = false;
        let startIn = false;
        truth.spans(x, z, (_id, lo, hi) => { if (y < hi - 0.02 && y + 0.05 > lo) startIn = true; }, server.height(x, z));
        if (startIn) { lines--; skipped++; continue; }
        for (let s = STEP; s < L; s += STEP) {
          const nx = cx + dx * (L - s), nz = cz + dz * (L - s);
          const st = standingCell(server, nx, nz, "ground", rockStepOnto(a, server, nx, nz, y) ?? y);
          if (!st.cell || pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) { stopped++; break; }
          x = nx; z = nz; y = st.ground;
          steps++;
          const pa = (per[p.asset] ??= {steps: 0, air: 0, inr: 0, over: []});
          pa.steps++;
          let deep = 0;
          truth.spans(x, z, (_id, lo, hi) => { if (y < hi - 0.02 && y + Math.max(a.height, 0.02) > lo + 0.02) deep = Math.max(deep, Math.min(hi - y, y + a.height - lo)); }, server.height(x, z));
          if (deep > 0 && process.env.DBG && dbg.length < 12 && !wasIn) dbg.push(`IN ${p.id} at ${x.toFixed(2)},${z.toFixed(2)} y ${y.toFixed(2)} g ${server.height(x, z).toFixed(2)} cell ${JSON.stringify({w: st.cell?.depth, f: st.cell?.flags, on: st.cell?.onRock})} reach ${truth.reach(x, z, y + 0.03, y + 0.03, -Infinity, server.height(x, z))?.y.toFixed(2)} top ${truth.top(x, z)?.y.toFixed(2)} s ${s.toFixed(2)}`);
          if (deep > 0) pa.inr++;
          if (deep > 0) { inRock++; depth.push(deep); if (!wasIn) crossed = true; wasIn = true; } else wasIn = false;
          // (Mid air: over the drawn surface under its feet, or the ground, by more than 5 cm.)
          const g = server.height(x, z);
          const under = Math.max(truth.reach(x, z, y + 0.03, y + 0.03, g + 0.005, g)?.y ?? g, server.rocks?.reach(x, z, y + 0.03, y + 0.03, g + 0.005, g)?.y ?? g);
          if (under > g + 0.05) onIt++;
          if (y - Math.max(under, g) > 0.05 && process.env.DBG && dbgA.length < 6) dbgA.push(`AIR ${p.id} at ${x.toFixed(2)},${z.toFixed(2)} y ${y.toFixed(2)} g ${g.toFixed(2)} under ${under.toFixed(2)} depth ${st.cell?.depth}`);
          if (y - Math.max(under, g) > 0.05) { pa.air++; pa.over.push(y - Math.max(under, g)); }
          if (y - Math.max(under, g) > 0.05) { air++; over.push(y - Math.max(under, g)); }
        }
        if (crossed) through++;
      }
    }
    if (process.env.PER) for (const [k, v] of Object.entries(per).sort()) console.log(`   ${slug} ${k.padEnd(16)} steps ${v.steps} | mid air ${(100 * v.air / v.steps).toFixed(1)}% p95 ${(q(v.over, 0.95) * 100).toFixed(0)} cm max ${(Math.max(0, ...v.over) * 100).toFixed(0)} cm | in the rock ${(100 * v.inr / v.steps).toFixed(1)}%`);
    if (process.env.DBG) console.log(dbg.join("\n") + "\n" + dbgA.join("\n"));
    console.log(`${slug.padEnd(20)} lines ${lines} | into the rock ${through} (${(100 * through / lines).toFixed(1)}%) depth p95 ${(q(depth, 0.95) * 100).toFixed(0)} cm | mid air ${(100 * air / Math.max(steps, 1)).toFixed(1)}% p95 ${(q(over, 0.95) * 100).toFixed(0)} cm max ${(Math.max(0, ...over) * 100).toFixed(0)} cm | steps on the rock ${onIt} | stopped ${stopped} | lines starting in a column ${skipped}`);
  }
});
