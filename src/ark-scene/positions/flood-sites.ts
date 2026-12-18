// Ark flood sites v1: where a flood can rise on the wild island, and how high it must rise to cover each 2 m cell (lane
// FLOOD-SITES, 2026-12-18; ~/AnimalDex-work/ark-env/DESIGN.md section 7, ark-friendship-audit section 3.3).
//
// The ONE shared flood module: the landing's `src/ark-scene/positions/flood-sites.ts` (the bake, scripts/ark-flood-sites.mts,
// writes flood-sites-v3.json with it; the scene will draw the water from it) and AnimalDex
// `supabase/functions/_shared/ark-positions/flood-sites.ts` (the engine, ark-ecology flood.ts, decides who the water reaches)
// are byte-identical, pinned by sha with the data file, like positions.ts and wildfire.ts. Both answer from the same file, so
// every viewer sees the water reach the same spot at the same Ark moment the engine says it did.
//
// Ported from the Roblox game's FloodPlan.luau (roblox-game, owner 12-11 "yes do the flood"), its studs turned into metres
// (1 stud = 0.275 m: FloodPlan's RADIUS 200 studs "about 55 m"):
//   * a SITE is a disc (FLOOD_RADIUS) round a reach of fresh water (the lake, the upper river, the lower river, the wetland's
//     pools, the crater lake). At the peak its water stands `rise` over the reach's surface, the rise tapering to nothing over
//     the disc's last FLOOD_TAPER metres (no wall of water at its rim);
//   * the water spreads from the reach through the 4-neighbour cells it can stand MIN_DEPTH deep over; it never pours over a
//     lip into ground more than BELOW under the reach (a valley below a fall: it would run away there, not stand);
//   * a cell's CODE is the least peak rise (in RISE_UNIT steps) that floods it: the minimax, over the paths from the reach, of
//     the rise each cell on the path needs (its height over the reach's surface plus MIN_DEPTH, over the taper there). So a
//     flood of peak rise R covers exactly the cells whose code is at most R / RISE_UNIT, and at a share f of its peak the
//     cells whose code is at most f R / RISE_UNIT;
//   * the REFUGES ("islands") are the dry ground left inside the flood: a dry component that does not reach the disc's rim
//     (an island), or that the flood rings on most sides (a spur: floodplains climb from their channels and real knolls are
//     few), at least MIN_ISLAND cells and standing CLEAR over the water beside it.
// The bake chooses each reach's site and its highest rise that still leaves a refuge (FloodPlan.best); the engine floods a
// site at a share of that rise (a big flood near all of it, the yearly pulse a little).
//
// RULES FOR THIS FILE (copied verbatim into AnimalDex): positions.ts's. Pure, import-free, ES5-safe at runtime (no Map/Set,
// Math.imul/hypot, `**`, optional chaining or `??`), only IEEE-exact arithmetic (+ - * / and Math.sqrt). Changing a result
// changes the Ark: bump FLOOD_SITES_VERSION and re-pin both copies (and the data file) together.

export const FLOOD_SITES_VERSION = 1;

