// Ark wildfire v1: the burn front (lane ark-env-fire, 2026-12-18; ~/AnimalDex-work/ark-env/DESIGN.md section 5).
//
// The ONE shared front module: AnimalDex `supabase/functions/_shared/ark-positions/wildfire.ts` (the engine, ark-ecology
// wildfire.ts, kills and spares the animals whose homes the front reaches) and, when the scene lane copies it, the landing
// scene's `src/ark-scene/positions/wildfire.ts` (draws the flame line, the smoke and the black scar) must be byte-identical,
// pinned by sha like positions.ts and forestry.ts. Both answer from the same fire (a FireSpec: what the engine decided at
// ignition; the public vegetation levels carry it as `zones["wild|<zone>"].fire`) and the same ground (the positions atlas's
// habitat grid and water mask), so every viewer sees the same front reach the same spot at the same Ark moment, and the
// engine kills exactly the animals the front reached.
//
// The front: the fire spreads from its ignition cell over the 4 m cells of its zone's burnable bands (grass, savanna, marsh,
// woodland floors, desert annuals, alpine meadow), never into water, sea, sand-free rock, snow or another zone. Each cell's
// arrival time is the shortest travel time from the ignition (Dijkstra over 16 neighbours), at a speed that depends on the
// direction against the wind: the head runs downwind at `ros`, the flanks and the back slower, the elliptical fire of a
// point ignition in wind (Anderson 1983, USDA INT-305; the length-to-breadth ratio `lb` from the wind, Alexander 1985).
// Each band carries its own share of the grass speed (fine fuels run, forest litter creeps: Rothermel 1972, INT-115). The
// fire goes out when it has burnt `share` of the cells it can reach, or at `until` (rain, or the night it dies), whichever
// is first.
//
// RULES FOR THIS FILE (copied verbatim into the web): positions.ts's. Pure, import-free, ES5-safe at runtime (no
// Map/Set, Math.imul/hypot, `**`, optional chaining or `??`), and only IEEE-exact arithmetic on the front (+ - * / and
// Math.sqrt: no trigonometry; the wind comes as a unit vector the engine rounded), so every engine computes the same
// times to the last bit. Changing a result changes the Ark: bump WILDFIRE_VERSION and re-pin both copies together.

export const WILDFIRE_VERSION = 1;

/** The front's grid cell (m): two by two of the atlas's 2 m habitat cells. */
export const FIRE_CELL = 4;

/** How long a point flames after the front reaches it (Ark days): what the scene draws as the burning line. */
export const FLAME_DAYS = 0.03;

/**
 * The burnable habitat bands: the engine zone a band belongs to and its spread, a share of grass's head speed. Fine
 * fuels (cured grass, sedge marsh) carry the fastest fires; woodland and forest floors burn as slower surface fires in
 * litter; the wet forests barely carry one (Rothermel 1972 fuel models; Cochrane 2003). READINGS for the shares. Not
 * listed (never burn): sea, polar_sea, river_lake, caldera, mangrove, seashore, scree, volcanic, snowfield, glacier,
 * tundra, polar_shore, ice.
 */
export const FIRE_BANDS: { [band: string]: { zone: string; spread: number } } = {
  savanna: { zone: "grassland", spread: 1 },
  grassland: { zone: "grassland", spread: 1 },
  wetland: { zone: "wetland", spread: 0.8 },
  desert: { zone: "desert", spread: 0.5 },
  alpine: { zone: "mountains", spread: 0.4 },
  dry_forest: { zone: "woodland", spread: 0.45 },
  temperate: { zone: "woodland", spread: 0.3 },
  montane: { zone: "woodland", spread: 0.3 },
  cloud_forest: { zone: "woodland", spread: 0.12 },
  jungle: { zone: "rainforest", spread: 0.1 },
  rainforest: { zone: "rainforest", spread: 0.1 },
};

/** The fire grid: each 4 m cell's burnable band (an index into `bands`), or -1 where nothing burns. */
export interface FireGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  bands: string[];
  fuel: number[];
}

