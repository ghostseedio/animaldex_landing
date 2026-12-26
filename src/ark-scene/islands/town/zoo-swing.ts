/**
 * The primate house's swingers (lane ARK-JUNGLE, board 2026-11-20: "zoo primate house swinging"). The hall has its
 * climbing frames (`render/zoo-habitat.ts` climbingFrame: stripped-log posts, a high beam between each two, ropes), and
 * its residents were held on their spots on the floor. Now and then a resident that travels through trees
 * (`canopy-travel.ts`: the gibbons and the orangutan swing arm over arm, the colobus and the sakis leap, the macaques,
 * the capuchins, the lemurs and the marmosets run and bound) goes to the nearest post, climbs it, travels along the
 * frame's high beams the way its kind travels (swinging under them, or along their tops), comes back the same way,
 * climbs down and walks back to its spot. Apes of the ground (the gorillas, the mandrill, the baboons) stay down.
 *
 * Visual only, pure in the shared clock and the animal's id (the same for every viewer): where the resident "is" stays
 * its spot. The route is the canopy travel's own (`planRoute`, `canopyPoseAt`) on holds along the beams.
 */

import {canopyKindOf, canopyPoseAt, planRoute, type Anchor, type CanopyRoute} from "@/ark-scene/canopy-travel";
import {hashString} from "@/ark-scene/world";
import type {SurfaceFrame} from "@/ark-scene/grounding/stand";
import {canHang, travelKind, type LocoCanopy} from "@/ark-scene/locomotion/brachiate";
import {isAwake, sunElevation, type ArkActivity} from "@/lib/ark-daylight";
import {newcomerAwake, type NewcomerHours} from "@/ark-scene/sleep-hours";
import {islandHours} from "@/lib/ark-clock";

type Vec = {x: number; y: number; z: number};
type V3 = [number, number, number];
export type ZooClimb = {a: V3; b: V3; posts: [V3, V3]; feet: [V3, V3]};

/** A slot of the shared clock (s): at most one excursion in each, its own share of them. */
const SLOT = 150;
/** Its walk to the post and its climb (m/s). */
const WALK = 1.0;
const CLIMB = 0.9;
/** Holds along a beam this far apart (m). */
const STEP = 1.3;

const frac = (v: number) => v - Math.floor(v);
const unit = (seed: number, k: number) => frac(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453);
const norm = (v: Vec): Vec => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return {x: v.x / l, y: v.y / l, z: v.z / l};
};
const lerp = (a: Vec, b: Vec, t: number): Vec => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t});
const ease = (t: number) => {
    const k = Math.min(Math.max(t, 0), 1);
    return k * k * (3 - 2 * k);
};
const vec = (v: V3): Vec => ({x: v[0], y: v[1], z: v[2]});

/** The holds along the frames' high beams: under them (a swinger's hand) or on their tops (a runner's or leaper's feet). */
export function beamHolds(climbs: readonly ZooClimb[], under: boolean): Anchor[] {
    const out: Anchor[] = [];
    climbs.forEach((c, i) => {
        const a = vec(c.a);
        const b = vec(c.b);
        const n = Math.max(1, Math.floor(Math.hypot(b.x - a.x, b.z - a.z) / STEP));
        for (let k = 0; k <= n; k++) {
            const p = lerp(a, b, 0.08 + (0.84 * k) / n);
            // (The beam's underside for a hand; its top, a log's width up, for feet.)
            out.push({id: `beam${i}:${k}`, tree: `beam${i}`, x: p.x, y: under ? p.y : p.y + 0.36, z: p.z, nx: 0, ny: under ? -1 : 1, nz: 0, under});
        }
    });
    return out;
}

type Excursion = {route: CanopyRoute; foot: Vec; top: Vec; spot: Vec; walk: number; climb: number; total: number; postOut: Vec};

const plans = new Map<string, Excursion | null>();