/** The grid's cell (m): the positions atlas's 2 m mask cell. */
export const FLOOD_CELL = 2;
/** A site's disc (m): FloodPlan RADIUS 200 studs. */
export const FLOOD_RADIUS = 55;
/** The rise tapers to nothing over the disc's last metres (FloodPlan TAPER 48 studs). */
export const FLOOD_TAPER = 13;
/** Shallower than this at the peak is not flooded (m; FloodPlan MIN_DEPTH 0.4 studs). */
export const MIN_DEPTH = 0.1;
/** Ground lower than its reach's surface by more than this is past a lip: the flood never stands over it (m; BELOW 1 stud). */
export const BELOW = 0.3;
/** The rises a site is planned at (m): RISE_MIN..RISE_MAX by RISE_STEP (FloodPlan RISE_MIN 3, RISE_MAX 12 studs). */
export const RISE_MIN = 0.8;
export const RISE_MAX = 3.3;
export const RISE_STEP = 0.25;
/** A cell's code counts the least flooding rise in these steps (m); codes over RISE_CODES are "never" (higher than RISE_CAP). */
export const RISE_UNIT = 0.02;
export const RISE_CAP = 4;
export const RISE_CODES = 200;
/** The codes of the cells no rise of this site floods. */
export const CODE_RIVER = 251; // the site's own reach of water (its source)
export const CODE_WATER = 252; // other fresh water (another reach, above a fall; or water outside the disc)
export const CODE_SEA = 253;
export const CODE_OUT = 254; // dry land outside the disc
export const CODE_NEVER = 255; // dry land inside the disc that no rise up to RISE_CAP floods
/** A refuge: at least this many cells (32 m2: room for a few animals; FloodPlan MIN_ISLAND 384 studs2). */
export const MIN_ISLAND = 8;
/** A refuge's top stands this far over the water beside it at least (m; CLEAR 1 stud). */
export const CLEAR = 0.3;
/** A spur's ground meets the flood this many of 8 ways, within SPUR_REACH cells (FloodPlan SPUR_SIDES 6, SPUR_REACH 64 studs). */
export const SPUR_SIDES = 6;
export const SPUR_REACH = 9;
/** Fewer flooded cells than this is no flood (720 m2; MIN_FLOODED 600 cells of 16 studs2). */
export const MIN_FLOODED = 180;
/** The biggest refuge keeps this much at the peak, or the bake takes a lower rise (m2; ISLAND_KEEP 700 studs2). */
export const ISLAND_KEEP = 53;
/** The reach's surface may rise at most this across the disc (no rapids or falls; m; MAX_SPAN 10 studs). */
export const MAX_SPAN = 2.75;
/** The current at the peak in the channel (m/s; CURRENT 5.5 studs/s), gone CURRENT_REACH m out; a lake's barely moves. */
export const CURRENT = 1.5;
export const CURRENT_REACH = 25;
export const LAKE_CURRENT = 0.15;
/** "Fast water": at least this share of CURRENT. */
export const FAST = 0.5;

/**
 * The flood's phases in Ark days (FloodPlan PHASES, 30 / 45 / 60 / 45 / 300 s in Roblox, here on the Ark's clock: an Ark
 * day is 55 real minutes; ark-friendship-audit C section 1): the warning (rain upstream, the water starts to murmur), the
 * rise, the peak, the drain, and the aftermath (mud, pools in the hollows, the silt's green flush).
 */
export const FLOOD_PHASES: Array<{ name: string; days: number }> = [
  { name: "warning", days: 0.5 },
  { name: "rise", days: 1.5 },
  { name: "peak", days: 2 },
  { name: "drain", days: 2 },
  { name: "aftermath", days: 40 },
];

export interface FloodRefuge {
  kind: string; // "island" | "spur"
  cells: number[]; // window cell indices
  area: number; // m2
  x: number;
  z: number;
}

/** A site as stored in flood-sites-v3.json (codes and bases as base64 bytes over its window). */
export interface FloodSiteRaw {
  id: string;
  body: string;
  zone: string;
  x: number;
  z: number;
  radius: number;
  rise: number;
  low: number;
  high: number;
  still: boolean;
  flow: number[];
  i0: number;
  j0: number;
  w: number;
  h: number;
  code: string;
  base: string;
  [k: string]: unknown;
}

export interface FloodSitesRaw {
  v: number;
  cell: number;
  x0: number;
  z0: number;
  sites: FloodSiteRaw[];
  [k: string]: unknown;
}

/** A decoded site: its window (atlas cells i0..i0+w-1, j0..j0+h-1, cell k = lj * w + li) and per cell its code and base. */
export interface FloodSite {
  id: string;
  body: string;
  zone: string;
  x: number;
  z: number;
  radius: number;
  /** The planned peak rise (m): the highest that still leaves a refuge (the bake's FloodPlan.best). */
  rise: number;
  /** The reach's lowest and highest surface (m). */
  low: number;
  high: number;
  /** A lake's flood (barely any current). */
  still: boolean;
  /** The current's way at the peak (unit x, z): down the reach's surface. */
  flowX: number;
  flowZ: number;
  x0: number;
  z0: number;
  cell: number;
  i0: number;
  j0: number;
  w: number;
  h: number;
  code: number[];
  /** The surface of the reach a flooded cell's water comes from, (base x RISE_UNIT) over `low`; 255 none. */
  base: number[];
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64bytes(s: string): number[] {
  const out: number[] = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    const c = B64.indexOf(s.charAt(i));
    if (c < 0) continue;
    buf = ((buf << 6) | c) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return out;
}

/** Bytes as base64 (the bake writes the codes with it). */
export function floodBytes64(bytes: number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    s += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63);
    s += i + 1 < bytes.length ? B64.charAt((n >> 6) & 63) : "=";
    s += i + 2 < bytes.length ? B64.charAt(n & 63) : "=";
  }
  return s;
}