/** An atlas island as the grid needs it (positions.ts AtlasIsland: its mask and habitat grid). */
export interface FireGround {
  mask: { x0: number; z0: number; cell: number; nx: number; nz: number; data: number[] };
  habitat: { names: string[]; x0: number; z0: number; cell: number; nx: number; nz: number; data: number[] } | null;
}

/**
 * The fire grid of an island (decoded atlas island), or null when it has no habitat grid (an atlas before positions 5:
 * no wildfire there). Each 4 m cell takes the band of the habitat cell under its centre; a cell whose centre is water (the
 * mask) or a band that does not burn is -1. Build it once per atlas and keep it.
 */
export function fireGridOf(ground: FireGround | null | undefined): FireGrid | null {
  if (!ground || !ground.habitat) return null;
  const h = ground.habitat, m = ground.mask;
  const bands: string[] = [];
  const index: { [band: string]: number } = {};
  const names: string[] = [];
  for (const b in FIRE_BANDS) if (Object.prototype.hasOwnProperty.call(FIRE_BANDS, b)) names.push(b);
  names.sort();
  for (let k = 0; k < names.length; k++) {
    index[names[k]] = k;
    bands.push(names[k]);
  }
  const nx = Math.floor((h.nx * h.cell) / FIRE_CELL), nz = Math.floor((h.nz * h.cell) / FIRE_CELL);
  const fuel: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = h.x0 + (i + 0.5) * FIRE_CELL, z = h.z0 + (j + 0.5) * FIRE_CELL;
      const hi = Math.floor((x - h.x0) / h.cell), hj = Math.floor((z - h.z0) / h.cell);
      const b = hi >= 0 && hj >= 0 && hi < h.nx && hj < h.nz ? h.data[hj * h.nx + hi] : 255;
      const name = b < h.names.length ? h.names[b] : "";
      const mi = Math.floor((x - m.x0) / m.cell), mj = Math.floor((z - m.z0) / m.cell);
      const wet = mi < 0 || mj < 0 || mi >= m.nx || mj >= m.nz || (m.data[mj * m.nx + mi] & 3) !== 0;
      fuel.push(!wet && Object.prototype.hasOwnProperty.call(index, name) ? index[name] : -1);
    }
  }
  return { x0: h.x0, z0: h.z0, cell: FIRE_CELL, nx: nx, nz: nz, bands: bands, fuel: fuel };
}

/** The cell holding (x, z), or -1 off the grid. */
export function fireCellAt(grid: FireGrid, x: number, z: number): number {
  const i = Math.floor((x - grid.x0) / grid.cell), j = Math.floor((z - grid.z0) / grid.cell);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) return -1;
  return j * grid.nx + i;
}

/** A cell's centre. */
export function fireCellCentre(grid: FireGrid, c: number): { x: number; z: number } {
  const i = c % grid.nx, j = (c - i) / grid.nx;
  return { x: grid.x0 + (i + 0.5) * grid.cell, z: grid.z0 + (j + 0.5) * grid.cell };
}

/** Whether a cell burns in a zone's fire (a burnable band of that zone). */
export function burnsIn(grid: FireGrid, c: number, zone: string): boolean {
  const f = c >= 0 && c < grid.fuel.length ? grid.fuel[c] : -1;
  return f >= 0 && FIRE_BANDS[grid.bands[f]].zone === zone;
}

/** The cells of a zone that can burn, ascending. */
export function zoneFuelCells(grid: FireGrid, zone: string): number[] {
  const out: number[] = [];
  for (let c = 0; c < grid.fuel.length; c++) if (burnsIn(grid, c, zone)) out.push(c);
  return out;
}