/** Its excursion from its spot: to the nearest post, up it, out along the beams and back, down and home. */
function plan(id: string, slug: string, scientific: string | null | undefined, length: number, spot: Vec, climbs: readonly ZooClimb[]): Excursion | null {
    const key = `${id}@${spot.x.toFixed(1)},${spot.z.toFixed(1)}${canHang(slug) ? "#hands" : ""}`;
    if (plans.has(key)) return plans.get(key) ?? null;
    let out: Excursion | null = null;
    // (ARK-CANOPY: under the beams by its hands only when its rig's arms can hold; else along their tops.)
    const found = canopyKindOf(slug, scientific);
    const kind = found ? travelKind(found, slug) : null;
    if (kind && climbs.length) {
        // The nearest post's foot, and its top.
        let best: {foot: Vec; top: Vec; d: number} | null = null;
        for (const c of climbs) {
            for (const j of [0, 1]) {
                const foot = vec(c.feet[j]);
                const d = Math.hypot(foot.x - spot.x, foot.z - spot.z);
                if (!best || d < best.d) best = {foot, top: vec(c.posts[j]), d};
            }
        }
        const under = kind.mode === "brachiate";
        const holds = beamHolds(climbs, under);
        if (best && holds.length) {
            // Its first hold: the beam's nearest to the post's top.
            const home = holds.reduce((h, p) => (Math.hypot(p.x - best!.top.x, p.z - best!.top.z) < Math.hypot(h.x - best!.top.x, h.z - best!.top.z) ? p : h));
            const floor = best.foot.y;
            const route = planRoute(home, holds, [], kind, length, hashString(`${id}#zoo-swing`), () => floor - 1, 4);
            if (route) {
                // (Off the post's side toward the spot: its body against the post, not in it.)
                const postOut = norm({x: spot.x - best.foot.x, y: 0, z: spot.z - best.foot.z});
                const off = 0.3 + length * 0.15;
                const foot = {x: best.foot.x + postOut.x * off, y: floor, z: best.foot.z + postOut.z * off};
                const top = {x: best.top.x + postOut.x * off, y: home.y - length * 0.5, z: best.top.z + postOut.z * off};
                const walk = Math.max(Math.hypot(foot.x - spot.x, foot.z - spot.z) / WALK, 0.5);
                const climb = Math.max((top.y - foot.y) / CLIMB, 1);
                out = {route, foot, top, spot, walk, climb, total: 2 * (walk + climb) + route.seconds, postOut};
            }
        }
    }
    if (plans.size > 128) plans.clear();
    plans.set(key, out);
    return out;
}

/**
 * Its frame now on the frame (the feet's point, its back's way, its head's way), or null: not a kind that travels through
 * trees, asleep, not its turn this slot, or before or after its excursion. `spot`: where it is held on the floor.
 */
