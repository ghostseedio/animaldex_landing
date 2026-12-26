/**
 * The hunter in an order's film (owner 2026-12-26: "if it's regarding running away from a predator that it shows the predator in the video
 * so like 'run away' order actually shows the animal running away from it").
 *
 * The engine opened a danger: this hunter, from there, so far off (`OrderClaim.hunter`, its own peril's). The hunter has no session in the
 * live room, so no pose of it was ever recorded. What is written here is the danger as the engine has it, set out round the poses the
 * animal REALLY made: the hunter starts where the engine measured it (`hunterStart`) and comes by its own kind's legs, wings or fins, on
 * ground it can stand on, along the way the animal took (`hunterWay`). It never decides anything:
 *
 * - it is never drawn catching the animal unless the engine ended the session with a catch (`reason: "caught"`);
 * - a flight ends with it falling behind and giving up, in view; a hiding with it searching and passing on; a threat with the two of them
 *   standing off, nobody the winner;
 * - no danger in the claim: no hunter anywhere, the film is what it always was.
 *
 * Pure and deterministic: the claim, the terrain, the two kinds and the animal's own poses. No clock, no Math.random.
 */
import type {Clip, Mode, ReleaseReason} from "@/ark-control/protocol";
import {ringSearch} from "@/ark-control/autopilot";
import {clearLine, footing, remembered, swimY, wayTo, type Spot, type WayContext} from "@/ark-control/order-way";
import {orderUnit, type OrderClaimHunter} from "@/ark-control/order-plans";
import {gaitAtSpeed} from "@/ark-control/movement";
import {flightFloorY, restingY, type AnimalFacts} from "@/ark-control/rules";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import type {Terrain} from "@/ark-control/terrain";

/** Who hunts it in this order's film, and where it stands as the order begins (`d`: how far off the engine measured it, m). */
export type OrderHunter = {animal: string; slug: string; zone: string; d: number | null; x: number; z: number; /** No way was found from there to the animal: it comes as far as it gets. */ shut?: true};
export type HunterPose = {t: number; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; mode: Mode; clip: Clip};
/** How it hunts here: after a flight, looking for one in hiding, or in front of one that stands up to it. */
export type HunterHow = "chase" | "search" | "face";

/** Its poses, so often a second. */
export const HUNTER_HZ = 5;
/** The farthest off it starts (m), and the farthest in its own body lengths: a smaller one couldn't be made out, so it starts nearer, on the same side. */
export const HUNTER_FAR_M = 40;
export const HUNTER_FAR_L = 25;
const DT = 0.1;

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** The nearest it is ever drawn to the animal it didn't catch, middle to middle (m): their two halves and most of a body of air between. */
export function hunterGap(hunter: Pick<Abilities, "D">, prey: Pick<Abilities, "D">): number {
    return 0.5 * (hunter.D + prey.D) + 0.7 * Math.max(hunter.D, prey.D) + 0.3;
}

/** Whether it comes through the air: a raptor, an owl, a small flying hunter; a heron, a stork or a pelican comes on its feet or afloat. */
export function huntsOnTheWing(a: Abilities): boolean {
    return a.canFly && a.flyCruise > 0 && (a.walk < 0.15 || (!a.canSwim && (a.diver || a.D < 0.7)));
}

const contextOf = (terrain: Terrain, a: Abilities, h: Pick<OrderHunter, "animal" | "slug" | "zone">): WayContext => ({terrain, a, facts: {id: h.animal, slug: h.slug, zone: h.zone as AnimalFacts["zone"], area: null, enclosure: null, pen: null}});

/** How much it may look for a hunter's way round (`remembered`). */
const HUNTER_LOOKS = 1500;

/**
 * Where its hunter is as the order begins: from the side the engine has it on, as far off as it measured, on ground (or water) its kind can
 * stand in with a way to the animal; a little round that side when nothing there will do. Null: nowhere, or no kind.
 */
