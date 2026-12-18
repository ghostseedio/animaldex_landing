/**
 * Far walk cycles (RIG-FIX, from ANIMATIONS' WIP; the owner 2026-12-04: "When I see animals in the background, they're
 * not walking or playing their walking animations while moving; they appear to be NODDING until I click on them").
 *
 * A mover drawn without its rig (past the drawn rigs' caps, `RIG_CAPS_DRAWN`: 24 animals of 12 kinds, the lighter view
 * 8 of 4) was drawn with the cheap gait (`gaitPose`): its body bobbed and pitched at each step with its legs still,
 * which reads as nodding. Here it plays its kind's own baked walk or run on its far model, at instanced cost:
 *
 * - A walk bake (`bakeWalk`, once per kind, on the client: no new file) copies the rig's moving clips' rows (walk, run,
 *   trot, hop...) into a small bone texture of its own, and gives each far-model vertex the skin of the rig vertex
 *   nearest it (the far model is the near mesh decimated, the rig is the near mesh skinned: one model space). The bake
 *   outlives the rig: a kind's full rig may be let go (the library's caps) and its far movers still walk.
 * - The far mesh reads the bake's texture in its vertex shader like the rigged near mesh (`animal-material.ts` ARK_RIG
 *   with no live pose and no look), in one more draw per kind with movers on it.
 * - Its phase goes by the distance it covers (`cyclesFor`: the feet stay planted at the clip's own ground speed, the
 *   near rig's rule), capped at the near rig's cadence (`gaitHzMax`), the walk or run by its pace.
 * - In and out of the full rig it carries the stride on (`seedFromRig`, `seedRig`): the same clip at the same phase.
 *
 * Rigs bound in another stance (`bakedGaitRig`: the big cats' baked gaits, whose rest pose is a row of their own) keep
 * the cheap gait: their far model is not in their bind pose.
 */
import {BufferAttribute, BufferGeometry, DataTexture, HalfFloatType, NearestFilter, RGBAFormat} from "three";
import {gaitHzMax} from "./gait-cadence";
import {bakedGaitRig} from "./rig-clips";
import {clipRows, cyclesFor, type RigClipData, type RigModel, type RigState} from "./rig-player";

/** A walk's clips, first found first (a rabbit's hop, a snake's slither). */
export const FAR_WALK_SLOW = ["walk", "hop", "slither"] as const;
/** A run's clips, first found first. */
export const FAR_WALK_FAST = ["run", "trot", "canter", "gallop", "bound"] as const;
/** Every moving clip a walk bake keeps (the near rig may hand over in any of them). */
export const FAR_WALK_CLIPS: readonly string[] = [...FAR_WALK_SLOW, ...FAR_WALK_FAST];

/**
 * When a far model and a rig share one space (shares of the rig's largest extent): their bounds no further apart than
 * FAR_SKIN_BOUNDS (a quick refusal), and the far vertices on the rig's (nearest rig vertex) within FAR_SKIN_NEAR for 95
 * of 100 and FAR_SKIN_MAX for every one. A decimated far model's vertices move: on matching pairs (12-05, 20 kinds) the
 * middle one sits 0.008 from the rig's, the 95th 0.016 to 0.027, the worst 0.028 to 0.074 (a red deer's antler tip). A
 * bounds test alone refused the grey heron (0.124 apart at a bill tip the far model drops; 0.016 at the 95th).
 */
export const FAR_SKIN_BOUNDS = 0.15;
export const FAR_SKIN_NEAR = 0.04;
export const FAR_SKIN_MAX = 0.12;

/** Seconds a far walk takes to ease in or out (the near rig's blend), and to cross-fade walk to run. */
export const FAR_WALK_BLEND = 0.3;

/** What a far walk plays from: a rig, or a kind's walk bake (the clips and their rows). */
export type WalkClips = {clips: Record<string, RigClipData>};

