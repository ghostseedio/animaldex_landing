/**
 * The way an ordered animal goes: straight there where nothing stands between, else round it. An order's walk is steered at
 * its goal (`autopilot.ts` autoInput) and only knows a few detours: sent off through a wood or past a wall it stood at the
 * first trunk until its time was up. Here the spots it goes by are found first, on the same rules its every step is judged by
 * (`rules.ts` pathVerdict: cells, water, pens, the solids its body would touch), and the whole way is walked once beforehand by
 * the same mover (`stoppedAt`), so what is told as "on its way" gets there. Pure; only for orders (a handful a minute).
 */
import {AUTO_DT, autoInput, newPlan, standable, type AutoPlan} from "@/ark-control/autopilot";
import {SOLID_PAD_M, startMover, stepMover, type ControlInput} from "@/ark-control/movement";
import {cellAllows, pathVerdict, restingY, stepLimits, surfaceY, swimBand, waterModeFor, type AnimalFacts} from "@/ark-control/rules";
import type {Mode} from "@/ark-control/protocol";
import type {Abilities} from "@/ark-control/species";
import {Atlas, type Terrain, type TerrainCell} from "@/ark-control/terrain";

export type WayContext = {terrain: Terrain; a: Abilities; facts: AnimalFacts};
export type Spot = {x: number; z: number};
/** The spots it goes by on the way (none: straight there), and the whole way's length (m). */
export type Way = {via: Spot[]; m: number};

/** The most spots one search looks at, and how far round it goes: this many times the straight way, or this much more (m). */
const WAY_NODES = 700;
const ROUND = 2.2;
const ROUND_M = 12;
/** Water it could cross counts this much longer than ground: round a pond rather than through it, unless that is far. */
const WET_COST = 2;
/** Its way keeps this much more off every solid (m) than its steps must (`movement.ts` SOLID_PAD_M): a walk that only just fits past a trunk is stopped at it. */
const WAY_PAD_M = 0.05;

/** The spots kept in mind while one order is planned (a power of two). */
const KEPT_SPOTS = 1 << 14;
const REMEMBERED = new WeakSet<object>();

/**
 * The same ground, each spot worked out once, for as long as one order is planned: a line looked at bit by bit and a walk gone
 * through beforehand ask for the same spots many times over, and beside a rainforest tree's roots each one is dear. (Whatever
 * logging fells changes the island between two plans, never within one.)
 */
export function remembered(terrain: Terrain, looks: number = LOOK_MOST): Terrain {
    if (REMEMBERED.has(terrain)) return terrain;
    const xs = new Float64Array(KEPT_SPOTS).fill(Number.NaN);
    const zs = new Float64Array(KEPT_SPOTS);
    const cells = new Array<TerrainCell | null>(KEPT_SPOTS);
    const slot = (x: number, z: number) => (Math.imul((x * 4096) | 0, 73856093) ^ Math.imul((z * 4096) | 0, 19349663)) & (KEPT_SPOTS - 1);
    const cell = (x: number, z: number): TerrainCell | null => {
        const k = slot(x, z);
        if (xs[k] === x && zs[k] === z) return cells[k];
        const c = terrain.cell(x, z);
        xs[k] = x;
        zs[k] = z;
        return (cells[k] = c);
    };
    const atlas = Object.getPrototypeOf(terrain) === Atlas.prototype ? (terrain as Atlas) : null;
    const depthAt = atlas ? (x: number, z: number) => atlas.storedDepth(x, z) : undefined;
    const kept = Object.create(terrain, {cell: {value: cell}, depthAt: {value: depthAt}, looking: {value: {left: looks}}}) as Terrain;
    REMEMBERED.add(kept);
    return kept;
}

/**
 * How much one plan may look (a bit of a line and a step of a trial walk count one each). The live room plans between two
 * steps of everybody it steers: a search that would go on for seconds among boulders ends here, with the ways it has found.
 * Counted, never timed: the same order finds the same way on every machine.
 */