export function zooSwingFrame(
    animal: {id: string; model_slug: string; scientific_name?: string | null},
    length: number,
    spot: Vec,
    climbs: readonly ZooClimb[],
    epoch: number,
    awake: boolean
): (SurfaceFrame & {air: boolean; phase: string; arms?: LocoCanopy | null; leap?: number | null; canopy?: boolean}) | null {
    if (!awake || !climbs.length) return null;
    const ex = plan(animal.id, animal.model_slug, animal.scientific_name, length, spot, climbs);
    if (!ex) return null;
    const slot = Math.floor(epoch / SLOT);
    const seed = hashString(`${animal.id}#zoo-swing#${slot}`);
    if (unit(seed, 1) > (ex.route.kind.mode === "brachiate" ? 0.75 : 0.5)) return null;
    const slack = SLOT - ex.total - 6;
    if (slack < 0) return null;
    const t = epoch - slot * SLOT - 3 - slack * unit(seed, 2);
    if (t < 0 || t > ex.total) return null;
    const frame = (p: Vec, n: Vec, f: Vec, air: boolean, phase: string) => {
        const d = f.x * n.x + f.y * n.y + f.z * n.z;
        const tv = norm({x: f.x - d * n.x, y: f.y - d * n.y, z: f.z - d * n.z});
        return {x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z, tx: tv.x, ty: tv.y, tz: tv.z, air, phase};
    };
    const up = {x: 0, y: 1, z: 0};
    const toPost = {x: ex.foot.x - ex.spot.x, y: 0, z: ex.foot.z - ex.spot.z};
    // Walk to the post, climb it (its belly to the post, head up), along the beams, down, and home.
    if (t < ex.walk) return frame(lerp(ex.spot, ex.foot, ease(t / ex.walk)), up, toPost, false, "walk");
    let s = t - ex.walk;
    if (s < ex.climb) return frame(lerp(ex.foot, ex.top, ease(s / ex.climb)), ex.postOut, up, false, "climb");
    s -= ex.climb;
    if (s < ex.route.seconds) {
        const pose = canopyPoseAt(ex.route, s);
        if (!pose) return null;
        // Its feet a fifth of its length under its middle (as `canopy-scene.ts` draws it); eased off the post at the start.
        const drop = length * 0.18;
        let p = {x: pose.centre.x - pose.up.x * drop, y: pose.centre.y - pose.up.y * drop, z: pose.centre.z - pose.up.z * drop};
        let n = pose.up;
        let f = pose.forward;
        if (pose.blend < 1) {
            const w = pose.blend;
            p = lerp(ex.top, p, w);
            n = norm(lerp(ex.postOut, n, w));
            f = norm(lerp(up, f, w));
        }
        zooSeen.set(animal.id, {epoch, phase: pose.phase});
        // (ARK-CANOPY: its arms on the beam's holds and its leaps' clip, as on the wild island's trees: `canopy-scene.ts`.)
        const arms: LocoCanopy | null = pose.blend > 0.5 && (pose.phase === "swing" || pose.phase === "flight" || pose.phase === "hold") ? {phase: pose.phase, hand: pose.hand, next: pose.next ?? null, lead: pose.lead ?? 1, u: pose.u ?? 0, brachiate: ex.route.kind.mode === "brachiate"} : null;
        return {...frame(p, n, f, pose.air, pose.phase), arms, leap: pose.phase === "leap" ? pose.u ?? null : null, canopy: true};
    }
    s -= ex.route.seconds;
    if (s < ex.climb) return frame(lerp(ex.top, ex.foot, ease(s / ex.climb)), ex.postOut, {x: 0, y: -1, z: 0}, false, "climb");
    s -= ex.climb;
    return frame(lerp(ex.foot, ex.spot, ease(s / ex.walk)), up, {x: -toPost.x, y: 0, z: -toPost.z}, false, "walk");
}


/** Each swinger's canopy phase when last drawn on the frame (for the canopy harness to find one; not read by the scene). */
export const zooSeen = new Map<string, {epoch: number; phase: string}>();

/** ZOO-FIX: a hall's climbing tree's limb (its trunk's foot, the fork it leaves the trunk at, its tip), town frame. */
export type ZooLimb = {foot: V3; fork: V3; tip: V3};

/**
 * ZOO-FIX: what its bedtime needs besides the frames: the hall's tree's limbs, its hall's residents of its kind that
 * sleep huddled (their ids, itself among them; empty for one that sleeps apart), its length, its spot on the floor,
 * the shared clock's time and its activity (the sun's rule for when it sleeps: `ark-daylight.ts` isAwake), and its first
 * two hours aboard (`sleep-hours.ts` newcomerAwake: up in them, whatever the sun).
 */
export type ZooBedtime = {limbs: readonly ZooLimb[]; mates: readonly string[]; beds?: readonly string[]; length: number; spot: Vec; epoch: number; activity: ArkActivity | null | undefined; newcomer?: NewcomerHours | null};

/**
 * ZOO-FIX: the bed on its hall's tree a lemur shares: its kind's when its kind sleeps huddled, else its own. Its hall's
 * beds (`ZooBedtime.beds`: every lemur's there, each once, sorted) are dealt out over the tree's limbs in that order.
 */
export function zooTreeBed(id: string, slug: string, huddles: boolean): string {
    return huddles ? `kind:${slug}` : `id:${id}`;
}