/** A kind's walk bake: its moving clips' rows in a texture of their own, and its far model with the rig's skin. */
export type WalkBake = WalkClips & {
    slug: string;
    texture: DataTexture;
    bones: number;
    dq: boolean;
    facingDeg: number;
    /** The far model with `arkJoints` and `arkWeights` (its position, normal, uv and index are the far model's own). */
    geometry: BufferGeometry;
    /** The far geometry it was skinned on (a far model swapped since is a stale bake). */
    far: BufferGeometry;
    /** Bytes of its own (the texture's rows and the skin), for the debug stats and the budget. */
    bytes: number;
    usedAt: number;
};

/**
 * Whether a clip is a looping one that moves over the ground.
 * (PERF panning 12-18: not named `moving`. Next's minifier inlines `seedRig` into the scene's `rigFor`, whose own later
 * `const moving` then shadowed this one: "Cannot access 'moving' before initialization" thrown in most frames once far
 * walkers were about, every such frame left undrawn. `far-walk-names.test.ts` keeps the names apart.)
 */
const walkClipMoves = (clip: RigClipData | undefined): clip is RigClipData => Boolean(clip && clip.loop && (clip.ground_speed ?? 0) > 0);

/** Whether a rig's moving clips can play on its kind's far model. */
export function farWalkRig(rig: RigModel): boolean {
    if (bakedGaitRig(rig.code)) return false;
    return FAR_WALK_CLIPS.some((name) => walkClipMoves(rig.clips[name]));
}

/**
 * A kind's walk bake from its rig and its far model: null when the rig has no moving clip, is bound in another stance,
 * or the two are not in one space (`farSkin`).
 */
export function bakeWalk(slug: string, rig: RigModel, far: BufferGeometry): WalkBake | null {
    if (!farWalkRig(rig)) return null;
    const geometry = farSkin(far, rig);
    if (!geometry) return null;
    const names = FAR_WALK_CLIPS.filter((name) => walkClipMoves(rig.clips[name]));
    const stride = rig.bones * 12;
    const total = names.reduce((sum, name) => sum + rig.clips[name].rows, 0);
    const data = new Uint16Array(total * stride);
    const clips: Record<string, RigClipData> = {};
    let at = 0;
    for (const name of names) {
        const clip = rig.clips[name];
        data.set(rig.data.subarray(clip.row * stride, (clip.row + clip.rows) * stride), at * stride);
        clips[name] = {...clip, row: at};
        at += clip.rows;
    }
    const texture = new DataTexture(data, rig.bones * 3, total, RGBAFormat, HalfFloatType);
    texture.minFilter = NearestFilter;
    texture.magFilter = NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    const skinBytes = geometry.getAttribute("arkJoints").array.byteLength + geometry.getAttribute("arkWeights").array.byteLength;
    return {slug, clips, texture, bones: rig.bones, dq: rig.dq === true, facingDeg: rig.facingDeg, geometry, far, bytes: data.byteLength + skinBytes, usedAt: 0};
}

/** Why a rig and far model make no walk bake (development's probe): its stance, no moving clip, or the two apart. */
export function whyNoWalk(rig: RigModel, far: BufferGeometry): string | null {
    if (bakedGaitRig(rig.code)) return `stance ${rig.code}`;
    if (!FAR_WALK_CLIPS.some((name) => walkClipMoves(rig.clips[name]))) return `no moving clip (${Object.entries(rig.clips).map(([n, c]) => `${n}${c.loop ? "" : "!"}:${c.ground_speed ?? "-"}`).join(" ")})`;
    if (farSkin(far, rig)) return null;
    // (The numbers: how far apart the bounds are, and the far vertices from the rig's nearest, as shares of its extent.)
    if (!far.boundingBox) far.computeBoundingBox();
    if (!rig.geometry.boundingBox) rig.geometry.computeBoundingBox();
    const a = far.boundingBox!;
    const b = rig.geometry.boundingBox!;
    const extent = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 1e-6);
    const rp = rig.geometry.getAttribute("position");
    const pts = new Float32Array(rp.count * 3);
    for (let i = 0; i < rp.count; i++) pts.set([rp.getX(i), rp.getY(i), rp.getZ(i)], i * 3);
    const nearest = nearestFinder(pts, rp.count, b.min, extent);
    const fp = far.getAttribute("position");
    const ds: number[] = [];
    for (let i = 0; i < fp.count; i++) {
        const j = nearest(fp.getX(i), fp.getY(i), fp.getZ(i));
        ds.push(Math.hypot(fp.getX(i) - pts[j * 3], fp.getY(i) - pts[j * 3 + 1], fp.getZ(i) - pts[j * 3 + 2]) / extent);
    }
    ds.sort((x, y) => x - y);
    const q = (f: number) => ds[Math.min(Math.floor(ds.length * f), ds.length - 1)].toFixed(3);
    const box = (v: {x: number; y: number; z: number}) => [v.x, v.y, v.z].map((n) => (n / extent).toFixed(2)).join(",");
    return `apart: far [${box(a.min)}]-[${box(a.max)}] rig [${box(b.min)}]-[${box(b.max)}]; nearest p50 ${q(0.5)} p95 ${q(0.95)} max ${q(1)}; far ${fp.count} rig ${rp.count}`;
}