const LOOK_MOST = 3000;
/** Counts what is looked at now; false: this plan has looked enough. */
export function look(terrain: Terrain): boolean {
    const {looking} = terrain as {looking?: {left: number}};
    return !looking || looking.left-- > 0;
}
/** How much this plan has looked so far (tests, tools). */
export const lookedSoFar = (terrain: Terrain): number => LOOK_MOST - ((terrain as {looking?: {left: number}}).looking?.left ?? LOOK_MOST);

/** How finely a line looks at the drawn rocks (m): each spot of them this wide, and one this often along it. */
const ROCK_M = 0.04;
const ROCK_EVERY_M = 0.08;
const ROUGH = new WeakMap<Terrain, Terrain>();
type RockSpans = Array<{id: string; lo: number; hi: number}>;
const NO_ROCK: RockSpans = [];

/**
 * The ground its lines are looked at on: the drawn rocks read every `ROCK_M`, each spot once. A line is only a proposal (its
 * walk is gone through on the ground as it is, `stoppedAt`), and a search looks along hundreds of them over the same boulders,
 * where the rules read the rock every 2 cm at six spots of the body.
 */
function rough(terrain: Terrain): Terrain {
    const {rocks} = terrain;
    if (!rocks) return terrain;
    let out = ROUGH.get(terrain);
    if (out) return out;
    const seen = new Map<number, RockSpans>();
    const spans = (x: number, z: number, visit: (id: string, lo: number, hi: number) => void, ground?: number): void => {
        const i = Math.round(x / ROCK_M);
        const j = Math.round(z / ROCK_M);
        const key = (i + 0x100000) * 0x200000 + (j + 0x100000);
        let at = seen.get(key);
        if (!at) {
            const found: RockSpans = [];
            rocks.spans(i * ROCK_M, j * ROCK_M, (id, lo, hi) => found.push({id, lo, hi}), ground);
            seen.set(key, (at = found.length ? found : NO_ROCK));
        }
        for (const s of at) visit(s.id, s.lo, s.hi);
    };
    out = Object.create(terrain, {rocks: {value: Object.create(rocks, {spans: {value: spans}, lookEvery: {value: ROCK_EVERY_M}})}}) as Terrain;
    ROUGH.set(terrain, out);
    return out;
}

/** The ground a plan looks for its ways on, and tries them on (`remembered`, `rough`). */
export const looked = (terrain: Terrain): Terrain => (REMEMBERED.has(terrain) ? rough(terrain) : terrain);

/** How it goes over this cell (on its feet, wading, paddling), or null: not at all. Land first: `wet` lets it into water it may swim or wade. */
export function footing(g: WayContext, cell: TerrainCell | null): Mode | null {
    if (!cell) return null;
    const dry: boolean = standable(g.a, g.facts, cell);
    if (dry) return "ground";
    if (cell.depth <= 0) return null;
    const mode = waterModeFor(g.a, cell);
    if (mode === "wade") return cellAllows(g.a, g.facts, "wade", cell, cell.height, cell.height).ok ? mode : null;
    if (mode === "paddle" && (g.a.canSwim || g.a.paddleReach >= 1000)) return cellAllows(g.a, g.facts, "paddle", cell, restingY(g.a, "paddle", cell, cell.height, cell.height), cell.height).ok ? mode : null;
    if (mode === "swim") return cellAllows(g.a, g.facts, "swim", cell, swimY(g.a, cell), cell.height).ok ? mode : null;
    return null;
}

/** How high a fish keeps on its way (m): just under the surface, where the water is deepest under it. */
export function swimY(a: Abilities, cell: TerrainCell): number {
    return swimBand(a, surfaceY(cell), cell.depth, cell.height).top;
}

function end(g: WayContext, at: Spot & {y?: number}, mode: Mode): {x: number; y: number; z: number; mode: Mode} {
    if (at.y !== undefined) return {x: at.x, y: at.y, z: at.z, mode};
    const h = g.terrain.height(at.x, at.z);
    const cell = g.terrain.cell(at.x, at.z);
    return {x: at.x, y: cell && mode === "paddle" ? restingY(g.a, mode, cell, h, h) : cell && mode === "swim" ? swimY(g.a, cell) : h, z: at.z, mode};
}