export function hunterStart(terrain: Terrain, from: Spot, prey: Abilities, c: OrderClaimHunter, orderId: string): OrderHunter | null {
    if (!c.slug || !c.zone) return null;
    const a = abilitiesOf(c.slug);
    const at = c.x !== null && c.z !== null ? {x: c.x, z: c.z} : null;
    const off = at ? dist(at, from) : 0;
    const side = at && off > 0.5 ? Math.atan2(at.x - from.x, at.z - from.z) : orderUnit(`hunter|${orderId}`) * 2 * Math.PI;
    const least = hunterGap(a, prey) * 1.7;
    const d = Math.max(Math.min(c.d ?? (at ? off : 15), HUNTER_FAR_M, Math.max(HUNTER_FAR_L * a.D, least)), least);
    const hunter = {animal: c.animalId, slug: c.slug, zone: c.zone, d: c.d};
    const spot = (turn: number, share: number) => ({x: from.x + Math.sin(side + turn) * d * share, z: from.z + Math.cos(side + turn) * d * share});
    if (huntsOnTheWing(a)) {
        const p = [0, 0.4, -0.4, 0.8, -0.8].map((turn) => spot(turn, 1)).find((q) => terrain.cell(q.x, q.z) !== null);
        return p ? {...hunter, ...p} : null;
    }
    const g = contextOf(remembered(terrain), a, hunter);
    const stands = (x: number, z: number) => footing(g, g.terrain.cell(x, z)) !== null && dist({x, z}, from) >= least * 0.9 && dist({x, z}, from) <= Math.max(d * 1.3, least * 1.3);
    const found: Spot[] = [];
    // (In sight of it first: nothing between the two.)
    for (const share of [1, 0.75]) {
        for (const turn of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
            const p = ringSearch(spot(turn, share), Math.max(1, Math.min(4, d * 0.2)), stands);
            if (!p) continue;
            if (clearLine(g, p, from)) return {...hunter, ...p};
            if (found.length < 3) found.push(p);
        }
    }
    // (Between two steps of everybody the room steers: a short look for a way round, never a second plan's worth of it.)
    const again = {...g, terrain: remembered(terrain, HUNTER_LOOKS)};
    for (const p of found) if (wayTo(again, p, {...from, r: Math.max(1, hunterGap(a, prey) * 0.8)})) return {...hunter, ...p};
    if (found[0]) return {...hunter, ...found[0], shut: true};
    const any = ringSearch(from, HUNTER_FAR_M, stands);
    return any ? {...hunter, ...any, shut: true} : null;
}

/** How it hunts, from what the animal was told to do. */
export function hunterHow(plan: {kind: string; act: string}): HunterHow {
    if (plan.kind === "display" || plan.kind === "turn_back" || plan.act === "fight") return "face";
    return plan.act === "hide" || plan.act === "go_to" ? "search" : "chase";
}

export type HunterWayIn = {
    terrain: Terrain;
    hunter: OrderHunter;
    how: HunterHow;
    prey: Abilities;
    /** The animal's own accepted poses, in time order (`t` ms from the film's start). */
    trail: ReadonlyArray<{t: number; x: number; y: number; z: number; mode: Mode}>;
    /** The film's end (ms), and why the session ended: only "caught" ever ends at the animal. */
    end: number;
    reason: ReleaseReason;
};

/** Where the animal was at a moment (between two of its poses; before and after them, the nearest). */
function preyAt(trail: HunterWayIn["trail"], ms: number, hint: {i: number}): {x: number; y: number; z: number; mode: Mode} {
    let i = hint.i;
    while (i + 1 < trail.length && trail[i + 1].t <= ms) i++;
    hint.i = i;
    const a = trail[i], b = trail[Math.min(i + 1, trail.length - 1)];
    const k = b.t > a.t ? clamp((ms - a.t) / (b.t - a.t), 0, 1) : 0;
    return {x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, mode: a.mode};
}

/** When its flight begins and is over (ms): the first and the last it really moves (a pivot on the spot is none). */
function flight(trail: HunterWayIn["trail"], D: number): {from: number; to: number} {
    let from = -1, to = -1;
    for (let i = 5; i < trail.length; i++) {
        const v = Math.hypot(trail[i].x - trail[i - 5].x, trail[i].z - trail[i - 5].z) / Math.max((trail[i].t - trail[i - 5].t) / 1000, 0.05);
        if (v < Math.max(0.1, 0.3 * D)) continue;
        if (from < 0) from = trail[i - 5].t;
        to = trail[i].t;
    }
    return {from, to};
}

/** Its way through the film: poses at `HUNTER_HZ`, from 0 to `end`. Empty: nothing to come after. */
export function hunterWay(o: HunterWayIn): HunterPose[] {
    if (!o.trail.length || !(o.end > 0)) return [];
    const a = abilitiesOf(o.hunter.slug);
    return huntsOnTheWing(a) ? onTheWing(o, a) : onFoot(o, a);
}