/** Let go of a walk bake: its texture and its own skin (the far model's attributes stay the far model's). */
export function disposeWalkBake(bake: WalkBake): void {
    bake.texture.dispose();
    for (const name of ["position", "normal", "uv"]) if (bake.geometry.getAttribute(name)) bake.geometry.deleteAttribute(name);
    bake.geometry.setIndex(null);
    bake.geometry.dispose();
}

/**
 * The far model's geometry with the rig's skin (`arkJoints`, `arkWeights`): each far vertex takes the nearest rig
 * vertex's (the rig at rest). Null when the two are not in one space (FAR_SKIN_BOUNDS, FAR_SKIN_NEAR, FAR_SKIN_MAX),
 * so a mismatched pair keeps the cheap gait rather than tearing. Shares the far geometry's own position, normal, uv
 * and index (one copy on the GPU).
 */
export function farSkin(far: BufferGeometry, rig: Pick<RigModel, "geometry">): BufferGeometry | null {
    const position = far.getAttribute("position");
    const rigPosition = rig.geometry.getAttribute("position");
    const joints = rig.geometry.getAttribute("arkJoints");
    const weights = rig.geometry.getAttribute("arkWeights");
    if (!position || !rigPosition || !joints || !weights || !position.count || !rigPosition.count) return null;
    if (!far.boundingBox) far.computeBoundingBox();
    if (!rig.geometry.boundingBox) rig.geometry.computeBoundingBox();
    const a = far.boundingBox!;
    const b = rig.geometry.boundingBox!;
    const extent = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 1e-6);
    const apart = Math.max(
        Math.abs(a.min.x - b.min.x), Math.abs(a.min.y - b.min.y), Math.abs(a.min.z - b.min.z),
        Math.abs(a.max.x - b.max.x), Math.abs(a.max.y - b.max.y), Math.abs(a.max.z - b.max.z)
    );
    if (apart > extent * FAR_SKIN_BOUNDS) return null;
    const rigPoints = new Float32Array(rigPosition.count * 3);
    for (let i = 0; i < rigPosition.count; i++) {
        rigPoints[i * 3] = rigPosition.getX(i);
        rigPoints[i * 3 + 1] = rigPosition.getY(i);
        rigPoints[i * 3 + 2] = rigPosition.getZ(i);
    }
    const nearest = nearestFinder(rigPoints, rigPosition.count, b.min, extent);
    const count = position.count;
    const outJoints = new Uint8Array(count * 4);
    const outWeights = new Float32Array(count * 4);
    const off = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const j = nearest(x, y, z);
        off[i] = Math.hypot(x - rigPoints[j * 3], y - rigPoints[j * 3 + 1], z - rigPoints[j * 3 + 2]) / extent;
        for (let k = 0; k < 4; k++) {
            outJoints[i * 4 + k] = joints.getComponent(j, k);
            outWeights[i * 4 + k] = weights.getComponent(j, k);
        }
    }
    off.sort();
    if (off[Math.min(Math.floor(count * 0.95), count - 1)] > FAR_SKIN_NEAR || off[count - 1] > FAR_SKIN_MAX) return null;
    const geometry = new BufferGeometry();
    for (const name of ["position", "normal", "uv"]) {
        const attribute = far.getAttribute(name);
        if (attribute) geometry.setAttribute(name, attribute);
    }
    const index = far.getIndex();
    if (index) geometry.setIndex(index);
    geometry.setAttribute("arkJoints", new BufferAttribute(outJoints, 4));
    geometry.setAttribute("arkWeights", new BufferAttribute(outWeights, 4));
    geometry.boundingBox = a.clone();
    if (!far.boundingSphere) far.computeBoundingSphere();
    geometry.boundingSphere = far.boundingSphere!.clone();
    return geometry;
}