/** What the engine decided at ignition; everything the front needs. The public levels carry it (`fire`). */
export interface FireSpec {
  /** "<zone>:<Ark year>": one fire per zone and year at most. */
  id: string;
  zone: string;
  /** The Ark day it ignites. */
  start: number;
  /** The Ark day it is out at the latest (the rain, or the burning period's end). */
  until: number;
  /** The ignition point (a cell centre, m). */
  x: number;
  z: number;
  /** The head's speed in grass, m per Ark day (each band runs at its spread share of it). */
  ros: number;
  /** The fire's length-to-breadth ratio (1: a circle in calm air). */
  lb: number;
  /** The wind, a unit vector toward which it blows (rounded by the engine to 6 decimals). */
  wx: number;
  wz: number;
  /** The share of the cells it can reach that it burns before it goes out (0-1). */
  share: number;
  /**
   * The wind turning day by day (the page's weather periods are Ark days): for each Ark day from floor(start), [wx, wz,
   * lb, ros]; a front leaving a cell on that day spreads with that day's. Absent: wx, wz, lb, ros above all along. Fires
   * burn wide because the wind shifts (a front's flanks become heads).
   */
  winds?: number[][];
}

export interface FireFront {
  spec: FireSpec;
  /** Reached cells in the order the front reaches them (arrival time, then index). */
  cells: number[];
  /** Their arrival times (Ark days), ascending. */
  times: number[];
  /** The cells the front can reach at all (its connected fuel). */
  reach: number;
  /** The Ark day it goes out. */
  out: number;
  /** How many cells burn (arrival at or before `out`). */
  burnt: number;
  /** Cell -> arrival time for the burnt cells (-1: unburnt). */
  at: number[];
}

// 16 neighbours: the 8 around and the 8 knight's moves (rounder fronts than an 8-way grid).
const NB_X = [1, -1, 0, 0, 1, 1, -1, -1, 2, 2, -2, -2, 1, -1, 1, -1];
const NB_Z = [0, 0, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 2, 2, -2, -2];

/** The heap of [time, cell], least time first, then least cell (so ties resolve the same everywhere). */
function less(a: number[], b: number[]): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}
function push(h: number[][], e: number[]): void {
  h.push(e);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(h[i], h[p])) break;
    const t = h[i];
    h[i] = h[p];
    h[p] = t;
    i = p;
  }
}
function pop(h: number[][]): number[] {
  const top = h[0];
  const last = h.pop() as number[];
  if (h.length > 0) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < h.length && less(h[l], h[m])) m = l;
      if (r < h.length && less(h[r], h[m])) m = r;
      if (m === i) break;
      const t = h[i];
      h[i] = h[m];
      h[m] = t;
      i = m;
    }
  }
  return top;
}

/**
 * The front of a fire over a grid: every reachable cell's arrival time and the moment it goes out. Pure and exact (see
 * the header): the same spec and grid give the same front, bit for bit, on the server and in every browser.
 */