/** How near one that looks for the animal comes to where it hides (m). */
const searchClear = (gap: number) => Math.max(gap * 1.4, Math.min(gap * 2.6, 4));

/**
 * The way of one that looks for the animal: round to where nothing solid stands between it and the cover any more (it, and who watches the
 * film, would see nothing from behind a rock), then toward it; the spot nearest to the way it came. Null: no such way.
 */
function roundCover(g: WayContext, start: Spot, cover: Spot, clear: number): Spot[] | null {
    const came = Math.atan2(start.x - cover.x, start.z - cover.z);
    const free = (p: Spot) => clearLine(g, p, {x: p.x + (cover.x - p.x) * 0.75, z: p.z + (cover.z - p.z) * 0.75}, false);
    for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8]) {
        const spot = {x: cover.x + Math.sin(came + off) * clear, z: cover.z + Math.cos(came + off) * clear};
        if (!footing(g, g.terrain.cell(spot.x, spot.z)) || !free(spot)) continue;
        const way = wayTo(g, start, {...spot, r: 0.4});
        if (way) return [...way.via, spot, {x: spot.x + (cover.x - spot.x) * 0.3, z: spot.z + (cover.z - spot.z) * 0.3}].map((p) => ({x: p.x, z: p.z}));
    }
    return null;
}