/** The index of the point nearest (x, y, z) among `count` points (xyz packed), by a uniform grid of about 2 points a cell. */
export function nearestFinder(points: ArrayLike<number>, count: number, min: {x: number; y: number; z: number}, extent: number): (x: number, y: number, z: number) => number {
    const cells = Math.max(Math.round(Math.cbrt(count / 2)), 1);
    const size = extent / cells + 1e-9;
    const cellOf = (v: number, lo: number) => Math.min(Math.max(Math.floor((v - lo) / size), 0), cells - 1);
    const buckets = new Map<number, number[]>();
    const key = (i: number, j: number, k: number) => (i * cells + j) * cells + k;
    for (let p = 0; p < count; p++) {
        const id = key(cellOf(points[p * 3], min.x), cellOf(points[p * 3 + 1], min.y), cellOf(points[p * 3 + 2], min.z));
        const list = buckets.get(id);
        if (list) list.push(p);
        else buckets.set(id, [p]);
    }
    return (x, y, z) => {
        const ci = cellOf(x, min.x), cj = cellOf(y, min.y), ck = cellOf(z, min.z);
        let best = 0;
        let bestD = Infinity;
        // Rings of cells outward until the nearest found is nearer than the next ring could be.
        for (let r = 0; r <= cells; r++) {
            for (let i = ci - r; i <= ci + r; i++) {
                for (let j = cj - r; j <= cj + r; j++) {
                    for (let k = ck - r; k <= ck + r; k++) {
                        if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue;
                        if (i < 0 || j < 0 || k < 0 || i >= cells || j >= cells || k >= cells) continue;
                        const list = buckets.get(key(i, j, k));
                        if (!list) continue;
                        for (const p of list) {
                            const dx = points[p * 3] - x, dy = points[p * 3 + 1] - y, dz = points[p * 3 + 2] - z;
                            const d = dx * dx + dy * dy + dz * dz;
                            if (d < bestD) {
                                bestD = d;
                                best = p;
                            }
                        }
                    }
                }
            }
            if (bestD < Infinity && Math.sqrt(bestD) <= r * size) break;
        }
        return best;
    };
}

/** A far mover's walk: the clip it plays and its phase, the one it fades from, its pace (model units a second) and weight. */
export type FarWalk = {
    name: string | null;
    phase: number;
    from: {name: string; phase: number} | null;
    fade: number;
    pace: number;
    weight: number;
};

export function newFarWalk(phase = 0): FarWalk {
    return {name: null, phase, from: null, fade: 1, pace: 0, weight: 0};
}

/**
 * The clip for its pace: its walk (or hop, or slither), its run once its pace is well past the walk's own ground
 * speed (1.6 times; back to the walk under 1.3 times: no flicker at the edge), or the run alone for a rig with no walk.
 * A clip it was handed in (the near rig's trot or gallop) plays on while its pace stays within half to twice its own.
 */
export function farWalkClip(walks: WalkClips, pace: number, current: string | null): RigClipData | null {
    const kept = current ? walks.clips[current] : undefined;
    const walk = FAR_WALK_SLOW.map((name) => walks.clips[name]).find(walkClipMoves) ?? null;
    const run = FAR_WALK_FAST.map((name) => walks.clips[name]).find(walkClipMoves) ?? null;
    if (walkClipMoves(kept) && kept !== walk && kept !== run && pace > kept.ground_speed! * 0.5 && pace < kept.ground_speed! * 2) return kept;
    if (!walk) return run;
    if (!run) return walk;
    const edge = walk.ground_speed! * (current === run.name ? 1.3 : 1.6);
    return pace > edge ? run : walk;
}

