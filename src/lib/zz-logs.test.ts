import "@/lib/ark-world-v3-first";
import test from "node:test";
import {writeFileSync} from "node:fs";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {drawnRockShape} from "@/ark-scene/collide/rock-surfaces";
import {drawnLogPlaces} from "@/lib/zz-logplaces";
import {RockSurfaces, type RockShape} from "@/ark-control/rock-surfaces";
import {solidDistance} from "@/ark-control/solids";

const SLUGS = (process.env.SLUGS ?? "common-wall-lizard,sand-lizard,red-fox,red-deer").split(",");
const STEP = Number(process.env.STEP ?? 0.02);
const EVERY = Number(process.env.EVERY ?? 1);
const mx = (v: number[]) => { let m = 0; for (const x of v) if (x > m) m = x; return m; };
const push = (a: number[], b: number[]) => { for (const x of b) a.push(x); };
const q = (v: number[], p: number) => { if (!v.length) return NaN; const s = v.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

test("logs probe", {timeout: 3_600_000}, async () => {
  const src = await openIsland("wild", {code: "test"});
  const server = new LazyTerrain(src, 1 << 22);
  // (Truth: the fallen logs as drawn, only.)
  const logPlaces = drawnLogPlaces();
  const shapes = new Map<string, RockShape>();
  for (const p of logPlaces) if (!shapes.has(p.shape)) shapes.set(p.shape, drawnRockShape(p.shape)!);
  const rocks = new RockSurfaces(shapes, logPlaces);
  const places = rocks.places.filter((_, k) => k % EVERY === 0);
  console.log("places", rocks.places.length, "probing", places.length);
  const out: Record<string, unknown> = {};
  for (const slug of SLUGS) {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: "p", slug, zone: "grassland" as never, area: null, enclosure: null};
    type Row = {flat?: number; n: number; midair: number[]; sunk: number[]; gaps: number[]; blocked: number; lines: number; onRockPts: number; byFace: Record<string, number[]>; stop: number[]};
    const rows = new Map<string, Row>();
    for (const p of places) {
      const cx = p.m[12], cz = p.m[14];
      const ground0 = server.height(cx, cz);
      const peak = rocks.peak(p.id) - ground0;
      const size = peak < 0.5 ? "<0.5m" : peak < 1.5 ? "0.5-1.5m" : ">1.5m";
      const kind = `${p.shape.replace(/:\d+$/, "").replace(/^made:/, "made:").replace(/:\d+$/, "")} ${size}`;
      let r = rows.get(kind);
      if (!r) rows.set(kind, (r = {n: 0, midair: [], sunk: [], gaps: [], blocked: 0, lines: 0, onRockPts: 0, byFace: {top: [], flank: [], side: [], off: []}, stop: []}));
      r.n++;
      // (its reach: the bounds' half diagonal)
      let R = 0;
      for (let k = 0; k < 16; k++) { const ang = (k / 16) * Math.PI * 2; for (let d = 0.05; d < 12; d += 0.05) { if (rocks.highest(p.id, cx + Math.cos(ang) * d, cz + Math.sin(ang) * d) > -Infinity) R = Math.max(R, d); } }
      for (const h of [0.0371, 0.8225, 1.6079, 2.3933]) {
        r.lines++;
        const dx = Math.sin(h), dz = Math.cos(h);
        const L = R + 0.6 + a.radius;
        let x = cx - dx * L, z = cz - dz * L;
        let y = standingCell(server, x, z, "ground", Math.max(server.height(x, z), rocks.top(x, z)?.y ?? -Infinity)).ground;
        let prev = {x, y, z};
        let stopped = false;
        for (let s = STEP; s <= 2 * L; s += STEP) {
          const nx = cx - dx * L + dx * s, nz = cz - dz * L + dz * s;
          const onto = rockStepOnto(a, server, nx, nz, y);
          const st = standingCell(server, nx, nz, "ground", onto ?? y);
          if (!st.cell) { stopped = true; break; }
          const ny = st.ground;
          const fail = pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: ny, z: nz, mode: "ground"});
          if (fail) {
            // side: how far the walker's middle stopped from the drawn rock (along the line) — distance to the first drawn point ahead
            let d = 0; for (; d < 3; d += 0.01) { if (rocks.highest(p.id, x + dx * d, z + dz * d) > server.height(x + dx * d, z + dz * d) + 0.02) break; }
            r.stop.push(d);
            r.blocked++; stopped = true; break;
          }
          x = nx; z = nz; y = ny;
          // (On a solid's flat top that is not a drawn rock: WORLD-ART's landforms, the falls' basalt, logs. Not this lane's.)
          let flat = false;
          for (const so of server.solids?.near(x, z, 0.01) ?? []) if ((so.kind === "rock" || so.kind === "log") && !/^(rock:(decor)?\d|log:\d)/.test(so.id) && solidDistance(so, x, z) < 0 && Math.abs(so.y1 - y) < 0.011) flat = true;
          if (flat) { r.flat = (r.flat ?? 0) + 1; prev = {x, y, z}; continue; }
          // (The drawn surface under its feet: the highest rock surface facing up no more than 5 cm over them, or the ground.)
          const hit = rocks.top(x, z, y + 0.05, -Infinity);
          const g = server.height(x, z);
          const truth = hit && hit.y > g ? hit.y : g;
          const face = hit && hit.y > g + 0.005 ? (hit.ny >= 0.866 ? "top" : hit.ny >= 0.259 ? "flank" : "side") : "off";
          // (In a rock: its body's span inside what the rock spans over the point; deepest.)
          let inside = 0;
          const hh = Math.max(a.height, 0.02);
          rocks.spans(x, z, (_id, lo, hi) => { if (y < hi - 0.02 && y + hh > lo + 0.02) inside = Math.max(inside, Math.min(hi - y, y + hh - lo)); });
          const gap = inside > 0.02 ? -inside : y - truth;
          r.byFace[face].push(gap);
          if (face !== "off") r.onRockPts++;
          r.gaps.push(gap);
          if (gap > 0.02 && process.env.WHYM && r.midair.length < 2) console.log("MID", slug, p.id, kind, x.toFixed(3), z.toFixed(3), "y", y.toFixed(3), "g", g.toFixed(3), "top", hit?.y.toFixed(3), "prev", prev.y.toFixed(3));
          if (gap > 0.02) r.midair.push(gap); else if (gap < -0.02) { r.sunk.push(-gap); if (process.env.WHY && r.sunk.length <= 3) console.log("SUNK", slug, p.id, kind, "at", x.toFixed(3), z.toFixed(3), "y", y.toFixed(3), "ground", g.toFixed(3), "top", hit?.y.toFixed(3), "n", hit?.ny.toFixed(3), "prev", prev.x.toFixed(3), prev.z.toFixed(3), prev.y.toFixed(3), "prevtop", rocks.top(prev.x, prev.z)?.y.toFixed(3)); }
          prev = {x, y, z};
        }
        void stopped;
      }
    }
    const table: string[] = [];
    let all: Row = {n: 0, midair: [], sunk: [], gaps: [], blocked: 0, lines: 0, onRockPts: 0, byFace: {top: [], flank: [], side: [], off: []}, stop: []};
    for (const [k, r] of Array.from(rows).sort()) {
      const pts = r.gaps.length;
      const abs = r.gaps.map(Math.abs);
      table.push(`${slug.padEnd(18)} ${k.padEnd(40)} rocks ${String(r.n).padStart(4)} pts ${String(pts).padStart(6)} onrock ${String(r.onRockPts).padStart(6)} | |gap| p95 ${(q(abs, 0.95) * 100).toFixed(1).padStart(6)} max ${(mx(abs) * 100).toFixed(1).padStart(6)} | midair>2cm ${(100 * r.midair.length / Math.max(pts, 1)).toFixed(1).padStart(5)}% max ${(mx(r.midair) * 100).toFixed(0).padStart(4)} | sunk>2cm ${(100 * r.sunk.length / Math.max(pts, 1)).toFixed(1).padStart(5)}% max ${(mx(r.sunk) * 100).toFixed(0).padStart(4)} | top p95 ${(q(r.byFace.top.map(Math.abs), .95)*100).toFixed(1)} flank p95 ${(q(r.byFace.flank.map(Math.abs), .95)*100).toFixed(1)} side p95 ${(q(r.byFace.side.map(Math.abs), .95)*100).toFixed(1)} off p95 ${(q(r.byFace.off.map(Math.abs), .95)*100).toFixed(1)} | blocked ${r.blocked}/${r.lines} stop p50 ${(q(r.stop, .5)*100).toFixed(0)} p95 ${(q(r.stop, .95)*100).toFixed(0)}`);
      all.flat = (all.flat ?? 0) + (r.flat ?? 0); all.n += r.n; push(all.midair, r.midair); push(all.sunk, r.sunk); push(all.gaps, r.gaps); all.blocked += r.blocked; all.lines += r.lines; all.onRockPts += r.onRockPts; push(all.stop, r.stop);
      for (const f of Object.keys(all.byFace)) push(all.byFace[f], r.byFace[f]);
    }
    const abs = all.gaps.map(Math.abs);
    table.push(`${slug.padEnd(18)} ${"ALL".padEnd(40)} rocks ${String(all.n).padStart(4)} pts ${String(all.gaps.length).padStart(6)} onrock ${String(all.onRockPts).padStart(6)} | |gap| p95 ${(q(abs, 0.95) * 100).toFixed(1).padStart(6)} max ${(mx(abs) * 100).toFixed(1).padStart(6)} | midair>2cm ${(100 * all.midair.length / Math.max(all.gaps.length, 1)).toFixed(1).padStart(5)}% max ${(mx(all.midair) * 100).toFixed(0).padStart(4)} | sunk>2cm ${(100 * all.sunk.length / Math.max(all.gaps.length, 1)).toFixed(1).padStart(5)}% max ${(mx(all.sunk) * 100).toFixed(0).padStart(4)} | top p95 ${(q(all.byFace.top.map(Math.abs), .95)*100).toFixed(1)} flank p95 ${(q(all.byFace.flank.map(Math.abs), .95)*100).toFixed(1)} side p95 ${(q(all.byFace.side.map(Math.abs), .95)*100).toFixed(1)} off p95 ${(q(all.byFace.off.map(Math.abs), .95)*100).toFixed(1)} | flat ${all.flat ?? 0} | blocked ${all.blocked}/${all.lines} stop p50 ${(q(all.stop, .5)*100).toFixed(0)} p95 ${(q(all.stop, .95)*100).toFixed(0)}`);
    console.log(table.join("\n"));
    out[slug] = table;
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
});