/** On its legs, afloat or swimming: along a line its own kind can go, after the animal's own way. */
function onFoot(o: HunterWayIn, a: Abilities): HunterPose[] {
    const {trail, hunter, how, prey, end} = o;
    const g = contextOf(remembered(o.terrain), a, hunter);
    const first = trail[0], last = trail[trail.length - 1];
    const gap = hunterGap(a, prey);
    const caught = o.reason === "caught";
    // MARK: its line: to where the animal was, then where the animal went (`at`: how far along the line the animal's own poses are).
    const line: Spot[] = [{x: hunter.x, z: hunter.z}];
    const long: number[] = [0];
    const add = (p: Spot) => {
        long.push(long[long.length - 1] + dist(line[line.length - 1], p));
        line.push(p);
    };
    // (As far straight on as its kind can go, a bit at a time.)
    const creep = (to: Spot): boolean => {
        const from = line[line.length - 1];
        const d = dist(from, to);
        for (let k = 1, n = Math.max(1, Math.ceil(d)); k <= n; k++) {
            const p = {x: from.x + ((to.x - from.x) * k) / n, z: from.z + ((to.z - from.z) * k) / n};
            if (!clearLine(g, line[line.length - 1], p, line.length === 1)) return false;
            add(p);
        }
        return true;
    };
    const start = {x: first.x, z: first.z};
    let open = true;
    if (clearLine(g, line[0], start)) add(start);
    else {
        const way = hunter.shut ? null : wayTo(g, line[0], {...start, r: Math.max(1, gap * 0.8)});
        if (way) {
            for (const v of way.via) add(v);
            add(start);
        } else open = creep(start);
    }
    /** The animal's poses along the line: by its trail's own marks. */
    const marks: Array<{t: number; s: number}> = [{t: first.t, s: open ? long[long.length - 1] : Infinity}];
    if (open && how !== "face") {
        let from = first;
        const step = Math.max(1, prey.D, a.D * 0.4);
        // (One that looks for it goes round what the animal slipped behind, by a way its own body gets through.)
        const round = how === "search" && dist(start, last) > searchClear(gap) ? roundCover(g, start, last, searchClear(gap)) : null;
        if (round) for (const p of round) add(p);
        else for (const p of trail) {
            if (dist(p, from) < step && p !== last) continue;
            if (dist(p, from) < 0.05) continue;
            if (!clearLine(g, line[line.length - 1], p, false)) {
                creep(p);
                break;
            }
            add({x: p.x, z: p.z});
            marks.push({t: p.t, s: long[long.length - 1]});
            from = p;
        }
    }
    const whole = long[long.length - 1];
    const alongAt = (ms: number): number => {
        let k = marks.length - 1;
        while (k > 0 && marks[k].t > ms) k--;
        const m = marks[k], n = marks[k + 1];
        return !n ? m.s : m.s + (n.s - m.s) * clamp((ms - m.t) / Math.max(n.t - m.t, 1), 0, 1);
    };
    let seg = 0;
    const spotAt = (s: number): Spot & {yaw: number} => {
        while (seg < line.length - 2 && s > long[seg + 1]) seg++;
        while (seg > 0 && s < long[seg]) seg--;
        const p = line[seg], q = line[Math.min(seg + 1, line.length - 1)];
        const k = clamp((s - long[seg]) / Math.max((long[seg + 1] ?? long[seg]) - long[seg], 1e-6), 0, 1);
        return {x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, yaw: Math.atan2(q.x - p.x, q.z - p.z)};
    };
    // MARK: how it goes
    const walk = Math.max(a.walk, 0.02), rush = Math.max(a.sprint, a.run, walk * 1.6);
    const paceIn = (mode: Mode, most: number) => (mode === "ground" ? most : mode === "wade" ? Math.min(most, Math.max(walk, a.run * 0.6)) : Math.max(a.swim, a.paddle, a.swimCruise, 0.2));
    const run = flight(trail, prey.D);
    const secs = end / 1000;
    /** Where one that looks for the animal stops: short of its cover, so it never stands on it. */
    const cover = {x: last.x, z: last.z};
    let stopAt = whole;
    if (how === "search") {
        const clear = searchClear(gap);
        for (let s = 0; s <= whole; s += 0.25) {
            if (dist(spotAt(s), cover) >= clear * 0.97) continue;
            stopAt = Math.max(0, s - 0.25);
            break;
        }
    } else if (how === "face") stopAt = Math.max(0, whole - gap * 1.15);
    const goes = how === "search" ? clamp(stopAt / (secs * 0.42), walk * 0.7, rush * 0.7) : how === "face" ? clamp(stopAt / (secs * 0.4), walk, rush) : rush;
    const out: HunterPose[] = [];
    const hint = {i: 0};
    let s = 0, v = 0, yaw = Math.atan2(first.x - hunter.x, first.z - hunter.z);
    let phase: "come" | "stand" | "leave" = "come";
    let since = 0;
    /** One that passes on: its line from where it stood. */
    let on: {from: Spot; yaw: number; m: number; s: number} | null = null;
    let at: Spot = line[0];
    for (let n = 0; n * DT <= secs + 1e-6; n++) {
        const ms = n * DT * 1000;
        const p = preyAt(trail, ms, hint);
        const here = footing(g, g.terrain.cell(at.x, at.z)) ?? "ground";
        const near = dist(at, p);
        let want = 0;
        if (phase === "come") {
            if (how === "chase") {
                // (It gives up a moment before the animal stops running, or once that is out of its reach: up in the air, up a tree.)
                const ground = g.terrain.height(p.x, p.z);
                const gone = (p.mode === "air" && p.y - ground > 2.5 && !caught) || (p.mode === "climb" && near < gap * 1.5);
                const over = !caught && ((run.to >= 0 && ms >= run.to - 700 && ms > run.from + 1200) || gone || s >= whole - 0.05);
                if (over) {
                    phase = "stand";
                    since = ms;
                } else {
                    const left = alongAt(ms);
                    const far = Math.min(Number.isFinite(left) ? left - s : Infinity, near * 1.6);
                    const hold = caught ? Math.max(0.35 * (a.D + prey.D), gap * clamp((end - ms) / 1500, 0, 1)) : gap;
                    want = clamp(((far - hold) / 1.5) + (ms > run.from && run.from >= 0 ? speedAt(trail, ms) : 0), 0, rush);
                    if (near < hold) want = 0;
                }
            } else if (s >= stopAt - 0.03) {
                phase = "stand";
                since = ms;
            } else want = Math.min(goes, Math.max(walk * 0.5, (stopAt - s) * 1.6));
        } else if (phase === "stand" && how !== "face" && ms - since > (how === "search" ? 2600 : 1500)) {
            phase = "leave";
            on = leaving(g, at, how === "search" ? cover : p, how, yaw);
        }
        if (phase === "leave" && on) want = Math.min(walk * 1.1, Math.max(0, on.m - on.s));
        const most = paceIn(here, rush);
        want = Math.min(want, most);
        v = want > v ? Math.min(want, v + (rush / 0.8) * DT) : Math.max(want, v - Math.max(rush / 0.9, 1) * DT);
        // (It never runs into the animal it didn't catch.)
        if (phase !== "leave") {
            s = Math.min(s + v * DT, phase === "come" || how === "chase" ? whole : stopAt);
            const next = spotAt(s);
            if (!caught && dist(next, p) < gap * 0.92 && dist(next, p) < near) {
                s = Math.max(0, s - v * DT);
                v = 0;
            } else at = next;
        } else if (on) {
            on.s = Math.min(on.m, on.s + v * DT);
            at = {x: on.from.x + Math.sin(on.yaw) * on.s, z: on.from.z + Math.cos(on.yaw) * on.s};
        }
        // (Which way it faces: along its way as it goes, at the animal as it stands; one that searches looks about.)
        const ahead = spotAt(Math.min(whole, s + Math.max(0.3, a.D * 0.4)));
        const toPrey = Math.atan2(p.x - at.x, p.z - at.z);
        const look = phase === "leave" && on ? on.yaw : phase === "stand" ? (how === "search" ? toPrey + Math.PI / 2 + Math.sin(((ms - since) / 2600) * 2 * Math.PI) * 0.7 : toPrey) : dist(ahead, at) > 0.05 ? Math.atan2(ahead.x - at.x, ahead.z - at.z) : toPrey;
        const turns = Math.max(1.6, Math.min(a.turnRate, 4)) * DT;
        yaw = wrap(yaw + clamp(wrap(look - yaw), -turns, turns));
        if (n % Math.round(1 / HUNTER_HZ / DT) === 0) out.push({t: Math.round(ms), ...stands(g, at), yaw, pitch: 0, roll: 0, speed: v, clip: clipOf(a, here, v)});
    }
    return out;
}