/** What a body beside it starts as good as in, that the rules then let it pass whole (`rules.ts` pathVerdict: out of what it is in). */
const BESIDE: ReadonlySet<string> = new Set(["trunk", "post", "shrub", "fence", "hay"]);
/** A line is looked at in bits this long (m): over a whole hill's length the rules take every rock lower than its end for its floor. */
const BIT_M = 1.2;
/** Its feet find it steep where the ground rises over this many metres more than its kind goes up (`movement.ts` tryStep). */
const RISE_M = 0.3;

/**
 * Whether it can go straight from one spot to the other, a bit at a time as it will walk it. `from.y`: its height there
 * (indoors, on a wall), absent: the ground's. `leaves`: it stands there now, maybe at a trunk's foot (not a spot its way was
 * already found through).
 */
export function clearLine(g: WayContext, from: Spot & {y?: number}, to: Spot, leaves = true): boolean {
    const {a, facts} = g;
    const terrain = looked(g.terrain);
    const there = footing(g, terrain.cell(to.x, to.z));
    if (!there) return false;
    // (Where it stands is where it stands: a start its own cell would refuse (indoors, on a rug's edge) is still a start.)
    const here = footing(g, terrain.cell(from.x, from.z)) ?? "ground";
    let at = end(g, here === "swim" ? {x: from.x, z: from.z} : from, here);
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    const up = stepLimits(a, facts.zone).up;
    const bits = Math.max(1, Math.ceil(d / BIT_M));
    for (let k = 1; k <= bits; k++) {
        if (!look(terrain)) return false;
        const x = from.x + ((to.x - from.x) * k) / bits;
        const z = from.z + ((to.z - from.z) * k) / bits;
        const mode = k === bits ? there : footing(g, terrain.cell(x, z));
        if (!mode) return false;
        const next = end(g, {x, z}, mode);
        const first = k === 1 && leaves;
        if (pathVerdict(a, facts, terrain, at, next, first ? SOLID_PAD_M : WAY_PAD_M) !== null) return false;
        if (mode === "ground" && at.mode === "ground" && !(first && from.y !== undefined) && steep(terrain, at, next, up)) return false;
        // (Beside a trunk it counts as in it, and would be let straight through: a step on, it must be clear of it.)
        if (k < bits && terrain.solids?.touching(x, z, next.y, {radius: a.radius + SOLID_PAD_M, height: a.height}).some((s) => BESIDE.has(s.kind))) return false;
        at = next;
    }
    return true;
}

/** Whether the ground rises faster on this bit than its kind goes up, anywhere along it. */
function steep(terrain: Terrain, from: Spot & {y: number}, to: Spot, up: number): boolean {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    const n = Math.max(1, Math.round(d / RISE_M));
    let h = terrain.height(from.x, from.z);
    for (let k = 1; k <= n; k++) {
        const next = terrain.height(from.x + ((to.x - from.x) * k) / n, from.z + ((to.z - from.z) * k) / n);
        if ((next - h) / Math.max(d / n, 0.05) > up) return true;
        h = next;
    }
    return false;
}

/** Its walks by these spots, as an order steers them (`order-plans.ts` orderInput): this near a spot it turns to the next. */
export const VIA_NEAR_M = 0.6;
/** One tick's stick on the walk to `to` by `via` (`at` the spot it is going to): `autopilot.ts`, on its feet. */
export function walkInput(walk: AutoPlan | null, at: number, via: readonly Spot[], to: Spot & {r: number}, pace: number | undefined, pose: Spot, refused: boolean): {walk: AutoPlan; at: number; input: ControlInput} {
    let on = at;
    let plan = walk;
    while (on < via.length && Math.hypot(via[on].x - pose.x, via[on].z - pose.z) <= VIA_NEAR_M) {
        on++;
        plan = null;
    }
    const by = on < via.length;
    const goal = by ? {...via[on], r: VIA_NEAR_M * 0.5} : to;
    plan ??= newPlan({intent: "order", x: goal.x, z: goal.z, r: goal.r}, pose, pace, by);
    const r = autoInput(plan, pose, refused);
    return {walk: r.plan, at: on, input: {...r.input, feet: true}};
}