/** A leg of its way up to its bed: walked or climbed, its body's up on it. */
type BedLeg = {from: Vec; to: Vec; up: Vec; climb: boolean; seconds: number};
type Bed = {seat: Vec; facing: Vec; legs: BedLeg[]; seconds: number};

/** Its limb's or beam's seat for a huddler of rank `rank`: side by side along it, one either side in turn (`sleep.ts` roostOffset). */
function huddleStep(rank: number, length: number): number {
    return rank <= 0 ? 0 : Math.ceil(rank / 2) * (rank % 2 ? 1 : -1) * length * 0.42;
}

/** Turning on its seat to face across its limb or beam (s). */
const SETTLE = 1.2;

/**
 * Its bed for the night and its way to it from its spot, or null. A lemur's is on the hall's climbing tree: up its trunk
 * and out along a limb (zoo lemurs sleep up in their trees, as wild ones do); a huddler's limb is its kind's leader's (the
 * first of `mates`), seats side by side along it. Any other climber's, or a lemur's in a hall with no tree, is on the
 * frames' high beams (the ark-sleep rule), up the beam's nearer post. Pure in its id, its mates and the hall.
 */
function bedOf(animal: {id: string; model_slug: string}, climbs: readonly ZooClimb[], o: ZooBedtime | null | undefined): Bed | null {
    const length = o?.length ?? 0.5;
    const huddle = o && o.mates.length > 1 && o.mates.includes(animal.id);
    const lead = huddle ? o!.mates[0] : animal.id;
    const rank = huddle ? o!.mates.indexOf(animal.id) : 0;
    const seed = hashString(`${lead}#zoo-sleep`);
    const way = unit(seed, 3) < 0.5 ? 1 : -1;
    const spot = o?.spot ?? null;
    const walkLeg = (from: Vec, to: Vec, up: Vec = {x: 0, y: 1, z: 0}): BedLeg => ({from, to, up, climb: false, seconds: Math.max(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / WALK, 0.3)});
    const climbLeg = (from: Vec, to: Vec, out: Vec): BedLeg => ({from, to, up: out, climb: true, seconds: Math.max(Math.abs(to.y - from.y) / CLIMB, 1)});
    const limbs = o?.limbs ?? [];
    if (/lemur$/.test(animal.model_slug) && limbs.length) {
        // (Each bed of the hall's its own limb, in turn; past the last, further out along them.)
        const k = o?.beds?.indexOf(zooTreeBed(animal.id, animal.model_slug, Boolean(huddle))) ?? -1;
        const limb = limbs[(k >= 0 ? k : seed) % limbs.length];
        const round = k >= 0 ? Math.floor(k / limbs.length) : 0;
        const fork = vec(limb.fork);
        const tip = vec(limb.tip);
        const span = Math.hypot(tip.x - fork.x, tip.y - fork.y, tip.z - fork.z);
        const u = Math.min(Math.max(0.35 + round * 0.3 + huddleStep(rank, length) / Math.max(span, 0.1), 0.12), 0.85);
        // (On the limb's top: its radius, about 0.1 m by the fork, a little less out along it.)
        const seat = {x: fork.x + (tip.x - fork.x) * u, y: fork.y + (tip.y - fork.y) * u + 0.09 - 0.03 * u, z: fork.z + (tip.z - fork.z) * u};
        const along = norm({x: tip.x - fork.x, y: 0, z: tip.z - fork.z});
        const facing = {x: -along.z * way, y: 0, z: along.x * way};
        if (!spot) return {seat, facing, legs: [], seconds: 0};
        // Up the trunk on the side it comes from (its belly to the bark, off the root flares), onto the fork, out along the limb.
        const foot0 = vec(limb.foot);
        const out = norm({x: spot.x - foot0.x, y: 0, z: spot.z - foot0.z});
        const off = 0.5 + length * 0.15;
        const foot = {x: foot0.x + out.x * off, y: foot0.y + 0.1, z: foot0.z + out.z * off};
        const bark = 0.25 + length * 0.15;
        const high = {x: fork.x + out.x * bark, y: fork.y - length * 0.3, z: fork.z + out.z * bark};
        const onFork = {x: fork.x, y: fork.y + 0.11, z: fork.z};
        const legs = [walkLeg(spot, foot), climbLeg(foot, high, out), walkLeg(high, onFork), walkLeg(onFork, seat)];
        return {seat, facing, legs, seconds: legs.reduce((n, l) => n + l.seconds, SETTLE)};
    }
    if (!climbs.length) return null;
    const holds = beamHolds(climbs, false);
    if (!holds.length) return null;
    const h = holds[seed % holds.length];
    const i = Number(h.tree.slice(4));
    const beam = climbs[i];
    const a = vec(beam.a);
    const b = vec(beam.b);
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const along = norm({x: b.x - a.x, y: 0, z: b.z - a.z});
    // (Its seat: its hold, or a huddler's beside its leader's along the beam, kept on it.)
    const at = Math.min(Math.max((h.x - a.x) * along.x + (h.z - a.z) * along.z + huddleStep(rank, length), span * 0.08), span * 0.92);
    const t = at / Math.max(span, 1e-6);
    const seat = {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + 0.36, z: a.z + (b.z - a.z) * t};
    const facing = huddle ? {x: -along.z * way, y: 0, z: along.x * way} : {x: along.x * way, y: 0, z: along.z * way};
    if (!spot) return {seat, facing, legs: [], seconds: 0};
    // Up the beam's nearer post (to the seat), onto the beam's top at its end, along it to the seat.
    const j = Math.hypot(seat.x - a.x, seat.z - a.z) <= Math.hypot(seat.x - b.x, seat.z - b.z) ? 0 : 1;
    const foot0 = vec(beam.feet[j]);
    const post = vec(beam.posts[j]);
    const out = norm({x: spot.x - foot0.x, y: 0, z: spot.z - foot0.z});
    const off = 0.3 + length * 0.15;
    const foot = {x: foot0.x + out.x * off, y: foot0.y, z: foot0.z + out.z * off};
    const top = {x: post.x + out.x * off, y: seat.y - length * 0.5, z: post.z + out.z * off};
    const end = j === 0 ? lerp(a, b, 0.08) : lerp(a, b, 0.92);
    const onBeam = {x: end.x, y: end.y + 0.36, z: end.z};
    const legs = [walkLeg(spot, foot), climbLeg(foot, top, out), walkLeg(top, onBeam), walkLeg(onBeam, seat)];
    return {seat, facing, legs, seconds: legs.reduce((n, l) => n + l.seconds, SETTLE)};
}