/** The animal's own speed there (m/s), over half a second. */
function speedAt(trail: HunterWayIn["trail"], ms: number): number {
    const p = preyAt(trail, ms - 250, {i: 0}), q = preyAt(trail, ms + 250, {i: 0});
    return Math.hypot(q.x - p.x, q.z - p.z) / 0.5;
}

/** Off again, past the animal and on, never toward it: a clear line of a few metres. */
function leaving(g: WayContext, at: Spot, from: Spot, how: HunterHow, yaw: number): {from: Spot; yaw: number; m: number; s: number} | null {
    const away = Math.atan2(at.x - from.x, at.z - from.z);
    const side = Math.sign(wrap(yaw - away)) || 1;
    const turns = how === "search" ? [1.25, 1, 0.7, -1, -0.7, 0.3, 0] : [0.7, 1.1, 0.3, -0.7, 0, -1.1];
    for (const m of [12, 6, 3]) {
        for (const turn of turns) {
            const b = away + side * turn;
            if (clearLine(g, at, {x: at.x + Math.sin(b) * m, z: at.z + Math.cos(b) * m})) return {from: at, yaw: b, m, s: 0};
        }
    }
    return null;
}

const clipOf = (a: Abilities, mode: Mode, v: number): Clip => (mode === "swim" ? "swim" : mode === "paddle" ? "paddle" : v < 0.03 ? "idle" : gaitAtSpeed(a, v, "sprint"));

function stands(g: WayContext, p: Spot): {x: number; y: number; z: number; mode: Mode} {
    const cell = g.terrain.cell(p.x, p.z);
    const h = g.terrain.height(p.x, p.z);
    const mode = footing(g, cell) ?? "ground";
    return {x: p.x, y: !cell ? h : mode === "swim" ? swimY(g.a, cell) : restingY(g.a, mode, cell, h, h), z: p.z, mode};
}