/** The longest one of its walks is walked through beforehand (s). */
const TRIAL_S = 120;
/** ... by the steps it will really take, or, for one slower than that, by steps this long (m), no longer than this each (s). */
const TRIAL_STEP_M = 0.05;
const TRIAL_DT_MOST = 1;

/**
 * Its walk there by these spots, walked once beforehand, unseen, by its own mover: what the rules' lines can't tell (a boulder it
 * gets up on and not down from, a bank too steep the way it comes to it) stops it here, not in front of everybody. Null: it
 * gets there; else where it was stopped.
 */
function stoppedAt(g: WayContext, from: Spot & {y?: number}, via: readonly Spot[], to: Spot & {r: number}): Spot | null {
    const ctx = {a: g.a, facts: g.facts, terrain: looked(g.terrain), sig: null};
    const first = via[0] ?? to;
    const start = end(g, from, footing(g, g.terrain.cell(from.x, from.z)) ?? "ground");
    let m = startMover({...start, yaw: Math.atan2(first.x - from.x, first.z - from.z)}, ctx);
    const pace = m.mode === "paddle" ? g.a.paddle : m.mode === "swim" ? g.a.swimCruise : g.a.walk;
    // (A step a few centimetres long: a beetle's walk is not looked at a millimetre at a time.)
    const dt = Math.min(Math.max(AUTO_DT, TRIAL_STEP_M / Math.max(pace, 1e-3)), TRIAL_DT_MOST);
    let walk: AutoPlan | null = null;
    let at = 0;
    for (let t = 0; t < TRIAL_S; t += dt) {
        const r = walkInput(walk, at, via, to, pace * 0.8, m, m.blocked !== null);
        walk = r.walk;
        at = r.at;
        if (walk.outcome === "arrived" && at >= via.length) return null;
        // (Looked enough: as far as it got, its way is good.)
        if (!look(g.terrain)) return null;
        if (walk.outcome !== null) break;
        m = stepMover(m, r.input, dt, ctx);
    }
    const aim = via[at] ?? to;
    const d = Math.hypot(aim.x - m.x, aim.z - m.z) || 1;
    // (What stopped it is ahead of it.)
    const ahead = Math.min(d, g.a.radius + 0.35);
    return {x: m.x + ((aim.x - m.x) / d) * ahead, z: m.z + ((aim.z - m.z) / d) * ahead};
}

/** Ways found already, by the goal they lead to (the same order asks for one more than once). */
const FOUND = new WeakMap<object, {terrain: Terrain; x: number; z: number; way: Way | null}>();
/** How often it looks for another way round where its trial walk was stopped. */
const TRIES = 3;

/** The way from one spot to within `to.r` of another that its own mover gets through, or null: none near enough to the straight one. */
export function wayTo(g: WayContext, from: Spot & {y?: number}, to: Spot & {r: number}): Way | null {
    const known = FOUND.get(to);
    if (known && known.terrain === g.terrain && known.x === from.x && known.z === from.z) return known.way;
    let way: Way | null = clearLine(g, from, to) ? {via: [], m: Math.hypot(to.x - from.x, to.z - from.z)} : null;
    const shut: Spot[] = [];
    for (let k = 0; k < TRIES; k++) {
        way ??= wayRound(g, from, to, shut);
        const stopped = way && stoppedAt(g, from, way.via, to);
        if (!stopped) break;
        shut.push(stopped);
        way = null;
    }
    FOUND.set(to, {terrain: g.terrain, x: from.x, z: from.z, way});
    return way;
}