/**
 * One frame of a far mover's walk: `moved` is the distance its body covered this frame in model units (the path's
 * step over its drawn scale), `going` whether it walks now (`gaitMoving`). Its weight eases to 1 moving and to 0
 * still (the far model's own pose: the bind), its phase follows the distance (`cyclesFor`), never past 3.5 times the
 * clip's own rate or the near rig's cadence cap for its size (`gaitHzMax`).
 */
export function stepFarWalk(state: FarWalk, walks: WalkClips, moved: number, dt: number, trueLength: number | null | undefined, going: boolean): void {
    if (dt > 0) state.pace += (moved / dt - state.pace) * Math.min(dt * 5, 1);
    const target = going ? 1 : 0;
    if (dt > 0) state.weight = Math.min(Math.max(state.weight + Math.sign(target - state.weight) * Math.min(Math.abs(target - state.weight), dt / FAR_WALK_BLEND), 0), 1);
    const clip = farWalkClip(walks, state.pace, state.name);
    if (!clip) {
        state.weight = 0;
        return;
    }
    if (state.name !== clip.name) {
        // (From the stride it is in: a walk into a run carries the phase on, so the feet don't jump.)
        if (state.name && state.weight > 0 && walks.clips[state.name]) {
            state.from = {name: state.name, phase: state.phase};
            state.fade = 0;
        }
        state.name = clip.name;
    }
    const advance = (c: RigClipData) => Math.min(cyclesFor(c, moved), (dt / c.seconds) * 3.5, dt * gaitHzMax(trueLength));
    state.phase = (state.phase + advance(clip)) % 1000;
    if (state.from) {
        const from = walks.clips[state.from.name];
        state.fade += dt / FAR_WALK_BLEND;
        if (!from || state.fade >= 1) state.from = null;
        else state.from.phase = (state.from.phase + advance(from)) % 1000;
    }
}

/** The instance's `arkRigA` and `arkRigB` (rows, between, weight) for its walk now: B the clip it fades from. */
export function farWalkRows(state: FarWalk, walks: WalkClips, a: [number, number, number, number], b: [number, number, number, number]): void {
    const clip = state.name ? walks.clips[state.name] : undefined;
    if (!clip || state.weight <= 0) {
        a[0] = a[1] = a[2] = a[3] = 0;
        b[0] = b[1] = b[2] = b[3] = 0;
        return;
    }
    const [a0, a1, at] = clipRows(clip, state.phase);
    a[0] = a0;
    a[1] = a1;
    a[2] = at;
    a[3] = state.weight;
    const from = state.from ? walks.clips[state.from.name] : undefined;
    if (from && state.from) {
        const [b0, b1, bt] = clipRows(from, state.from.phase);
        const share = 1 - state.fade;
        b[0] = b0;
        b[1] = b1;
        b[2] = bt;
        b[3] = share * share * (3 - 2 * share);
    } else b[0] = b[1] = b[2] = b[3] = 0;
}

/**
 * Out of the full rig into the far walk with the stride it was in: its clip now (when the bake has it) at its phase
 * and weight. False when the rig plays something the bake does not (an idle, a graze): the rig fades as before.
 */
export function seedFromRig(walk: FarWalk, rig: Pick<RigState, "now" | "weight" | "pace">, walks: WalkClips): boolean {
    if (!walkClipMoves(walks.clips[rig.now.name]) || rig.weight <= 0) return false;
    walk.name = rig.now.name;
    walk.phase = rig.now.phase;
    walk.from = null;
    walk.fade = 1;
    walk.pace = rig.pace;
    walk.weight = rig.weight;
    return true;
}

/**
 * Into the full rig from the far walk with its stride: the rig starts in the clip the walk plays (when the rig has it)
 * at its phase and weight, instead of easing in from the bind pose. False when there is nothing to carry.
 */
export function seedRig(state: Pick<RigState, "now" | "from" | "fade" | "weight" | "pace" | "entering">, walk: FarWalk | null | undefined, rig: WalkClips): boolean {
    if (!walk || walk.weight <= 0 || !walk.name || !walkClipMoves(rig.clips[walk.name])) return false;
    state.now = {name: walk.name, phase: walk.phase};
    state.from = null;
    state.fade = 1;
    state.weight = walk.weight;
    state.pace = walk.pace;
    state.entering = false;
    return true;
}