/** Awake by the sun at a moment of the shared clock: the scene's own rule for one held in a hall (`stateOf`, `isAwake`). */
function awakeBySun(activity: ArkActivity | null | undefined, epoch: number, newcomer?: NewcomerHours | null): boolean {
    return newcomerAwake(newcomer, epoch) || isAwake(activity, sunElevation(islandHours(epoch * 1000, 0)));
}

/** How long until (dir 1) or since (dir -1) it was last asleep, within `span` s of `epoch`, to a tenth of a second; null: not. */
function sunChangeWithin(activity: ArkActivity | null | undefined, epoch: number, dir: 1 | -1, span: number, newcomer?: NewcomerHours | null): number | null {
    if (awakeBySun(activity, epoch + dir * span, newcomer)) return null;
    let lo = 0;
    let hi = span;
    while (hi - lo > 0.1) {
        const mid = (lo + hi) / 2;
        if (awakeBySun(activity, epoch + dir * mid, newcomer)) lo = mid;
        else hi = mid;
    }
    return hi;
}

/** Its frame `s` seconds along its way up to its bed (the legs, then its turn on the seat); `down`: the way back, tail first. */
function onWay(bed: Bed, s: number, down: boolean): SurfaceFrame & {air: boolean; phase: string} {
    const frame = (p: Vec, n: Vec, f: Vec, phase: string) => {
        const d = f.x * n.x + f.y * n.y + f.z * n.z;
        const tv = norm({x: f.x - d * n.x, y: f.y - d * n.y, z: f.z - d * n.z});
        return {x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z, tx: tv.x, ty: tv.y, tz: tv.z, air: false, phase};
    };
    const up = {x: 0, y: 1, z: 0};
    let left = s;
    for (const leg of bed.legs) {
        if (left < leg.seconds) {
            const p = lerp(leg.from, leg.to, ease(left / leg.seconds));
            // (Up a trunk or a post head first, down it tail first, head up: a primate backs down. Walked the way it goes.)
            const going = {x: leg.to.x - leg.from.x, y: 0, z: leg.to.z - leg.from.z};
            const f = leg.climb ? up : down ? {x: -going.x, y: 0, z: -going.z} : going;
            return frame(p, leg.up, Math.hypot(f.x, f.y, f.z) > 1e-6 ? f : bed.facing, leg.climb ? "climb" : "walk");
        }
        left -= leg.seconds;
    }
    // On its seat, turning to face across its limb or beam.
    const last = bed.legs[bed.legs.length - 1];
    const came = last ? norm({x: last.to.x - last.from.x, y: 0, z: last.to.z - last.from.z}) : bed.facing;
    const w = Math.min(Math.max(left / SETTLE, 0), 1);
    return frame(bed.seat, up, norm(lerp(came, bed.facing, ease(w))), "settle");
}