export function fireFront(grid: FireGrid, spec: FireSpec): FireFront {
  const n = grid.fuel.length;
  const at: number[] = [];
  for (let c = 0; c < n; c++) at.push(-1);
  const empty: FireFront = { spec: spec, cells: [], times: [], reach: 0, out: spec.start, burnt: 0, at: at };
  const ign = fireCellAt(grid, spec.x, spec.z);
  if (ign < 0 || !burnsIn(grid, ign, spec.zone)) return empty;
  // The elliptical spread (Anderson 1983): R(theta) = ros (1 - e) / (1 - e cos theta), theta from the downwind direction;
  // each Ark day its own wind (spec.winds), else the spec's.
  const days: number[][] = [];
  const ws = spec.winds && spec.winds.length ? spec.winds : [[spec.wx, spec.wz, spec.lb, spec.ros]];
  for (let k = 0; k < ws.length; k++) {
    const lbk = ws[k][2] >= 1 ? ws[k][2] : 1;
    days.push([ws[k][0], ws[k][1], Math.sqrt(1 - 1 / (lbk * lbk)), ws[k][3]]);
  }
  const day0 = Math.floor(spec.start);
  const zoneBand: number[] = [];
  for (let k = 0; k < grid.bands.length; k++) zoneBand.push(FIRE_BANDS[grid.bands[k]].zone === spec.zone ? FIRE_BANDS[grid.bands[k]].spread : 0);
  const spreadOf = function (c: number): number {
    const f = grid.fuel[c];
    return f >= 0 ? zoneBand[f] : 0;
  };
  const dist: number[] = [];
  for (let c = 0; c < n; c++) dist.push(Infinity);
  const done: boolean[] = [];
  for (let c = 0; c < n; c++) done.push(false);
  const heap: number[][] = [];
  dist[ign] = spec.start;
  push(heap, [spec.start, ign]);
  const cells: number[] = [], times: number[] = [];
  while (heap.length > 0) {
    const top = pop(heap);
    const t = top[0], c = top[1];
    if (done[c] || t > dist[c]) continue;
    done[c] = true;
    cells.push(c);
    times.push(t);
    const ci = c % grid.nx, cj = (c - ci) / grid.nx;
    let dk = Math.floor(t) - day0;
    if (dk < 0) dk = 0;
    if (dk >= days.length) dk = days.length - 1;
    const wx = days[dk][0], wz = days[dk][1], e = days[dk][2], ros = days[dk][3];
    if (!(ros > 0)) continue;
    for (let k = 0; k < 16; k++) {
      const dx = NB_X[k], dz = NB_Z[k];
      const ni = ci + dx, nj = cj + dz;
      if (ni < 0 || nj < 0 || ni >= grid.nx || nj >= grid.nz) continue;
      const nc = nj * grid.nx + ni;
      if (done[nc]) continue;
      const s = spreadOf(nc);
      if (!(s > 0)) continue;
      // A knight's move crosses two cells: both must burn too (no jumping a one-cell stream).
      if (k >= 8) {
        const ax = dx > 1 || dx < -1 ? dx / 2 : 0, az = dz > 1 || dz < -1 ? dz / 2 : 0;
        const c1 = (cj + az) * grid.nx + (ci + ax);
        const c2 = (cj + (dz - az > 0 ? 1 : dz - az < 0 ? -1 : 0)) * grid.nx + (ci + (dx - ax > 0 ? 1 : dx - ax < 0 ? -1 : 0));
        if (!(spreadOf(c1) > 0) || !(spreadOf(c2) > 0)) continue;
      }
      const len = Math.sqrt(dx * dx + dz * dz);
      const cos = (dx * wx + dz * wz) / len;
      const rate = (ros * s * (1 - e)) / (1 - e * cos);
      const nt = t + (len * grid.cell) / rate;
      if (nt < dist[nc]) {
        dist[nc] = nt;
        push(heap, [nt, nc]);
      }
    }
  }
  const reach = cells.length;
  const target = Math.max(1, Math.ceil(spec.share * reach - 1e-9));
  const full = times[Math.min(target, reach) - 1];
  const out = spec.until < full ? spec.until : full;
  let burnt = 0;
  for (let k = 0; k < reach; k++) {
    if (times[k] > out) break;
    at[cells[k]] = times[k];
    burnt++;
  }
  // (The last burnt cell's flames die with the fire: out is at least the ignition.)
  return { spec: spec, cells: cells, times: times, reach: reach, out: out < spec.start ? spec.start : out, burnt: burnt, at: at };
}

/** The Ark day the front reaches (x, z), or -1: the fire never reaches it (or is out before). */
export function fireArrival(grid: FireGrid, front: FireFront, x: number, z: number): number {
  const c = fireCellAt(grid, x, z);
  return c < 0 ? -1 : front.at[c];
}

/** How many cells have burnt by `day` (the front's progress: burnt so far / front.reach). */
export function burntBy(front: FireFront, day: number): number {
  let lo = 0, hi = front.burnt;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (front.times[mid] <= day) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Whether the fire burns at `day`. */
export function fireBurning(front: FireFront, day: number): boolean {
  return front.burnt > 0 && day >= front.spec.start && day < front.out;
}

/** The flaming cells at `day` (reached within FLAME_DAYS before it, while the fire burns), in arrival order: the scene's line. */
export function flamingCells(front: FireFront, day: number): number[] {
  const out: number[] = [];
  if (!fireBurning(front, day)) return out;
  const upTo = burntBy(front, day);
  for (let k = upTo - 1; k >= 0 && front.times[k] > day - FLAME_DAYS; k--) out.push(front.cells[k]);
  out.reverse();
  return out;
}