/** The shortest way round (A* over spots a body's step or a metre apart), past the spots it was stopped at before. */
function wayRound(g: WayContext, from: Spot & {y?: number}, to: Spot & {r: number}, shut: readonly Spot[]): Way | null {
    const straight = Math.hypot(to.x - from.x, to.z - from.z);
    const step = Math.max(0.25, Math.min(1, straight / 6));
    const most = Math.max(straight * ROUND, straight + Math.min(ROUND_M, straight * 6));
    // (One entry each time a spot is reached. Whether it can go there from `by` is looked at when the entry is the next best, not
    // before: most of them never are.)
    type Node = {i: number; j: number; x: number; z: number; g: number; f: number; by: Node | null};
    const key = (i: number, j: number) => (i + 5000) * 10_000 + (j + 5000);
    const start: Node = {i: 0, j: 0, x: from.x, z: from.z, g: 0, f: straight, by: null};
    const done = new Set<number>();
    const open: Node[] = [start];
    const foot = new Map<number, Mode | null>();
    let looked = 0;
    let goal: Node | null = null;
    while (open.length && looked < WAY_NODES) {
        const at = nextBest(open);
        const own = key(at.i, at.j);
        if (done.has(own)) continue;
        if (at.by && !clearLine(g, at.by === start ? from : at.by, at, at.by === start)) continue;
        done.add(own);
        looked++;
        const left = Math.hypot(to.x - at.x, to.z - at.z);
        // (Near enough to see it from here: the last bit straight.)
        if (left <= Math.max(to.r, step * 0.75) || (left <= step * 4 && clearLine(g, at === start ? from : at, to, at === start))) {
            goal = at;
            break;
        }
        for (let di = -1; di <= 1; di++) {
            for (let dj = -1; dj <= 1; dj++) {
                if (!di && !dj) continue;
                const i = at.i + di;
                const j = at.j + dj;
                const id = key(i, j);
                if (done.has(id)) continue;
                const x = from.x + i * step;
                const z = from.z + j * step;
                let mode = foot.get(id);
                if (mode === undefined) foot.set(id, (mode = footing(g, g.terrain.cell(x, z))));
                if (!mode || shut.some((p) => Math.hypot(p.x - x, p.z - z) < step * 0.75)) continue;
                const cost = at.g + step * (di && dj ? Math.SQRT2 : 1) * (mode === "ground" ? 1 : WET_COST);
                const f = cost + Math.hypot(to.x - x, to.z - z);
                if (f <= most * 1.02) waiting(open, {i, j, x, z, g: cost, f, by: at});
            }
        }
    }
    if (!goal) return null;
    const spots: Spot[] = [];
    for (let n: Node | null = goal; n; n = n.by) spots.unshift({x: n.x, z: n.z});
    // (Only the corners: from each spot on to the farthest one it can go to straight, by strides that double, then halve.)
    const all: Spot[] = [...spots, {x: to.x, z: to.z}];
    const via: Spot[] = [];
    let m = 0;
    for (let k = 0; k < all.length - 1; ) {
        let next = k + 1;
        for (let stride = 1, grows = true; stride >= 1; stride = grows ? stride * 2 : Math.floor(stride / 2)) {
            const far = Math.min(next + stride, all.length - 1);
            if (far > next && clearLine(g, k === 0 ? from : all[k], all[far], k === 0)) next = far;
            else grows = false;
        }
        m += Math.hypot(all[next].x - all[k].x, all[next].z - all[k].z);
        if (next < all.length - 1) via.push(all[next]);
        k = next;
    }
    return {via, m};
}

/** The entries waiting, the best first (a binary heap by `f`). */
function waiting<T extends {f: number}>(heap: T[], node: T): void {
    let k = heap.push(node) - 1;
    while (k > 0) {
        const up = (k - 1) >> 1;
        if (heap[up].f <= node.f) break;
        heap[k] = heap[up];
        k = up;
    }
    heap[k] = node;
}
function nextBest<T extends {f: number}>(heap: T[]): T {
    const best = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
        let k = 0;
        for (;;) {
            let low = 2 * k + 1;
            if (low >= heap.length) break;
            if (low + 1 < heap.length && heap[low + 1].f < heap[low].f) low++;
            if (last.f <= heap[low].f) break;
            heap[k] = heap[low];
            k = low;
        }
        heap[k] = last;
    }
    return best;
}