/** The sites of a flood-sites file. */
export function decodeFloodSites(raw: FloodSitesRaw): FloodSite[] {
  const out: FloodSite[] = [];
  for (let n = 0; n < raw.sites.length; n++) {
    const s = raw.sites[n];
    out.push({
      id: s.id, body: s.body, zone: s.zone, x: s.x, z: s.z, radius: s.radius, rise: s.rise, low: s.low, high: s.high, still: !!s.still,
      flowX: s.flow[0], flowZ: s.flow[1], x0: raw.x0, z0: raw.z0, cell: raw.cell, i0: s.i0, j0: s.j0, w: s.w, h: s.h,
      code: b64bytes(s.code), base: b64bytes(s.base),
    });
  }
  return out;
}

function smooth(t: number): number {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return u * u * (3 - 2 * u);
}

/** The cell of a site's window under (x, z), or -1 outside it. */
export function floodCellAt(site: FloodSite, x: number, z: number): number {
  const i = Math.floor((x - site.x0) / site.cell) - site.i0, j = Math.floor((z - site.z0) / site.cell) - site.j0;
  if (i < 0 || j < 0 || i >= site.w || j >= site.h) return -1;
  return j * site.w + i;
}

/** A window cell's centre. */
export function floodCellCentre(site: FloodSite, k: number): { x: number; z: number } {
  const li = k % site.w, lj = (k - li) / site.w;
  return { x: site.x0 + (site.i0 + li + 0.5) * site.cell, z: site.z0 + (site.j0 + lj + 0.5) * site.cell };
}

/** The share of the peak's rise that stands at a point of the disc (1 inside, falling to 0 over the rim's FLOOD_TAPER). */
export function floodTaper(site: FloodSite, x: number, z: number): number {
  const dx = x - site.x, dz = z - site.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  return d >= site.radius ? 0 : smooth((site.radius - d) / FLOOD_TAPER);
}

/** The flood's level at `t` Ark days after its warning began, as a share of its peak (eased in and out), and its phase. */
export function floodPhaseAt(t: number): { phase: string; share: number; f: number } {
  let at = 0;
  for (let n = 0; n < FLOOD_PHASES.length; n++) {
    const p = FLOOD_PHASES[n];
    if (t < at + p.days) {
      const f = t < at ? 0 : (t - at) / p.days;
      const share = p.name === "rise" ? smooth(f) : p.name === "peak" ? 1 : p.name === "drain" ? 1 - smooth(f) : 0;
      return { phase: p.name, share: share, f: f };
    }
    at += p.days;
  }
  return { phase: "over", share: 0, f: 1 };
}

/** When a phase starts (Ark days after the warning began). */
export function floodPhaseStart(name: string): number {
  let at = 0;
  for (let n = 0; n < FLOOD_PHASES.length; n++) {
    if (FLOOD_PHASES[n].name === name) return at;
    at += FLOOD_PHASES[n].days;
  }
  return at;
}

/** The whole event, warning to the end of the drain (Ark days); the aftermath follows. */
export function floodWetDays(): number {
  return floodPhaseStart("aftermath");
}

/**
 * When, in the rise, the water of a flood whose peak rise is `rise` (m) reaches a cell: the share of the rise phase (0..1),
 * or -1 if it never does. Bisection on the eased level (IEEE-exact: no cube roots), 48 halvings.
 */