/** Through the air: down at the animal, behind it as it goes, then off up and away; round over one that hides or stands up to it. */
function onTheWing(o: HunterWayIn, a: Abilities): HunterPose[] {
    const {trail, hunter, how, prey, end} = o;
    const terrain = remembered(o.terrain);
    const caught = o.reason === "caught";
    const gap = hunterGap(a, prey);
    const run = flight(trail, prey.D);
    const first = trail[0], last = trail[trail.length - 1];
    const secs = end / 1000;
    const floorAt = (x: number, z: number) => {
        const cell = terrain.cell(x, z);
        return cell ? flightFloorY(cell, terrain.height(x, z)) : terrain.height(x, z);
    };
    const start = Math.hypot(first.x - hunter.x, first.z - hunter.z);
    const quick = Math.min(a.fly, Math.max(a.flyCruise, start / 1.6));
    const body = 0.35 + 0.6 * a.D;
    // (Low enough to be in the picture with the animal from the first.)
    const high = clamp(start * 0.22, 0.8, 5);
    // (Round what hides or stands there: as wide as its wings turn, near enough to be seen with it.)
    const ring = Math.max(gap * 1.6, Math.min(a.flyCruise * 0.6, 7));
    const over = clamp(ring * 0.3, body + 0.3, 3);
    const came = Math.atan2(hunter.x - (how === "search" ? last : first).x, hunter.z - (how === "search" ? last : first).z);
    const hint = {i: 0};
    const out: HunterPose[] = [];
    let x = hunter.x, z = hunter.z, y = Math.max(first.y + high, floorAt(hunter.x, hunter.z) + body);
    let yaw = Math.atan2(first.x - x, first.z - z), v = quick * 0.8;
    let off = -1;
    const side = orderUnit(`wing|${hunter.animal}`) < 0.5 ? -1 : 1;
    let tack = side;
    for (let n = 0; n * DT <= secs + 1e-6; n++) {
        const ms = n * DT * 1000;
        const p = preyAt(trail, ms, hint);
        const near = Math.hypot(p.x - x, p.z - z);
        let to = Math.atan2(p.x - x, p.z - z), want = 0, up = 0, bend = Math.max(2.2, a.turnRate);
        if (how === "chase" && off < 0) {
            if (!caught && ((run.to >= 0 && ms >= run.to - 500 && ms > run.from + 1200) || (run.to < 0 && near < gap * 1.3))) off = ms;
            const hold = caught ? gap * clamp((end - ms) / 1500, 0.15, 1) : gap * 1.15;
            want = clamp((near - hold) / 1.2 + (run.from >= 0 && ms > run.from ? speedAt(trail, ms) : 0), 0, a.fly);
            // (Over it where it comes too near: never through the animal it didn't catch.)
            up = Math.max(p.y + prey.height * 0.6 + body + clamp((near - hold) * 0.45, 0, high), caught ? -Infinity : p.y + prey.height * 0.5 + Math.sqrt(Math.max(0, gap * gap - near * near)));
        }
        if (how !== "chase") {
            // (Low to and fro on the side it came from, wide of it, as one that quarters the ground: both stay in one picture.)
            const c = how === "search" ? {x: last.x, z: last.z} : p;
            const far = Math.hypot(x - c.x, z - c.z);
            const goal = {x: c.x + Math.sin(came + tack * 0.75) * ring, z: c.z + Math.cos(came + tack * 0.75) * ring};
            to = Math.atan2(goal.x - x, goal.z - z);
            const short = Math.hypot(goal.x - x, goal.z - z);
            if (short < Math.max(1.2, v * 0.3)) tack = -tack;
            want = far > ring * 1.7 ? quick : Math.min(a.flyCruise * 0.6, ring * 0.9);
            bend = Math.max(bend, 3.2);
            up = Math.max(p.y + over + clamp((far - ring) * 0.3, 0, high), p.y + body);
            if (how === "search" && ms > end * 0.72) off = off < 0 ? ms : off;
        }
        if (off >= 0) {
            // (Up and off: in a wide turn after a chase, else back the way it came.)
            to = how === "chase" ? yaw + side * 0.5 : came + side * 0.4;
            want = a.flyCruise * 0.8;
            bend = how === "chase" ? 0.55 : 1.4;
            up = y + (how === "chase" ? 2.4 : 0.9);
        }
        v = want > v ? Math.min(want, v + a.fly * 1.2 * DT) : Math.max(want, v - a.fly * 1.2 * DT);
        const turn = clamp(wrap(to - yaw), -bend * DT, bend * DT);
        yaw = wrap(yaw + turn);
        x += Math.sin(yaw) * v * DT;
        z += Math.cos(yaw) * v * DT;
        const goalY = Math.max(up, floorAt(x, z) + body);
        const climb = clamp((goalY - y) / 0.5, -Math.max(3, v * 0.7), Math.max(2.4, v * 0.45));
        y = Math.max(y + climb * DT, floorAt(x, z) + body * 0.7);
        if (n % Math.round(1 / HUNTER_HZ / DT) === 0) out.push({t: Math.round(ms), x, y, z, yaw, pitch: 0, roll: clamp((-turn / DT) * 0.25, -0.45, 0.45), speed: v, mode: "air", clip: climb < -0.6 ? "glide" : "flap"});
    }
    return out;
}