/**
 * Lane ark-sleep (the coordinator, 2026-11-21: "zoo primates still sleep on the open enclosure floor ... use the climbing
 * frame, platform, shelter or highest perch"): asleep, a primate house resident that climbs (a kind that travels through
 * trees, or one whose own roost is a tree or a cliff: the macaques, the lemurs, the gibbons, the baboons) sleeps up on the
 * hall's climbing frames, on a high beam's top, as zoo primates sleep on their frames and platforms. Its place on the
 * beams is seeded by its id (the beams' holds, `beamHolds`, a log's width up), along the beam; the ground apes (the
 * gorillas, nesting on the floor) stay down. Null: awake, no frames, or not a climber. Pure: the same for every viewer.
 *
 * ZOO-FIX (the owner, 2026-12-01, a ring-tailed lemur asleep on the floor: "it should go to climb up a tree when it wants
 * to sleep"): with its `bedtime`, a lemur's bed is up the hall's climbing tree, out on a limb; a kind that sleeps huddled
 * (the ring-tails) shares its leader's limb or beam, side by side; and it gets there: in the last of its waking time
 * before the sun's rule puts it to sleep it walks to the trunk or post, climbs it and goes out to its seat, and in the
 * first after it wakes it comes back down the same way, tail first. Pure in the shared clock: the same for every viewer.
 */
export function zooSleepFrame(
    animal: {id: string; model_slug: string; scientific_name?: string | null},
    climbs: readonly ZooClimb[],
    awake: boolean,
    roost: string | null,
    bedtime?: ZooBedtime | null
): (SurfaceFrame & {air: boolean; phase: string}) | null {
    if (!canopyKindOf(animal.model_slug, animal.scientific_name) && roost !== "tree" && roost !== "cliff") return null;
    const bed = bedOf(animal, climbs, bedtime);
    if (!bed) return null;
    if (!awake) {
        const f = bed.facing;
        return {x: bed.seat.x, y: bed.seat.y, z: bed.seat.z, nx: 0, ny: 1, nz: 0, tx: f.x, ty: 0, tz: f.z, air: false, phase: "sleep"};
    }
    if (!bedtime || !bed.legs.length) return null;
    const until = sunChangeWithin(bedtime.activity, bedtime.epoch, 1, bed.seconds, bedtime.newcomer);
    if (until !== null) return onWay(bed, bed.seconds - until, false);
    const since = sunChangeWithin(bedtime.activity, bedtime.epoch, -1, bed.seconds, bedtime.newcomer);
    return since !== null ? onWay(bed, bed.seconds - since, true) : null;
}