export function floodReachShare(site: FloodSite, k: number, rise: number): number {
  const c = site.code[k];
  if (!(c <= RISE_CODES) || !(rise > 0)) return -1;
  const need = (c * RISE_UNIT) / rise;
  if (need > 1) return -1;
  if (need <= 0) return 0;
  let lo = 0, hi = 1;
  for (let n = 0; n < 48; n++) {
    const mid = (lo + hi) / 2;
    if (smooth(mid) >= need) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Is a cell under the flood when its level is `level` m of rise (the peak's rise x its share)? */
export function floodCovers(site: FloodSite, k: number, level: number): boolean {
  const c = site.code[k];
  return c <= RISE_CODES && c * RISE_UNIT <= level;
}

/** Is a cell wet anyway (its reach, other water, the sea)? */
function wetAlways(c: number): boolean {
  return c === CODE_RIVER || c === CODE_WATER || c === CODE_SEA;
}

/** Is a cell dry ground with the flood at `level` (m of rise)? */
export function floodDry(site: FloodSite, k: number, level: number): boolean {
  const c = site.code[k];
  if (wetAlways(c)) return false;
  return !(c <= RISE_CODES && c * RISE_UNIT <= level);
}

/**
 * The water's surface over a cell with the flood at `level` (m of rise), or null where it stands no water of this site:
 * the surface of the reach its water comes from plus the level there (tapered over the rim).
 */
export function floodSurfaceAt(site: FloodSite, k: number, level: number): number | null {
  const c = site.code[k];
  if (c === CODE_RIVER || (c <= RISE_CODES && c * RISE_UNIT <= level)) {
    const b = site.base[k];
    if (b === 255) return null;
    const p = floodCellCentre(site, k);
    return site.low + b * RISE_UNIT + level * floodTaper(site, p.x, p.z);
  }
  return null;
}

function neighbours4(site: FloodSite, k: number, out: number[]): number {
  const li = k % site.w, lj = (k - li) / site.w;
  let n = 0;
  if (li > 0) out[n++] = k - 1;
  if (li < site.w - 1) out[n++] = k + 1;
  if (lj > 0) out[n++] = k - site.w;
  if (lj < site.h - 1) out[n++] = k + site.w;
  return n;
}

const DIRS = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];

/**
 * The refuges a flood leaves at `level` (m of rise): islands (dry components inside the disc that do not reach its rim or
 * the window's edge) first, then spurs (dry ground the flood rings on SPUR_SIDES of 8 ways within SPUR_REACH); each at
 * least MIN_ISLAND cells, next to the flood, and standing CLEAR over it (its most sheltered cell needs CLEAR more rise to
 * go under, tapered). Islands then spurs, each biggest first.
 */
export function floodRefuges(site: FloodSite, level: number): FloodRefuge[] {
  const n = site.w * site.h;
  const inDisc: boolean[] = [], rim: boolean[] = [], taper: number[] = [];
  for (let k = 0; k < n; k++) {
    const p = floodCellCentre(site, k);
    const dx = p.x - site.x, dz = p.z - site.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    inDisc.push(d <= site.radius);
    rim.push(d > site.radius - site.cell * 1.5);
    taper.push(d >= site.radius ? 0 : smooth((site.radius - d) / FLOOD_TAPER));
  }
  const flooded: boolean[] = [];
  let any = false;
  for (let k = 0; k < n; k++) {
    const f = floodCovers(site, k, level);
    flooded.push(f);
    if (f) any = true;
  }
  const out: FloodRefuge[] = [];
  if (!any) return out;
  const dry = (k: number) => inDisc[k] && site.code[k] !== CODE_OUT && floodDry(site, k, level);
  const src = (k: number) => flooded[k] || site.code[k] === CODE_RIVER;
  const nb: number[] = [0, 0, 0, 0];
  const keep = (comp: number[], kind: string) => {
    let ax = 0, az = 0, clear = -1, touches = false;
    for (let a = 0; a < comp.length; a++) {
      const k = comp[a];
      const p = floodCellCentre(site, k);
      ax += p.x;
      az += p.z;
      const c = site.code[k];
      const more = c === CODE_NEVER ? RISE_CAP + CLEAR : c * RISE_UNIT;
      const cl = (more - level) * taper[k] + (c === CODE_NEVER ? CLEAR : 0);
      if (cl > clear) clear = cl;
      const m = neighbours4(site, k, nb);
      for (let b = 0; b < m; b++) if (src(nb[b])) touches = true;
    }
    if (touches && clear >= CLEAR) {
      out.push({ kind: kind, cells: comp, area: comp.length * site.cell * site.cell, x: ax / comp.length, z: az / comp.length });
    }
  };
  // Islands.
  const seen: boolean[] = [], inIsland: boolean[] = [];
  for (let k = 0; k < n; k++) {
    if (seen[k] || !dry(k)) continue;
    const comp: number[] = [], stack = [k];
    let edge = false;
    seen[k] = true;
    while (stack.length) {
      const c = stack.pop() as number;
      comp.push(c);
      if (rim[c]) edge = true;
      const m = neighbours4(site, c, nb);
      if (m < 4) edge = true;
      for (let b = 0; b < m; b++) {
        const q = nb[b];
        if (seen[q]) continue;
        if (dry(q)) {
          seen[q] = true;
          stack.push(q);
        } else if (site.code[q] === CODE_OUT) edge = true;
      }
    }
    if (!edge && comp.length >= MIN_ISLAND) {
      for (let a = 0; a < comp.length; a++) inIsland[comp[a]] = true;
      keep(comp, "island");
    }
  }
  // Spurs.
  const ringed: boolean[] = [];
  for (let k = 0; k < n; k++) {
    if (!dry(k) || inIsland[k] || rim[k]) continue;
    const li = k % site.w, lj = (k - li) / site.w;
    let sides = 0;
    for (let d = 0; d < 8; d++) {
      const dx = DIRS[d * 2], dz = DIRS[d * 2 + 1];
      for (let step = 1; step <= SPUR_REACH; step++) {
        const i = li + dx * step, j = lj + dz * step;
        if (i < 0 || j < 0 || i >= site.w || j >= site.h) break;
        const q = j * site.w + i;
        if (!inDisc[q]) break;
        if (src(q)) {
          sides++;
          break;
        }
      }
      if (sides + (7 - d) < SPUR_SIDES) break;
    }
    if (sides >= SPUR_SIDES) ringed[k] = true;
  }
  const seenR: boolean[] = [];
  for (let k = 0; k < n; k++) {
    if (!ringed[k] || seenR[k]) continue;
    const comp: number[] = [], stack = [k];
    seenR[k] = true;
    while (stack.length) {
      const c = stack.pop() as number;
      comp.push(c);
      const m = neighbours4(site, c, nb);
      for (let b = 0; b < m; b++) {
        const q = nb[b];
        if (ringed[q] && !seenR[q]) {
          seenR[q] = true;
          stack.push(q);
        }
      }
    }
    if (comp.length >= MIN_ISLAND) keep(comp, "spur");
  }
  out.sort((a, b) => (a.kind !== b.kind ? (a.kind === "island" ? -1 : 1) : b.area - a.area || a.cells[0] - b.cells[0]));
  return out;
}

/** How many of a site's cells a flood at `level` covers. */
export function floodCount(site: FloodSite, level: number): number {
  let c = 0;
  for (let k = 0; k < site.code.length; k++) if (floodCovers(site, k, level)) c++;
  return c;
}

/**
 * The nearest ground that stays dry from a cell with the flood at `level` (FloodLife.escapeCell: a breadth-first walk over the
 * window, 4 ways; water and flooded ground cost the same, it wades or swims there): the cell and its distance (m), or null
 * (nothing dry in the window). A dry start is its own answer at 0.
 */
export function floodEscape(site: FloodSite, k: number, level: number): { cell: number; metres: number } | null {
  const ok = (c: number) => site.code[c] !== CODE_SEA && floodDry(site, c, level);
  if (ok(k)) return { cell: k, metres: 0 };
  const dist: number[] = [];
  dist[k] = 0;
  const q = [k];
  const nb: number[] = [0, 0, 0, 0];
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    const m = neighbours4(site, c, nb);
    for (let b = 0; b < m; b++) {
      const r = nb[b];
      if (dist[r] !== undefined) continue;
      dist[r] = dist[c] + 1;
      if (ok(r)) return { cell: r, metres: dist[r] * site.cell };
      q.push(r);
    }
  }
  return null;
}

/**
 * Metres from the site's reach to every cell its peak water covers (a breadth-first walk from the reach over the flooded
 * cells, 4 ways); -1 elsewhere. For the current (floodCurrent).
 */
export function floodFromReach(site: FloodSite, level: number): number[] {
  const n = site.w * site.h;
  const dist: number[] = [];
  const q: number[] = [];
  for (let k = 0; k < n; k++) {
    if (site.code[k] === CODE_RIVER) {
      dist.push(0);
      q.push(k);
    } else dist.push(-1);
  }
  const nb: number[] = [0, 0, 0, 0];
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    const m = neighbours4(site, c, nb);
    for (let b = 0; b < m; b++) {
      const r = nb[b];
      if (dist[r] >= 0 || !floodCovers(site, r, level)) continue;
      dist[r] = dist[c] + site.cell;
      q.push(r);
    }
  }
  return dist;
}

/** The current at the peak (m/s) at `metres` from the reach: strongest in the channel, gone CURRENT_REACH out; a lake's barely. */
export function floodCurrent(site: FloodSite, metres: number): number {
  if (metres < 0) return 0;
  const c = CURRENT * (1 - smooth(metres / CURRENT_REACH));
  return site.still ? c * LAKE_CURRENT : c;
}
