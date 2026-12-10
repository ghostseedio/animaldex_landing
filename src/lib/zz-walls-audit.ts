import {TownHumans} from "@/ark-scene/humans/town-humans";
import {townSolids, solidDistance, type TownSolid} from "@/ark-scene/islands/town/solids";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {inBox} from "@/ark-scene/islands/town/geom";
const plan = townPlan();
const solids: TownSolid[] = townSolids([], plan);
const cell = 8; const grid = new Map<string, Array<{d: (x: number, z: number) => number; id: string}>>();
const put = (cx: number, cz: number, r: number, o: {d: (x: number, z: number) => number; id: string}) => { for (let i = Math.floor((cx - r) / cell); i <= Math.floor((cx + r) / cell); i++) for (let j = Math.floor((cz - r) / cell); j <= Math.floor((cz + r) / cell); j++) { const k = `${i},${j}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(o); } };
for (const s of solids) { const r = s.shape === "circle" ? s.r : s.shape === "box" ? Math.hypot(s.hw, s.hd) : s.r + Math.hypot(s.bx - s.ax, s.bz - s.az) / 2; const cx = s.shape === "segment" ? (s.ax + s.bx) / 2 : s.x; const cz = s.shape === "segment" ? (s.az + s.bz) / 2 : s.z; put(cx, cz, r, {d: (x, z) => solidDistance(s, x, z), id: `${s.kind}:${s.id}`}); }
for (const b of plan.buildings) { const r = Math.hypot(b.at.w, b.at.d) / 2; put(b.at.x, b.at.z, r, {d: (x, z) => { for (let g = 0; g <= 1; g += 0.05) if (inBox(b.at, x, z, g)) return g === 0 && inBox(b.at, x, z, -0.05) ? -0.1 : g; return 1.05; }, id: `building:${b.id}`}); }
const nearest = (x: number, z: number) => { let best = 9, id = ""; const i = Math.floor(x / cell), j = Math.floor(z / cell); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const o of grid.get(`${i + di},${j + dj}`) ?? []) { const d = o.d(x, z); if (d < best) { best = d; id = o.id; } } return {d: best, id}; };
const humans = new TownHumans({origin: {x: 0, z: 0}}); humans.setRoster(Array.from({length: 112}, (_, i) => ({id: `fixture-human-${String(i).padStart(3, "0")}`})));
const BODY = 0.22; const STEP = Number(process.env.STEP ?? 4);
const stat: Record<string, {n: number; into: number; graze: number}> = {}; const into = new Map<string, string>(); const graze = new Map<string, string>();
const last = new Map<string, {x: number; z: number; yaw: number; t: number; ahead: number}>(); let turns = 0; const turnEx: string[] = [];
for (const day of [20411, 20413]) for (let h = 6; h < 23.5; h += STEP / 3600) {
  for (const p of humans.frame(((day - 4) * 24 + h) * 3600 * 1000, null, 6)) {
    if (p.pose !== "walk") continue;
    const key = `${p.what}`; const s = (stat[key] ??= {n: 0, into: 0, graze: 0}); s.n++;
    const n = nearest(p.x, p.z);
    const where = `${p.what} ${p.x.toFixed(1)},${p.z.toFixed(1)} ${n.id} d=${n.d.toFixed(2)}`;
    if (n.d < 0.05) { s.into++; into.set(`${n.id}|${p.what}`, where); } else if (n.d < BODY) { s.graze++; graze.set(`${n.id}|${p.what}`, where); }
    // Into a wall, then a turn: the way ahead (0.7 m) meets a solid, and within the next step the walker turns > 60°.
    const ahead = nearest(p.x + Math.sin(p.yaw) * 1.0, p.z + Math.cos(p.yaw) * 1.0).d;
    const was = last.get(p.id);
    if (was && h - was.t < (STEP * 1.5) / 3600 && was.ahead < 0.35) { let dy = Math.abs(p.yaw - was.yaw) % (2 * Math.PI); if (dy > Math.PI) dy = 2 * Math.PI - dy; if (dy > Math.PI / 2) { turns++; if (turnEx.length < 12) turnEx.push(`${p.what} ${was.x.toFixed(1)},${was.z.toFixed(1)} turned ${(dy * 57.3).toFixed(0)}° ${nearest(was.x + Math.sin(was.yaw) * 0.7, was.z + Math.cos(was.yaw) * 0.7).id}`); } }
    last.set(p.id, {x: p.x, z: p.z, yaw: p.yaw, t: h, ahead});
  }
}
console.log(JSON.stringify(stat));
console.log("INTO (body centre within 5 cm of a solid/building):", into.size, "distinct; GRAZE (< body):", graze.size, "; wall-then-turn:", turns);
for (const v of [...into.values()].slice(0, 15)) console.log("  into", v);
for (const v of [...graze.values()].slice(0, 15)) console.log("  graze", v);
for (const v of turnEx) console.log("  turn", v);
