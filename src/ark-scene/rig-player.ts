/**
 * The rigged animals' player: a species' rig file (its Ark near mesh with a
 * skin, and its baked bone matrices) played on the GPU, one draw call per
 * species, for the few animals close to the camera, focused, or the viewer's
 * own. Everyone else keeps today's near and far meshes and their procedural
 * motion (`animal-material.ts`).
 *
 * The rig sets (`rigBasesFrom`: v2, then v1) each have a manifest
 * (`<rigBase>/manifest.json`, `rig-clips.ts`), read once (cached by the
 * browser). A species plays from the first set that lists it (v2 when its
 * manifest is up and lists it, else v1), and from the next if that file
 * fails. Each gives the species' rig file, `<rigBase>/<slug>/<v>.rig.glb`:
 * a skinned glTF (meshopt) without its animations or skin texture (the near
 * level's texture is the same image), carrying in `extras.ark_rig` its entry
 * (state, pose, facing, the published clips and their rows) and a buffer
 * view of float16 bone matrices: per clip, per frame, per bone, the 3×4 rows
 * that take a vertex of the rest pose (in the Ark model's space) to its place
 * in that frame. Only the published clips are in it, and `rigClip`'s rule is
 * applied to them again here.
 *
 * At load the mesh is put in its rest pose in the model's space (so it lines
 * up with the near model: at weight 0 the two are the same figure), its
 * joints renumbered to the texture's bones, and the matrices go into an
 * RGBA half-float texture (a row per frame, three texels per bone).
 *
 * A missing, failed or late rig is never an error: the animal stays
 * procedural. The rigs held at once are capped (species and bytes), and
 * rigs not drawn for a while are let go, which makes room again. (The caps
 * counted every download of the session until 2026-11-14: after 14 species
 * on the low tier, 48 elsewhere, no rig loaded again until the page was
 * reloaded, and every animal looked at after that stayed stiff.)
 */

import type {TailPostureSpec} from "@/ark-scene/tail-posture";
import type {AnimFrame} from "@/ark-scene/anim/layers";
import {
    BufferAttribute,
    BufferGeometry,
    DataTexture,
    DataUtils,
    HalfFloatType,
    Matrix3,
    Matrix4,
    NearestFilter,
    RGBAFormat,
    Vector3,
    type Bone,
    type SkinnedMesh
} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
    FLIGHT_CLIPS,
    QUADRUPED_LYING_HELD,
    SIDE_SET,
    decodeRigEntry,
    decodeRigLook,
    decodeRigSet,
    flightApproved,
    rigClip,
    rigLookLimits,
    rigPlayable,
    rigSetVersion,
    type RigClip,
    type RigEntry,
    type RigIndex,
    type RigSetIndex,
    bakedGaitRig,
    BAKED_GAIT_CLIPS,
    ownLyingRig,
    lyingV3Rig,
    sideOnPosedRig
} from "@/ark-scene/rig-clips";
import {gripBones} from "@/ark-scene/map/grip";
import {beetleOf, type BeetleBody} from "@/ark-scene/beetle-wings";
import {finalStatus, ModelFileError, retrySeconds, worthAskingAgain} from "@/ark-scene/model-files";
import {buildLocoRig, rowToWorld, type RawSkeleton} from "@/ark-scene/locomotion/skeleton";
import {birdYawLimits, capHeadYawRows, isBirdRig, pickBirdShares, spreadBirdRows} from "@/ark-scene/locomotion/bird-neck";
import {flankOffLegs, isEquid, rigidMuzzle, seatLyingRows, tailOffLegs} from "@/ark-scene/locomotion/skin-fixes";
import {stepsOnClip} from "@/ark-scene/locomotion/turn";
import {LocoLayer, newLocoAnimal, turningOnClip, type ClipRows, type LocoAnimal} from "@/ark-scene/locomotion/layer";
import {liveRowCode} from "@/ark-scene/locomotion/pose-texture";
import type {GaitState, GroundQuery, LocoInput} from "@/ark-scene/locomotion/types";
import {locoGround} from "@/ark-scene/locomotion/ground";
import {clipBakeOf} from "@/ark-scene/locomotion/flight";
import {LIE_FOLDS, LIE_FRAMES, LIE_SECONDS, LiePose} from "@/ark-scene/locomotion/lie-pose";
import type {GaitName, LocoRig} from "@/ark-scene/locomotion/types";
import {armsFit, handsReady, type LocoCanopy} from "@/ark-scene/locomotion/brachiate";
import {posedSitRows, type SitCheck} from "@/ark-scene/locomotion/sit-sleep-pose";
import {posedPaddleRows, strokeFamilyOf} from "@/ark-scene/locomotion/paddle-pose";
import {posedBigCatRows} from "@/ark-scene/locomotion/big-cat-pose";
import {posedRatiteRows} from "@/ark-scene/locomotion/ratite-sit";
import {posedReactionRows, reactionClipOf, REACTION_OWN, type ReactionRefusal} from "@/ark-scene/locomotion/reaction-pose";
import type {CrossRuleId} from "@/ark-scene/cross-reactions";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {clipLookShare, fitMammalLook, headTurnDeg, HELD_TURN_DEG, LOOK_OFF_TURN_DEG, mammalLookClass, neckRegion, type MammalLookFit} from "@/ark-scene/locomotion/neck-gate";
import {floatRow, LOWER_BY, measureLying, measureLyingClip, SIDE_GAP, type LyingMeasure} from "@/ark-scene/locomotion/pose-gate";

/** RATITE SIT: a ratite rig's own lying clips, dropped where its posed sit passes (`locomotion/ratite-sit.ts`). */
const RATITE_OWN_LYING: readonly string[] = ["lie_down", "get_up", "get_up_fast", "lie", "sleep", "sleep_tuck"];

export type RigClipData = RigClip & {
    name: string;
    row: number;
    rows: number;
    /** ARK-POSE: how much of the head look this clip takes on top of it (0…1; absent: all of it). `neck-gate.ts` clipLookShare. */
    lookShare?: number;
    /**
     * RATITE SIT: a posed clip whose every row is already set down on the rest pose's ground by its own lowest skinned
     * point (`ratite-sit.ts`): the seat does not hold its soles level through it (`seat.clipLift`), which pulled a
     * sitting ostrich 25 cm into the ground as its folded feet rose.
     */
    grounded?: true;
};

export type RigModel = {
    slug: string;
    /** Rest pose in model space, with `arkJoints` (texture bone indices) and `arkWeights`. */
    geometry: BufferGeometry;
    texture: DataTexture;
    bones: number;
    clips: Record<string, RigClipData>;
    facingDeg: number;
    bytes: number;
    /** The bone matrices (half floats) kept on the CPU for the root's own motion (`rootOffset`). */
    data: Uint16Array;
    /** The rest mesh's middle (model units). */
    centre: Vector3;
    /** The set it was read from (2: v2; 1: the v1 fallback), and the file's own entry format (1 when absent). */
    set: number;
    entryVersion: number;
    plan: string | null;
    /** Whether its flight clips play (the set's and the species' approval, and at least one kept). */
    flight: boolean;
    /** A flyer with no playable flap: in the air its wings are drawn open (an open-wing clip held, the shader flap on it). */
    flightOpen: boolean;
    /** The file's rig code (`v5+v6`; MA2's v3 birds `v7+v6`): a v7 flight clip bakes what L2's drivers add to a v2 one (`clipBakeOf`). */
    code: string | null;
    /** The head and neck chain the look turns (`rigLookChain`); null when the rig has no head bone. */
    look: RigLookChain | null;
    /** No look at all on this rig (a sitting rig whose chain is too low to turn a head): the shader's turn stays off too. */
    lookOff: boolean;
    /** The bones that grip (feet, hands, claws: `map/grip.ts`), each with its rest position (model units). */
    grips: Array<{bone: number; rest: {x: number; y: number; z: number}}>;
    /**
     * The locomotion layer on this rig (`locomotion/`): its skeleton, drivers and live pose texture. Null when the
     * skeleton could not be read (the baked clips play as before).
     */
    loco: LocoLayer | null;
    /** The wing chain for lane L2's flight (`locomotion/flight.ts` rigWingChain); null until L2 publishes it. */
    wings: RigWingChain | null;
    /**
     * PEACOCK TRAIN FAN (`peacock-fan.ts`): a rig with a `train_fan` clip, its hips texture bone (the wheel is carried by
     * it), the wheel's hub at rest (its rump, `trainOf`) and the rig's standing height (model units). Absent otherwise.
     */
    train?: {hips: number; rest: [number, number, number]; height: number} | null;
    /** BEETLE FLIGHT (`beetle-wings.ts`): a flying beetle's measures for its drawn elytra and hind wings. Absent otherwise. */
    beetle?: BeetleBody | null;
    /** Last time it was drawn (seconds), for letting it go. */
    usedAt: number;
    /** The set's version string for this species' file (its manifest's `species[slug]`), for clips made on it. */
    version?: string;
    /** Power clips appended (`addPowerClips`): their names, and the bytes they hold. */
    powerClips?: string[];
    /** BROODS: a parent's drive-off clips appended (`addDriveClips`), as the Power clips are. */
    driveClips?: string[];
    /** ANIM-PORT: the F-move clips appended (`addFmoveClips`), as the Power clips are. */
    fmoveClips?: string[];
    /** ANIM-CLIPS: the strike, graze or sleep the rig lacked, appended (`addActClips`) under the web's own names. */
    actClips?: string[];
    /** ARK-ANIM round 3: the posed lie's check (`locomotion/lie-pose.ts`), when the rig was a candidate; its clips are in `clips` when it passed. */
    posedLie?: {ok: boolean; reason: string | null; belly: number; sink: number} | null;
    /** Lane BAKEOFF (the skin pass): skinned with dual quaternions (rig.json `"skin": "dq"`; the shader's ARK_DQ). */
    dq?: boolean;
};

/** Lane L2's wing chain (shoulder, forearm, hand per side, their pivots): its own type when `locomotion/flight.ts` lands. */
export type RigWingChain = {left: number[]; right: number[]; pivots?: number[][]};

/** Stand-in for L2's `rigWingChain` (locomotion/flight.ts): null until it is published. */
export function rigWingChain(boneNames: readonly string[], restPivot: (name: string) => [number, number, number] | null): RigWingChain | null {
    void boneNames;
    void restPivot;
    return null;
}

/**
 * A rig's look chain for the shader (contract section 5): the bones'
 * texture indices (neck -1 on a chain rig: the head only), their pivots in
 * the rest pose (model space), the limits in radians, and the neck's share.
 */
export type RigLookChain = {
    neck: number;
    head: number;
    neckPivot: [number, number, number];
    headPivot: [number, number, number];
    yaw: number;
    up: number;
    down: number;
    neckShare: number;
    /**
     * The bones the look turns, as bit masks over texture indices (ARK-ANIM, decision 447): the head with everything it
     * carries (a dog's jaw and ears, a bird's eyes), and the neck with the bones between it and the head (a second neck
     * bone). Turning only the two named bones left the jaw, the ears and `neck1` behind: the dogs' and cats' necks and
     * muzzles tore at every look. Without a hierarchy, just the two bones.
     */
    neckMask?: number;
    headMask?: number;
};

const DEG = Math.PI / 180;
/** A bird's look's yaw at most (degrees), owls aside. */
export const BIRD_LOOK_YAW_DEG = 30;

/** A bone's bit in a look mask (texture indices 0-30; a bone past that is not turned by the mask). */
const lookBit = (i: number) => (i >= 0 && i < 31 ? 1 << i : 0);

/**
 * The look's bit masks (`RigLookChain.neckMask`, `headMask`): the head's subtree, and the neck's subtree without the
 * head's. `parentOf` gives a bone's parent's name (null at the root); absent, only the two bones themselves.
 */
export function lookMasks(boneNames: readonly string[], neck: number, head: number, parentOf?: ((name: string) => string | null) | null): {neckMask: number; headMask: number} {
    if (!parentOf) return {neckMask: lookBit(neck), headMask: lookBit(head)};
    const under = (i: number, root: number) => {
        let name: string | null = boneNames[i];
        for (let guard = 0; name !== null && guard < 64; guard++) {
            if (name === boneNames[root]) return true;
            name = parentOf(name);
        }
        return false;
    };
    let neckMask = 0;
    let headMask = 0;
    boneNames.forEach((_, i) => {
        if (head >= 0 && under(i, head)) headMask |= lookBit(i);
        else if (neck >= 0 && under(i, neck)) neckMask |= lookBit(i);
    });
    return {neckMask, headMask};
}

/**
 * PEACOCK TRAIN FAN: where a wheel stands on a rig with a `train_fan` clip (`RigModel.train`): at its rump, the rear of
 * its body (the 2nd percentile along its length of the vertices its hips and chest carry most) at the height of its
 * tail's joint (tail1's, where the clip raises the train; tail0's is the hips' own), carried by its hips. Measured: the
 * Indian peafowl's rear is 0.15 of its height behind that joint, the green's 0.05, so no one offset serves.
 */
export function trainOf(clips: Record<string, unknown>, bones: readonly string[], restPivot: (name: string) => [number, number, number] | null, geometry: BufferGeometry): RigModel["train"] {
    if (!clips.train_fan) return null;
    const hips = bones.indexOf("hips");
    const chest = bones.indexOf("chest");
    const joint = restPivot(bones.includes("tail1") ? "tail1" : "tail0");
    const position = geometry.getAttribute("position");
    const joints = geometry.getAttribute("arkJoints");
    const weights = geometry.getAttribute("arkWeights");
    if (hips < 0 || !joint || !position || !joints || !weights) return null;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const zs: number[] = [];
    for (let i = 0; i < position.count; i++) {
        let best = 0;
        let bone = -1;
        for (let k = 0; k < 4; k++) {
            const w = weights.getComponent(i, k);
            if (w > best) [best, bone] = [w, Math.round(joints.getComponent(i, k))];
        }
        if (bone === hips || (chest >= 0 && bone === chest)) zs.push(position.getZ(i));
    }
    if (zs.length < 10) return null;
    zs.sort((a, b) => a - b);
    const rear = Math.min(zs[Math.floor(zs.length * 0.02)], joint[2]);
    return {hips, rest: [joint[0], joint[1], rear], height: box.max.y - box.min.y};
}

/**
 * A rig's look chain: a v2 entry's `look` (its bones, pivots, limits and
 * share), else (a v1 file) its own `neck` and `head` bones at their rest
 * joints, within the plan's limits. Null without a head bone.
 */
export function rigLookChain(
    entry: RigEntry,
    slug: string,
    boneNames: readonly string[],
    restPivot: (name: string) => [number, number, number] | null,
    parentOf?: ((name: string) => string | null) | null
): RigLookChain | null {
    const look = decodeRigLook(entry.look);
    if (look) {
        const hasNeck = look.bones.length === 2 && look.bones[0] === "neck";
        const headName = look.bones[look.bones.length - 1];
        const head = boneNames.indexOf(headName);
        const neck = hasNeck ? boneNames.indexOf(look.bones[0]) : -1;
        if (head < 0 || (hasNeck && neck < 0)) return null;
        const share = hasNeck ? Math.min(Math.max(Number(look.share.neck ?? 0.5), 0), 1) : 0;
        return {
            neck,
            head,
            neckPivot: hasNeck ? look.rest[look.bones[0]].head : [0, 0, 0],
            headPivot: look.rest[headName].head,
            // (A bird's look on top of its clips' head turn, already capped at 70° from its body: 30° more at most, an
            // owl's its own. ARK-ANIM, the eared dove's neck.)
            yaw: Math.min(look.limits_deg.yaw, isBirdRig(entry.plan ?? null, ["chest", "neck", "head"]) && !/(^|-)owl(et)?$/.test(slug) ? BIRD_LOOK_YAW_DEG : 180) * DEG,
            up: look.limits_deg.pitch_up * DEG,
            down: look.limits_deg.pitch_down * DEG,
            neckShare: share,
            ...lookMasks(boneNames, neck, head, parentOf)
        };
    }
    if (entry.look === null && (entry.version ?? 1) >= 2) return null;
    // A v1 file: no `look`; its neck and head bones (every legged v1 rig has them) at their rest joints.
    const head = boneNames.indexOf("head");
    if (head < 0) return null;
    const headPivot = restPivot("head");
    if (!headPivot) return null;
    const neckAt = boneNames.indexOf("neck");
    const neckPivot = neckAt >= 0 ? restPivot("neck") : null;
    const neck = neckPivot ? neckAt : -1;
    const {limits_deg, neck: neckShare} = rigLookLimits(entry.plan, slug);
    if (limits_deg.yaw <= 0 && limits_deg.pitch_up <= 0 && limits_deg.pitch_down <= 0) return null;
    return {
        neck,
        head,
        neckPivot: neckPivot ?? [0, 0, 0],
        headPivot,
        yaw: limits_deg.yaw * DEG,
        up: limits_deg.pitch_up * DEG,
        down: limits_deg.pitch_down * DEG,
        neckShare: neck >= 0 ? neckShare : 0,
        ...lookMasks(boneNames, neck, head, parentOf)
    };
}

/**
 * A sitting rig's look (the meerkat's): its chain sits at mid-body, so turning it turns the chest. A rig with a
 * sitting rest pose has no look (`off`: the shader's turn of the front of the body stays off too); any other keeps
 * its chain.
 */
export function sittingLook(look: RigLookChain | null, pose: string | null, minY: number, maxY: number): {look: RigLookChain | null; off: boolean} {
    void minY;
    void maxY;
    // Every sitting rig (`pose` set): no look at all (the rigging lane, contract 5: 27 of 38 sitting rigs' head pivots
    // sit below 0.8 of the body's height, the meerkat's at 0.65, the gibbons' at 0.21 and 0.30), the shader's turn off too.
    if (pose) return {look: null, off: true};
    return {look, off: false};
}

/** A rig set as the library reads it: its folder, and its manifest. */
export type RigSet = RigSetIndex & {base: string};

/**
 * Which sets a species plays from, in order: every set that lists it, the
 * first one first (v2 before the v1 fallback). A species no set lists has
 * no rig.
 */
export function rigChoices(sets: readonly (RigSet | null)[]): Map<string, RigSet[]> {
    const out = new Map<string, RigSet[]>();
    for (const set of sets) {
        if (!set) continue;
        for (const slug of Object.keys(set.index)) {
            const list = out.get(slug);
            if (list) list.push(set);
            else out.set(slug, [set]);
        }
    }
    return out;
}

export type RigCaps = {species: number; bytes: number};

/** The caps on the rigs held at once (loaded or loading): how many species, and their files' bytes. */
export const RIG_CAPS: RigCaps = {species: 48, bytes: 9_000_000};
export const RIG_CAPS_LITE: RigCaps = {species: 14, bytes: 2_500_000};
/** A rig asked for first (the animal looked at or followed, the viewer's own) may go this far past the caps. */
export const RIG_CAPS_FIRST: RigCaps = {species: 4, bytes: 1_000_000};

/**
 * Whether one more rig may be asked for: under the caps on what is held now (`held`: species loaded or loading, and
 * the loaded files' bytes); one asked for `first` may go `RIG_CAPS_FIRST` past them, so the animal a reader is
 * looking at is never the one left stiff by a full library.
 */
export function rigRoom(caps: RigCaps, held: RigCaps, first = false): boolean {
    const over = first ? RIG_CAPS_FIRST : {species: 0, bytes: 0};
    return held.species < caps.species + over.species && held.bytes < caps.bytes + over.bytes;
}

/** A rig file's usual size (bytes; the v3 set's files are 150 to 280 KB): the room one more species needs. */
export const RIG_FILE_BYTES = 250_000;

/**
 * Whether the library holds more than it should keep of the rigs not drawn for a while (`RigLibrary.evict`): more
 * than `keep` loaded, or so much that the caps have no room left for `room` more species (their count, and about
 * their files' bytes). Without the second part a library under its `keep` but at its caps would never load again.
 */
export function rigOverKeep(caps: RigCaps, loaded: RigCaps, keep: number, room: number): boolean {
    return loaded.species > Math.max(Math.min(keep, caps.species - room), 0) || loaded.bytes > Math.max(caps.bytes - room * RIG_FILE_BYTES, 0);
}

/** `layout` "bone_major": the bone data per bone, then per row (24 bytes each), so a meshopt-compressed view packs a
 * bone's frames side by side (rig-pilot/gaits: about half the bytes); absent, per row then per bone, as the texture reads it. */
type RigExtras = {bufferView: number; bones: string[]; rows: number; rig?: unknown; layout?: string};

/** Bone-major bone data (per bone, per row, 12 halves) to the texture's row-major order (per row, per bone). */
export function boneMajorToRows(data: Uint16Array, boneCount: number, rows: number): Uint16Array {
    const out = new Uint16Array(data.length);
    for (let b = 0; b < boneCount; b++) {
        for (let r = 0; r < rows; r++) out.set(data.subarray((b * rows + r) * 12, (b * rows + r + 1) * 12), (r * boneCount + b) * 12);
    }
    return out;
}

/**
 * Float16 (IEEE half) to float, for reading a bone matrix on the CPU (the
 * leap's root offset); the GPU reads the half floats directly.
 */
export function halfToFloat(h: number): number {
    const s = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 0x1f;
    const f = h & 0x3ff;
    if (e === 0) return s * 2 ** -14 * (f / 1024);
    if (e === 31) return f ? NaN : s * Infinity;
    return s * 2 ** (e - 15) * (1 + f / 1024);
}

export class RigLibrary {
    private sets: RigSet[] = [];
    private choices: Map<string, RigSet[]> | null = null;
    private readonly manifestReady: Promise<RigIndex | null>;
    private readonly loader: GLTFLoader;
    private readonly models = new Map<string, RigModel>();
    private readonly failed = new Set<string>();
    private readonly queue: string[] = [];
    private readonly queued = new Set<string>();
    /** Rigs that failed to arrive: how many times in a row, and when they may be asked for again (`performance.now()`). */
    private readonly retries = new Map<string, {count: number; until: number}>();
    private active = 0;
    /** Every byte downloaded this session (the debug overlay's figure). */
    private downloaded = 0;
    /** Held now, for the caps: the species loaded or loading, and the loaded files' bytes. */
    private heldSpecies = 0;
    private heldBytes = 0;
    private disposed = false;
    private readonly abort = new AbortController();
    caps: RigCaps;
    /** Called when a rig is ready to draw. */
    onLoad: (slug: string) => void = () => undefined;

    /**
     * `bases`: the rig sets in order (`rigBasesFrom`: the release's set, then
     * the v1 fallback); one folder or null (no rigs) as before. `only`: "clips", the rig and its own clips,
     * without the locomotion layer and the poses made for it as it loads (Ark Lite's stage: seconds of a phone's work it has no
     * use for); "lying", with those it lies down and sleeps in.
     */
    constructor(bases: readonly string[] | string | null, caps: RigCaps, private readonly concurrency = 2, private readonly only: "clips" | "lying" | null = null) {
        this.caps = caps;
        this.loader = new GLTFLoader();
        this.loader.setMeshoptDecoder(MeshoptDecoder);
        const roots = (bases === null ? [] : typeof bases === "string" ? [bases] : bases).map((base) => base.replace(/\/+$/, "")).filter(Boolean);
        this.manifestReady = !roots.length
            ? Promise.resolve(null)
            : Promise.all(roots.map((base) => this.readSet(base))).then((sets) => {
                  this.sets = sets.filter((set): set is RigSet => Boolean(set));
                  this.choices = rigChoices(this.sets);
                  this.pump();
                  if (!this.sets.length) return null;
                  const index: RigIndex = {};
                  this.choices.forEach((list, slug) => {
                      index[slug] = list[0].index[slug];
                  });
                  return index;
              });
    }

    /** One set's manifest; null when it is missing, malformed, or not the version its folder names (v2 then falls back to v1). */
    private async readSet(base: string): Promise<RigSet | null> {
        try {
            const response = await fetch(`${base}/manifest.json`, {signal: this.abort.signal});
            if (!response.ok) return null;
            const set = decodeRigSet(await response.json(), rigSetVersion(base));
            return set ? {...set, base} : null;
        } catch {
            return null;
        }
    }

    ready(): Promise<RigIndex | null> {
        return this.manifestReady;
    }

    /** The sets read (folder, version, flight, how many species), for the debug overlay and tests. */
    get setSummary(): {base: string; version: number; flight: boolean; species: number}[] {
        return this.sets.map((set) => ({base: set.base, version: set.version, flight: set.flight, species: Object.keys(set.index).length}));
    }

    /**
     * Whether this species' rig may fly (and so is worth drawing in the air): a loaded rig that flies, or, before
     * it loads, a species whose first set publishes flight.
     */
    mayFly(slug: string): boolean {
        const model = this.models.get(slug);
        if (model) return rigFlies(model);
        return !this.failed.has(slug) && Boolean(this.choices?.get(slug)?.[0]?.flight);
    }

    /** Whether its rig walks (a walk, run, hop, slither or climb): before it loads, assumed; a sitting rig with only its idle does not. */
    walks(slug: string): boolean {
        const model = this.models.get(slug);
        if (!model) return true;
        return ["walk", "run", "hop", "slither", "climb"].some((name) => Boolean(model.clips[name]));
    }

    /** Whether a set lists a rig for this species (one that has not failed to load from every set). */
    available(slug: string): boolean {
        return !this.failed.has(slug) && Boolean(this.choices?.get(slug)?.length);
    }

    /**
     * Why a species' rig is not in, in a line (the visual CI's report of a rig that never came, visual-ci lane 2026-12-18):
     * loaded, queued (its place, the loads in flight), failed, waiting out a retry, held out by the caps, or never asked.
     */
    why(slug: string): string {
        if (this.models.has(slug)) return "loaded";
        const parts: string[] = [];
        parts.push(`sets ${(this.choices?.get(slug) ?? []).map((set) => `v${set.version}`).join(">") || "none"}`);
        if (this.failed.has(slug)) parts.push("failed for good");
        const retry = this.retries.get(slug);
        if (retry) parts.push(`retry #${retry.count} ${Math.round(retry.until - performance.now())} ms away`);
        if (this.queued.has(slug)) parts.push(`queued at ${this.queue.indexOf(slug)} (${this.active} in flight)`);
        else parts.push("not queued");
        parts.push(`held ${this.heldSpecies}/${this.caps.species} species, ${Math.round(this.heldBytes / 1000)}/${Math.round(this.caps.bytes / 1000)} kB, ${this.models.size} loaded`);
        return parts.join("; ");
    }

    /** A loaded rig's clip (only clips that passed `rigClip`'s rule are kept at load). */
    clip(slug: string, name: string): RigClipData | null {
        return this.models.get(slug)?.clips[name] ?? null;
    }

    get(slug: string): RigModel | undefined {
        return this.models.get(slug);
    }

    get loadedCount(): number {
        return this.models.size;
    }

    get bytes(): number {
        return this.downloaded;
    }

    get busy(): boolean {
        return this.active > 0 || this.queue.length > 0;
    }

    /** What is held now against the caps: species loaded or loading, and the loaded files' bytes. */
    get held(): RigCaps {
        return {species: this.heldSpecies, bytes: this.heldBytes};
    }

    /**
     * Ask for a species' rig (once; within the caps on what is held). `first`: the animal looked at or followed, or
     * the viewer's own, which may go a little past the caps (`rigRoom`) and is loaded first. A rig that only failed to
     * arrive is asked for again after a wait that grows (`retries`).
     */
    request(slug: string, first = false) {
        if (this.disposed || this.models.has(slug) || this.queued.has(slug) || this.failed.has(slug)) return;
        if (!this.available(slug)) return;
        const failed = this.retries.get(slug);
        if (failed && performance.now() < failed.until) return;
        if (!rigRoom(this.caps, this.held, first) && !(first && this.makeRoom() && rigRoom(this.caps, this.held, true))) return;
        this.queued.add(slug);
        this.heldSpecies++;
        // (One asked for first is loaded first.)
        if (first) this.queue.unshift(slug);
        else this.queue.push(slug);
        this.pump();
    }

    /**
     * Far walk cycles (`far-walk.ts`): ask for a species' rig only to bake its walk from, when nothing else is loading;
     * the scene lets it go (`release`) as soon as it is baked, unless it is wanted drawn by then. True when asked.
     */
    requestBake(slug: string): boolean {
        if (this.disposed || this.models.has(slug) || this.queued.has(slug) || this.failed.has(slug)) return false;
        if (!this.available(slug) || this.active > 0 || this.queue.length) return false;
        const failed = this.retries.get(slug);
        if (failed && performance.now() < failed.until) return false;
        // (Past the caps: it is held only while it loads and bakes, one at a time.)
        this.queued.add(slug);
        this.heldSpecies++;
        this.queue.push(slug);
        this.pump();
        return true;
    }

    /** Let go of a loaded species' rig now (a rig asked for only to bake its walk from). */
    release(slug: string) {
        const model = this.models.get(slug);
        if (model) this.drop(model);
    }

    /**
     * Let go of rigs not drawn since `before` (seconds), oldest first, down to `keep` and until the caps have room
     * for `room` more species (`rigOverKeep`).
     */
    evict(before: number, keep: number, room = 0) {
        const over = () => rigOverKeep(this.caps, {species: this.models.size, bytes: this.heldBytes}, keep, room);
        if (!over()) return;
        const old = Array.from(this.models.values()).filter((model) => model.usedAt < before).sort((a, b) => a.usedAt - b.usedAt);
        for (const model of old) {
            if (!over()) break;
            this.drop(model);
        }
    }

    /** Let go of one rig: its place under the caps is free again. */
    private drop(model: RigModel) {
        this.models.delete(model.slug);
        this.queued.delete(model.slug);
        this.heldSpecies = Math.max(this.heldSpecies - 1, 0);
        this.heldBytes = Math.max(this.heldBytes - model.bytes, 0);
        model.geometry.dispose();
        model.texture.dispose();
        model.loco?.dispose();
        this.onEvict(model.slug);
    }

    /**
     * Room for a rig asked for first when even its allowance is spent (a reader going animal to animal faster than
     * rigs are let go): the rig drawn longest ago goes, never one drawn in the latest frame.
     */
    private makeRoom(): boolean {
        let newest = -Infinity;
        let oldest: RigModel | null = null;
        this.models.forEach((model) => {
            newest = Math.max(newest, model.usedAt);
            if (!oldest || model.usedAt < oldest.usedAt) oldest = model;
        });
        const pick = oldest as RigModel | null;
        if (!pick || pick.usedAt >= newest) return false;
        this.drop(pick);
        return true;
    }

    onEvict: (slug: string) => void = () => undefined;

    private pump() {
        if (!this.choices || this.disposed) return;
        while (this.active < this.concurrency && this.queue.length) {
            const slug = this.queue.shift()!;
            this.active++;
            this.load(slug)
                .then(() => {
                    this.retries.delete(slug);
                })
                .catch((error) => {
                    if (this.disposed) return;
                    // (A file that failed, or failed to arrive, holds nothing.)
                    this.heldSpecies = Math.max(this.heldSpecies - 1, 0);
                    console.warn(`[ark] rig ${slug}`, error instanceof Error ? error.message : error);
                    if (!worthAskingAgain(error)) {
                        this.failed.add(slug);
                        return;
                    }
                    // It only failed to arrive (the network, the bucket busy): asked for again when the scene next wants
                    // it, after a wait that grows. Before, one dropped request left the species without its rig for the visit.
                    const count = (this.retries.get(slug)?.count ?? 0) + 1;
                    this.retries.set(slug, {count, until: performance.now() + retrySeconds(count) * 1000});
                    this.queued.delete(slug);
                })
                .finally(() => {
                    this.active--;
                    this.pump();
                });
        }
    }

    /** From the first set that lists it; a file that fails falls back to the next set's (v2 → v1). */
    private async load(slug: string) {
        const sets = this.choices?.get(slug) ?? [];
        if (!sets.length) throw new ModelFileError("not listed", true);
        let last: unknown = null;
        for (const set of sets) {
            if (this.disposed) return;
            try {
                await this.loadFrom(set, slug);
                return;
            } catch (error) {
                // (Only failed to arrive: this set's file again later, not the older set's in its place.)
                if (worthAskingAgain(error)) throw error;
                last = error;
            }
        }
        throw last instanceof Error ? last : new ModelFileError(String(last), true);
    }

    private async loadFrom(set: RigSet, slug: string) {
        const version = set.index[slug];
        if (!version) throw new ModelFileError("not listed", true);
        const url = `${set.base}/${encodeURIComponent(slug)}/${encodeURIComponent(version)}.rig.glb`;
        // (A file that is not there, or is not a rig, is final: the next set's, then none. One that only failed to
        // arrive is asked for again: `model-files.ts`.)
        const response = await fetch(url, {signal: this.abort.signal});
        if (!response.ok) throw new ModelFileError(`HTTP ${response.status}`, finalStatus(response.status));
        const buffer = await response.arrayBuffer();
        this.downloaded += buffer.byteLength;
        if (this.disposed) return;
        try {
            await this.parse(set, slug, buffer);
        } catch (error) {
            throw new ModelFileError(error instanceof Error ? error.message : String(error), true);
        }
    }

    private async parse(set: RigSet, slug: string, buffer: ArrayBuffer) {
        const gltf = await this.loader.parseAsync(buffer, "");
        const extras = (gltf.parser.json as {extras?: {ark_rig?: RigExtras}}).extras?.ark_rig;
        if (!extras || !Number.isInteger(extras.bufferView) || !Array.isArray(extras.bones) || !extras.bones.length) throw new Error("no bones");
        const entry = decodeRigEntry(extras.rig);
        // The set's flight switch and the file's own entry: `rigClip`'s rule, per file.
        const own = entry ? {flight: set.flight, species: {[slug]: entry}} : null;
        if (!entry || !rigPlayable(own, slug)) throw new Error("no playable clip");
        const view = (await gltf.parser.getDependency("bufferView", extras.bufferView)) as ArrayBuffer;
        const boneCount = extras.bones.length;
        const rows = extras.rows;
        if (view.byteLength !== rows * boneCount * 12 * 2) throw new Error("bone data size");
        let skinned: SkinnedMesh | null = null;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((object) => {
            if (!skinned && (object as SkinnedMesh).isSkinnedMesh) skinned = object as SkinnedMesh;
        });
        const mesh = skinned as SkinnedMesh | null;
        if (!mesh) throw new Error("no skinned mesh");
        const grips = gripBones(mesh, extras.bones);
        const geometry = restGeometry(mesh, extras.bones);
        const restPivot = (name: string): [number, number, number] | null => {
            const bone = (mesh.skeleton.bones as Bone[]).find((b) => b.name === name);
            if (!bone) return null;
            const at = new Vector3().setFromMatrixPosition(bone.matrixWorld);
            return [at.x, at.y, at.z];
        };
        const box = geometry.boundingBox!;
        const parentOf = (name: string): string | null => {
            const bone = (mesh.skeleton.bones as Bone[]).find((b) => b.name === name);
            const up = bone?.parent as Bone | null | undefined;
            return up && (up as Bone).isBone ? up.name : null;
        };
        const sitting = sittingLook(rigLookChain(entry, slug, extras.bones, restPivot, parentOf), entry.pose ?? null, box.min.y, box.max.y);
        let look = sitting.look;
        const material = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        material.forEach((m) => m.dispose());
        mesh.geometry.dispose();
        const data = extras.layout === "bone_major" ? boneMajorToRows(new Uint16Array(view.slice(0)), boneCount, rows) : new Uint16Array(view.slice(0));
        const texture = new DataTexture(data, boneCount * 3, rows, RGBAFormat, HalfFloatType);
        texture.minFilter = NearestFilter;
        texture.magFilter = NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.needsUpdate = true;
        const clips: Record<string, RigClipData> = {};
        const listed = entry.clips && !Array.isArray(entry.clips) ? entry.clips : {};
        for (const [name, clip] of Object.entries(listed)) {
            if (!rigClip(own, slug, name)) continue;
            const row = Number(clip.row);
            const clipRows = Number(clip.rows);
            if (!Number.isInteger(row) || !Number.isInteger(clipRows) || clipRows < 2 || row < 0 || row + clipRows > rows) continue;
            clips[name] = withCycleSpeed({...clip, name, row, rows: clipRows}, Number(entry.version) || 1);
        }
        // v6 aliases (contract 8.1): a clip that failed plays its stand-in under its own name.
        for (const [missing, standIn] of Object.entries(entry.alias && typeof entry.alias === "object" ? entry.alias : {})) {
            if (!clips[missing] && clips[standIn]) clips[missing] = {...clips[standIn], name: missing};
        }
        if (!Object.keys(clips).length) {
            geometry.dispose();
            texture.dispose();
            throw new Error("no playable clip");
        }
        if (this.disposed) {
            geometry.dispose();
            texture.dispose();
            return;
        }
        const centre = geometry.boundingBox!.getCenter(new Vector3());
        const flight = flightApproved(own, slug) && Object.keys(clips).some((name) => FLIGHT_CLIPS.has(name));
        let loco: LocoLayer | null = null;
        let rowsData = data;
        let posedLie: RigModel["posedLie"] = null;
        if (this.only !== "clips") try {
            const raw = rawSkeletonOf(mesh, extras.bones, geometry, slug, entry);
            // (Development: `__arkRigDump` set to {} before the page loads collects each rig's skeleton and rest mesh, as a
            // locomotion fixture's JSON, for posing offline: the harnesses' `--dump`.)
            const dump = (globalThis as {__arkRigDump?: Record<string, unknown>}).__arkRigDump;
            if (dump) dump[slug] = {...raw, positions: Array.from(raw.positions), joints: Array.from(raw.joints), weights: Array.from(raw.weights)};
            if (this.only) await new Promise((next) => setTimeout(next));
            const locoRig = buildLocoRig(raw);
            // The skin and the clips fixed, and the posed lie and sit appended, as the rig loads (`prepareRigPoses`).
            const steps = rigPoseSteps(locoRig, slug, entry.plan ?? null, geometry, data, boneCount, clips, look, ownLyingRig(entry.code, slug), lyingV3Rig(entry.code, slug), sideOnPosedRig(entry.code, slug), this.only === "lying");
            let step = steps.next();
            while (!step.done) {
                if (this.only) await new Promise((next) => setTimeout(next));
                step = steps.next();
            }
            const prepared = step.value;
            rowsData = prepared.data;
            posedLie = prepared.posedLie;
            look = prepared.look;
            if (this.only === null) loco = new LocoLayer(locoRig, rowsData);
            if (rowsData !== data) {
                texture.image = {data: rowsData, width: boneCount * 3, height: rowsData.length / (boneCount * 12)} as unknown as typeof texture.image;
                texture.needsUpdate = true;
            }
            // ARK-CANOPY: a rig whose arms can take a hold may hang under the limbs (`locomotion/brachiate.ts`).
            if (loco?.rig.plan === "primate" && armsFit(loco.rig)) handsReady.add(slug);
        } catch (error) {
            console.warn(`[ark] loco ${slug}`, error instanceof Error ? error.message : error);
        }
        if (this.only && this.disposed) {
            geometry.dispose();
            texture.dispose();
            return;
        }
        this.models.set(slug, {
            slug,
            geometry,
            texture,
            bones: boneCount,
            clips,
            facingDeg: Number(entry.facing_deg) || 0,
            bytes: buffer.byteLength,
            data: rowsData,
            centre,
            set: set.version,
            entryVersion: Number(entry.version) || 1,
            plan: typeof entry.plan === "string" ? entry.plan : null,
            flight,
            flightOpen: entry.flight_fallback_open === true,
            code: typeof entry.code === "string" ? entry.code : null,
            look,
            lookOff: sitting.off,
            grips,
            loco,
            wings: rigWingChain(extras.bones, restPivot),
            train: trainOf(clips, extras.bones, restPivot, geometry),
            beetle: entry.plan === "insect" ? beetleOf(slug, clips, extras.bones, geometry) : null,
            usedAt: 0,
            version: set.index[slug],
            posedLie,
            dq: entry.skin === "dq"
        });
        this.heldBytes += buffer.byteLength;
        this.onLoad(slug);
    }

    /**
     * Powers you can see (decision 420; lane POWERCLIPS-SHIP's `power-clips.json`, FORMAT.md): a species' Power clips
     * appended to its loaded rig, rows after the rig's own (the same float16 3x4 rows, the same bone order). Only on
     * the v3 rig they were made on (`rig`); false otherwise, or when the bin does not fit. Let go with the rig.
     */
    addPowerClips(slug: string, rig: string, bin: ArrayBuffer, clips: ReadonlyArray<RigClip & {name: string; row: number; rows: number}>): boolean {
        const model = this.models.get(slug);
        if (!model || model.set !== 3 || model.version !== rig || model.powerClips) return false;
        const names = this.appendClips(model, bin, clips);
        if (!names) return false;
        model.powerClips = names;
        return true;
    }

    /** BROODS: a species' drive-off clips (`drive-clips.json` beside the v3 set), appended as the Power clips are (`addPowerClips`). */
    addDriveClips(slug: string, rig: string, bin: ArrayBuffer, clips: ReadonlyArray<RigClip & {name: string; row: number; rows: number}>): boolean {
        const model = this.models.get(slug);
        if (!model || model.set !== 3 || model.version !== rig || model.driveClips) return false;
        const names = this.appendClips(model, bin, clips);
        if (!names) return false;
        model.driveClips = names;
        return true;
    }

    /**
     * ANIM-PORT: a species' F-move clips (the Roblox game's attack moves, `fmove-clips.json` beside the v3 set;
     * `fmove-clips.ts`), appended as the Power clips are. Only on the rig file they were converted for: its set (v3,
     * or v6 for the pets, snakes and waterfowl re-made there; never a baked-gait v5 big cat) and its version.
     */
    addFmoveClips(slug: string, set: number, rig: string, bin: ArrayBuffer, clips: ReadonlyArray<RigClip & {name: string; row: number; rows: number}>): boolean {
        const model = this.models.get(slug);
        if (!model || (set !== 3 && set !== 6) || model.set !== set || model.version !== rig || model.fmoveClips) return false;
        const names = this.appendClips(model, bin, clips);
        if (!names) return false;
        model.fmoveClips = names;
        return true;
    }

    /**
     * ANIM-CLIPS: a species' strike, graze or sleep from the Roblox game's clips (`act-clips.json` beside the v3 set;
     * `act-clips.ts`), appended as the F-moves are, under the web's own names: only a name the rig has no clip of (a rig's
     * own is never shadowed), only on the rig file they were converted for (its set, v3 or v6, and its version).
     */
    addActClips(slug: string, set: number, rig: string, bin: ArrayBuffer, clips: ReadonlyArray<RigClip & {name: string; row: number; rows: number}>): boolean {
        const model = this.models.get(slug);
        if (!model || (set !== 3 && set !== 6) || model.set !== set || model.version !== rig || model.actClips) return false;
        const names = this.appendClips(model, bin, clips);
        if (!names) return false;
        model.actClips = names;
        return true;
    }

    /** Clips of a bin appended after the rows the rig holds now (its own, and any appended before): their names, or null. */
    private appendClips(model: RigModel, bin: ArrayBuffer, clips: ReadonlyArray<RigClip & {name: string; row: number; rows: number}>): string[] | null {
        const rowHalves = model.bones * 12;
        if (!bin.byteLength || bin.byteLength % (rowHalves * 2)) return null;
        const extra = new Uint16Array(bin);
        const binRows = extra.length / rowHalves;
        const ownRows = model.data.length / rowHalves;
        const data = new Uint16Array(model.data.length + extra.length);
        data.set(model.data, 0);
        data.set(extra, model.data.length);
        const names: string[] = [];
        for (const clip of clips) {
            if (!Number.isInteger(clip.row) || !Number.isInteger(clip.rows) || clip.rows < 2 || clip.row < 0 || clip.row + clip.rows > binRows) continue;
            if (model.clips[clip.name]) continue;
            model.clips[clip.name] = withCycleSpeed({...clip, row: ownRows + clip.row}, model.entryVersion);
            names.push(clip.name);
        }
        if (!names.length) return null;
        // (The same texture object, grown: the materials keep their uniform; its GPU copy is made again at its new size.)
        model.texture.dispose();
        model.texture.image = {data, width: model.bones * 3, height: ownRows + binRows} as unknown as typeof model.texture.image;
        model.texture.needsUpdate = true;
        model.data = data;
        model.loco?.setBakedData(data);
        model.bytes += bin.byteLength;
        this.heldBytes += bin.byteLength;
        return names;
    }

    dispose() {
        this.disposed = true;
        this.abort.abort();
        this.models.forEach((model) => {
            model.geometry.dispose();
            model.texture.dispose();
            model.loco?.dispose();
        });
        this.models.clear();
    }
}

/**
 * A rig's skin and bone rows made ready as it loads, in the order the page does it (the scans call this too, so a gate
 * measures what is drawn): the skin and clip fixes (`skinAndClipFixes`), then a four-legged rig's posed lie
 * (`posedLieRows`) and a primate's posed sit (`posedSitRows`), their rows appended and their clips put into `clips`.
 * `data` is fixed in place; the rows returned are `data` itself, or a longer copy when a posed clip was appended.
 */
export function prepareRigPoses(...given: Parameters<typeof rigPoseSteps>): RigPoses {
    return drained(rigPoseSteps(...given));
}
type RigPoses = {data: Uint16Array; posedLie: RigModel["posedLie"]; fixes: SkinFixReport; look: RigLookChain | null; lying: LyingReport | null; neck: NeckReport | null; sit: SitCheck | null};

/** All its steps at once. */
function drained<T>(steps: Generator<void, T>): T {
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
}

/** `prepareRigPoses`, a step at a time: a page that must stay quick (Ark Lite's stage) lets a frame through at each `yield`. */
export function* rigPoseSteps(rig: LocoRig, slug: string, plan: string | null, geometry: BufferGeometry, data: Uint16Array, bones: number, clips: Record<string, RigClipData>, look: RigLookChain | null = null, ownLie = false, madeLying = false, sideOnPosed = false, lyingOnly = false): Generator<void, RigPoses> {
    // ARK-ANIM (owner, batch 13): the skin and the lying clips fixed as the rig loads (`skinAndClipFixes`).
    const fixes = (globalThis as {__arkSkinFix?: boolean}).__arkSkinFix !== false ? skinAndClipFixes(rig, slug, plan, geometry, data, bones, clips) : {};
    yield;
    let rowsData = data;
    let posedLie: RigModel["posedLie"] = null;
    let lying: LyingReport | null = null;
    let sit: SitCheck | null = null;
    // ARK-ANIM round 3: a four-legged rig with no lying clip of its own lies down in a pose made from its skeleton.
    // ARK-POSE: every lying clip measured as it is drawn (`locomotion/pose-gate.ts`), a rig's own (the pilots') too: it
    // lies in whichever of its own clip and the posed lie passes and lies lower at the rump, and stands when neither does.
    const posedOn = (globalThis as {__arkPosedLie?: boolean}).__arkPosedLie !== false;
    const gateOn = (globalThis as {__arkPoseGate?: boolean}).__arkPoseGate !== false;
    const position = geometry.getAttribute("position");
    const joints = geometry.getAttribute("arkJoints");
    const weights = geometry.getAttribute("arkWeights");
    if (plan === "quadruped" && position && joints && weights) {
        const skin = {positions: position.array, joints: joints.array, weights: weights.array};
        geometry.computeBoundingBox();
        const ground = geometry.boundingBox!.min.y;
        const ownClip = [clips.lie, clips.sleep].find((clip) => clip && clipBase(clip) === "lying") ?? null;
        const measured = gateOn && ownClip ? measureLyingClip(rig, skin, rowsData, bones, ownClip, ground) : null;
        yield;
        // (PETS-RIG lean stage 12: a v3 rig whose lying set `lying.py` re-made, `madeLying` (`rig-clips.ts` lyingV3Rig), was
        // checked where it was made, every frame above the ground; it lies in its own clips, never the posed lie.)
        const own = measured && !measured.ok && (OWN_LIE_BY_EYE.has(slug) || madeLying) ? {...measured, ok: true} : measured;
        let posedMeasure: LyingMeasure | null = null;
        let chose: LyingReport["chose"] = ownClip ? "own" : "stand";
        // (PETS-RIG: a baked rig that lies in clips of its own, `ownLyingRig`, is not a pilot: its lie is weighed as any rig's.)
        const overPilot = POSED_LIE_OVER_PILOT.has(slug) && !ownLie;
        if (posedOn && !madeLying && !POSED_LIE_HELD.has(slug) && (overPilot || !(clips.sleep || clips.lie) || own || sideOnPosed)) {
            const posed = yield* posedLieSteps(rig, geometry, rowsData, bones, gateOn);
            yield;
            posedLie = posed.check;
            posedMeasure = posed.measure;
            const passes = Boolean(posed.rows);
            const better = !own || overPilot || !own.ok || (posedMeasure !== null && posedMeasure.rump < own.rump - LOWER_BY);
            if (posed.rows && passes && better) {
                rowsData = posed.rows.data;
                // (A pilot's own lying clips all go: its way up and onto a side start from its own lying pose, not this one.
                // STRUGGLE: a side set baked from this posed lie, `sideOnPosedRig`, stays: it starts and ends on it.)
                QUADRUPED_LYING_HELD.forEach((name) => (sideOnPosed && SIDE_SET.has(name) ? null : delete clips[name]));
                // (And, under the gate, every other clip on its own lying pose: the lion's lying feed, groom and yawn would
                // jump from the posed lie to the pilot's crouch. A rig with no lying clip of its own keeps its wallow and roll.)
                // (Lane SIG5, the coordinator's decision with SPECIES-ANIM-A2: a roll, a dust bathe and a wallow on the pilot's own lie
                // are carried over onto the posed lie, per bone, so they start and end on the pose the scene draws: Kit34's dog and
                // horse rolls were dropped here and the act played the standing idle tipped over.)
                const carried: RigClipData[] = [];
                if (gateOn && ownClip) {
                    const lieAt = posed.rows.clips.find((clip) => clip.name === "lie")!.row;
                    for (const name of RETARGETED_ONTO_POSED_LIE) {
                        const clip = clips[name];
                        if (!clip || clipBase(clip) !== "lying") continue;
                        const at = rowsData.length / (bones * 12);
                        rowsData = appendRows(rowsData, retargetRows(rowsData, bones, ownClip.row, lieAt, clip.row, clip.rows));
                        carried.push({...clip, row: at});
                    }
                }
                if (gateOn && ownClip) for (const [name, clip] of Object.entries(clips)) if (clipBase(clip) === "lying" || clipBase(clip) === "side") delete clips[name];
                for (const clip of posed.rows.clips) clips[clip.name] = clip;
                for (const clip of carried) clips[clip.name] = clip;
                chose = "posed";
            }
        }
        // Neither lies: it sleeps and rests on its feet (as the oryx, `POSED_LIE_HELD`), its lying clips gone.
        if (chose === "own" && own && !own.ok) {
            QUADRUPED_LYING_HELD.forEach((name) => delete clips[name]);
            for (const [name, clip] of Object.entries(clips)) if (clipBase(clip) === "lying" || clipBase(clip) === "side") delete clips[name];
            chose = "stand";
        }
        // (STRUGGLE: a side set made from the posed lie goes when the posed lie is not what it lies in.)
        if (sideOnPosed && chose !== "posed") SIDE_SET.forEach((name) => delete clips[name]);
        // A side it lies over onto (`sleep_side`) that hangs in the air goes too: it sleeps on its chest.
        if (gateOn && (chose === "own" || (chose === "posed" && sideOnPosed)) && clips.sleep_side && clipBase(clips.sleep_side) === "side") {
            const side = measureLyingClip(rig, skin, rowsData, bones, clips.sleep_side, ground);
            if (Math.max(side.frontGap, side.rearGap) > SIDE_GAP) for (const name of ["sleep_side", "side_down", "side_up", "lie_side"]) delete clips[name];
        }
        lying = {chose, own, posed: posedMeasure};
    }
    if (lyingOnly) return {data: rowsData, posedLie, fixes, look, lying, neck: null, sit};
    // ANIMATIONS (the owner, 2026-12-05: the Sumatran tiger "appears frozen" in the sea; then "ensure no other animals are
    // frozen when swimming in the water"): a rig with no stroke of its own strokes in one posed from its skeleton by its
    // body plan (`locomotion/paddle-pose.ts` strokeFamilyOf: a four-legged mammal's, a primate's or a turtle's paddle, a
    // bird's feet, a lizard's tail, an arthropod's rowing legs): in deep water, steered or wild, it strokes instead of
    // holding its idle or walking on the bed. (`__arkPosedPaddle = false`: none, for before and after.)
    const strokeFamily = strokeFamilyOf(plan);
    if (strokeFamily && !clips.paddle && !clips.swim && (globalThis as {__arkPosedPaddle?: boolean}).__arkPosedPaddle !== false) {
        const paddle = posedPaddleRows(rig, rowsData, bones, DataUtils.toHalfFloat, strokeFamily, strokeFamily === "row" && behaviourProfile(slug, plan).water === "skater");
        if (paddle) {
            rowsData = paddle.data;
            clips.paddle = paddle.clip as RigClipData;
        }
    }
    // ANIMATIONS (PC-FEEL for coordinator 70, 2026-12-05): a big cat's clamber up a leaning trunk and its leap and swipe,
    // posed from its skeleton (`locomotion/big-cat-pose.ts`), where its rig bakes neither. (`__arkPosedBigCat = false`: none.)
    // (feed_lie, ANIMATIONS for coordinator 70: lying over its carcass at a meal, two tugs a loop, where its rig bakes no
    // feed of its own; played for a big cat's meal on meat, `feed_prone`. Gated on its mesh: its body out of the carcass,
    // its head at it.)
    const wantCat = {climb: !clips.clamber && !clips.leap_swipe, feed: !clips.feed && !clips.feed_lie};
    if ((wantCat.climb || wantCat.feed) && (globalThis as {__arkPosedBigCat?: boolean}).__arkPosedBigCat !== false) {
        const cat = posedBigCatRows(slug, rig, rowsData, bones, DataUtils.toHalfFloat, position && joints && weights ? {positions: position.array, joints: joints.array, weights: weights.array} : null, wantCat);
        if (cat) {
            rowsData = cat.data;
            for (const clip of cat.clips) clips[clip.name] = clip as unknown as RigClipData;
        }
    }
    // RATITE SIT (ANIMATIONS for coordinator 70, 12-05): an ostrich, emu, rhea or cassowary sits on its hocks, posed from
    // its skeleton (`locomotion/ratite-sit.ts`): its own lying clips (rig_v6's flightless_bird lie, a hunched half crouch
    // on bent legs) go for the posed lie_down, get_up, lie and sleep. Gated on its mesh; a rig that fails keeps its own.
    // (`__arkPosedRatite = false`: its own, to compare.)
    if (position && joints && weights && (globalThis as {__arkPosedRatite?: boolean}).__arkPosedRatite !== false) {
        const sat = posedRatiteRows(slug, rig, rowsData, bones, DataUtils.toHalfFloat, {positions: position.array, joints: joints.array, weights: weights.array});
        if (sat.data) {
            rowsData = sat.data;
            RATITE_OWN_LYING.forEach((name) => delete clips[name]);
            for (const clip of sat.clips) clips[clip.name] = clip as unknown as RigClipData;
        }
    }
    // REACTION POSES (lane CALLS for coordinator 70, 2026-12-05): the cross reactions' displays no rig bakes (a dog's bark
    // and play bow, a cat's arch, a mobbing dive, a goose's neck-out hiss, a primate standing to stare and grooming, an
    // elephant's head-high threat, a zebra's kick, a squirrel's tail flicks and its climb), posed from its skeleton by its
    // role (`locomotion/reaction-pose.ts`); played while the reactive layer has it in one (`reactiveClip`). (`__arkPosedReactions = false`: none.)
    // Each is checked on its own mesh first: none that tears its skin or does not read against its idle (`REACTION_MAX_STRETCH`,
    // `REACTION_MIN_TURN`), and not a display its rig bakes itself (a dog's own play_bow).
    if ((globalThis as {__arkPosedReactions?: boolean}).__arkPosedReactions !== false) {
        const rowWorld = (at: number): Matrix4[] | null => {
            if ((at + 1) * bones * 12 > rowsData.length) return null;
            const row = new Float32Array(bones * 12);
            for (let k = 0; k < row.length; k++) row[k] = halfToFloat(rowsData[at * bones * 12 + k]);
            const world = rig.bones.map(() => new Matrix4());
            rowToWorld(rig, row, 0, world);
            return world;
        };
        // (Its own baked rows only: not the rows other lanes posed onto it before these, a posed lie's.)
        const ownRows = data.length / (bones * 12);
        const baked: Matrix4[][] = [];
        for (const clip of Object.values(clips)) {
            if (!clip || typeof clip.row !== "number" || clip.row + (clip.rows ?? 1) > ownRows) continue;
            const world = rowWorld(clip.row + Math.floor((clip.rows ?? 1) / 2));
            if (world) baked.push(world);
        }
        const triangles = geometry.getIndex();
        const skin = position && joints && weights ? {positions: position.array, joints: joints.array, weights: weights.array, index: triangles ? triangles.array : null} : null;
        const refused: ReactionRefusal[] = [];
        const reactions = posedReactionRows(slug, rig, rowsData, bones, DataUtils.toHalfFloat, skin, {idle: clips.idle ? rowWorld(clips.idle.row) : null, has: (name) => !!clips[name], baked, refused});
        // (Each kind's refusals, for a look in the console: `__arkReactionRefusals`.)
        if (refused.length) ((globalThis as {__arkReactionRefusals?: Record<string, ReactionRefusal[]>}).__arkReactionRefusals ??= {})[slug] = refused;
        if (reactions) {
            rowsData = reactions.data;
            for (const clip of reactions.clips) if (!clips[clip.name]) clips[clip.name] = clip as unknown as RigClipData;
        }
    }
    // Lane ark-sleep: a primate sleeps sitting hunched, posed from its skeleton (`locomotion/sit-sleep-pose.ts`), not
    // the rig's own crouch on all fours. (`__arkPosedSit = false`: the rig's own, to compare.)
    // (PRIMATES, 2026-12-01: a rig that bakes its own brachiation, the siamang's from `pets/gibbon.py`, bakes its own
    // sitting sleep too, upright with its knees to its chest and its arms round them, and keeps it.)
    if (plan === "primate" && !bakesOwnSit(clips) && (globalThis as {__arkPosedSit?: boolean}).__arkPosedSit !== false && !(gateOn && POSED_SIT_HELD.has(slug))) {
        const sitIndex = gateOn ? geometry.getIndex() : null;
        const posed = position && joints && weights ? posedSitRows(rig, {positions: position.array, joints: joints.array, weights: weights.array}, rowsData, bones, DataUtils.toHalfFloat, sitIndex ? sitIndex.array : null) : null;
        sit = posed?.check ?? null;
        if (posed?.data) {
            rowsData = posed.data;
            for (const clip of posed.clips) clips[clip.name] = clip as RigClipData;
        }
    }
    // ARK-POSE: a mammal's look fitted to its neck's skin, and each clip's share of it (`locomotion/neck-gate.ts`).
    let neck: NeckReport | null = null;
    const cls = mammalLookClass(plan, Object.keys(clips));
    const index = geometry.getIndex();
    if (gateOn && cls && look && index && position && joints && weights) {
        const skin = {positions: position.array, joints: joints.array, weights: weights.array};
        const region = neckRegion(rig, skin, index.array);
        if (region) {
            const DEG = Math.PI / 180;
            const fit = fitMammalLook(region, skin, rig, look, cls, {caps: {yaw: look.yaw / DEG, up: look.up / DEG, down: look.down / DEG}, neckShare: look.neckShare});
            look = {...look, yaw: fit.caps.yaw * DEG, up: fit.caps.up * DEG, down: fit.caps.down * DEG, neckShare: fit.neckShare};
            // Its clips' own head turns no further round than its look goes (`bird-neck.ts` capHeadYawRows).
            const clipYaw = capHeadYawRows(rig, rowsData, bones, fit.caps.yaw);
            const shares: Record<string, number> = {};
            const row = new Float32Array(bones * 12);
            const seen = new Map<number, number>();
            for (const clip of Object.values(clips)) {
                let share = seen.get(clip.row);
                if (share === undefined) {
                    // (Its row with the head furthest from rest: the bones alone say which, no skin.)
                    let worst = 0;
                    let at = clip.row;
                    for (let f = 0; f < clip.rows; f += 2) {
                        const turn = headTurnDeg(rig, floatRow(rowsData, bones, clip.row + f, row));
                        if (turn > worst) {
                            worst = turn;
                            at = clip.row + f;
                        }
                    }
                    share = worst < HELD_TURN_DEG ? 1 : worst >= LOOK_OFF_TURN_DEG ? 0 : clipLookShare(region, skin, floatRow(rowsData, bones, at, row), bones, look, fit.neckShare, fit.caps).share;
                    seen.set(clip.row, share);
                }
                if (share < 1) {
                    clip.lookShare = share;
                    shares[clip.name] = share;
                }
            }
            neck = {fit, shares, clipYaw};
        }
    }
    // (PETS-RIG lean stage 13: a made rig lying on its side (`madeLying`, its `lie` posture "side": the macropods) takes no
    // head look while it lies down, lies or gets up: the look turns the neck and head about their standing pivots, and on a
    // body rolled onto its flank that swung the head and chest round at whatever it watched.)
    if (madeLying && clips.lie?.posture === "side") for (const name of SIDE_LYING_CLIPS) if (clips[name]) clips[name].lookShare = 0;
    // (STRUGGLE: so does a side set made on the posed lie, the body rolled onto its flank.)
    if (sideOnPosed) SIDE_SET.forEach((name) => clips[name] && (clips[name].lookShare = 0));
    return {data: rowsData, posedLie, fixes, look, lying, neck, sit};
}

/** The clips of a made side-lying rig that take no head look (`prepareRigPoses`). */
export const SIDE_LYING_CLIPS = ["lie_down", "lie", "sleep_side", "get_up", "get_up_fast"] as const;

/** ARK-POSE: a mammal rig's look as fitted, and the clips that take less than all of it (`RigClipData.lookShare`). */
export type NeckReport = {fit: MammalLookFit; shares: Record<string, number>; clipYaw: {worstBefore: number; worstAfter: number; changed: number}};

/** ARK-POSE: what a four-legged rig lies in, and its own lying clip's and the posed lie's measures (`locomotion/pose-gate.ts`). */
export type LyingReport = {chose: "own" | "posed" | "stand"; own: LyingMeasure | null; posed: LyingMeasure | null};

/**
 * The pilot rigs whose own lying clips give way to the posed lie (coordinator, ARK-ANIM round 3: "bear, grizzly, pig,
 * dog, cat"; then the horse, whose pilot lie lay flat and turned over, the owner's "rotated"). Every other four-legged rig takes it only when it has no lying clip (`QUADRUPED_LYING_HELD`).
 */
export const POSED_LIE_OVER_PILOT: ReadonlySet<string> = new Set(["domestic-dog", "domestic-cat", "domestic-horse"]);
/**
 * Rigs whose posed lie passes the gate but reads wrong (each looked at, batch 14 round 5): the addax's, walia ibex's and
 * oribi's one hind leg, rigged from the top of the rump, folds out behind and up; the pikas' and the poodle's bodies
 * fold flat into a sheet; the Arabian oryx's re-rig (round 6) drags its rump and tail out long behind it. They sleep
 * standing until they are rigged again.
 */
export const POSED_LIE_HELD: ReadonlySet<string> = new Set(["addax", "walia-ibex", "oribi", "american-pika", "ili-pika", "poodle", "arabian-oryx"]);
/**
 * ARK-CLIPS-2: pilot rigs whose own lying clip the gate turns down but which lie right (each looked at, from its side,
 * lying and asleep, in Blender and in this scene). A rabbit's loaf and a ground squirrel's flat rest hold the rump
 * higher over the shoulder than the gate's four-legged measure allows; their bellies and folded legs are on the ground.
 * (PETS-RIG lean stage 5: the European rabbit's baked loaf too, looked at in Blender close-ups; the gate stood it.)
 */
export const OWN_LIE_BY_EYE: ReadonlySet<string> = new Set(["domestic-rabbit", "eastern-cottontail", "european-rabbit", "black-tailed-prairie-dog", "plantain-squirrel"]);
/** PRIMATES: whether a primate's rig bakes its own sit and sleep (with its own brachiation: `pets/gibbon.py`). */
export function bakesOwnSit(clips: Readonly<Record<string, unknown>>): boolean {
    return Boolean(clips.brachiate && clips.sleep && clips.sit);
}
/**
 * ARK-POSE (coordinator, batch 14d): primates whose posed sit is held; they sleep in the rig's own crouch until the
 * model is made again (`docs/ark/remake-list.json`). The toque macaque's model was made looking back over its right
 * shoulder: its head is about 85 degrees round at rest, and its bones were set as for a head facing ahead, so its face
 * is the neck bone's and the head bone holds the crown alone. Sitting, its head could be levelled but not brought to
 * face ahead: turned back at the neck, the neck read 2.18 and its skin was a band round the throat.
 */
export const POSED_SIT_HELD: ReadonlySet<string> = new Set([]);

/**
 * ARK-ANIM round 3 (decision 447): the posed lie's rows appended to a rig's bone rows (`locomotion/lie-pose.ts`): the
 * way down (`lie_down`, eased over `LIE_SECONDS`), the way back up (`get_up`), and the pose held (`lie` and `sleep`,
 * base lying). Null rows when the rig fails the pose's check (it keeps the scene's own posture, `sleep.ts`).
 */
export function posedLieRows(...given: Parameters<typeof posedLieSteps>): PosedLieRows {
    return drained(posedLieSteps(...given));
}
type PosedLieRows = {check: NonNullable<RigModel["posedLie"]>; rows: {data: Uint16Array; clips: RigClipData[]} | null; measure: LyingMeasure | null};

/** `posedLieRows`, a step at a time (`rigPoseSteps`). */
function* posedLieSteps(rig: LocoRig, geometry: BufferGeometry, data: Uint16Array, bones: number, gate = false): Generator<void, PosedLieRows> {
    const position = geometry.getAttribute("position");
    const joints = geometry.getAttribute("arkJoints");
    const weights = geometry.getAttribute("arkWeights");
    if (!position || !joints || !weights) return {check: {ok: false, reason: "no skin", belly: 1, sink: 0}, rows: null, measure: null};
    const mesh = {positions: position.array, joints: joints.array, weights: weights.array};
    geometry.computeBoundingBox();
    const ground = geometry.boundingBox!.min.y;
    // The poses it tries, in order: each fold with its legs' turn out solved (`lie-pose.ts` solveSplay), then, under the
    // gate, each at the one fixed turn (the pose before ARK-POSE). The first that passes its own check and the lying
    // gate (`pose-gate.ts`) is its lie; none: the first try's reason.
    const tries: Array<[(typeof LIE_FOLDS)[number], boolean]> = LIE_FOLDS.map((fold) => [fold, true]);
    if (gate) for (const fold of LIE_FOLDS) tries.push([fold, false]);
    let lie: LiePose | null = null;
    let measure: LyingMeasure | null = null;
    let first: {check: LiePose["check"]; measure: LyingMeasure | null} | null = null;
    const row1 = new Float32Array(bones * 12);
    for (const [fold, solved] of tries) {
        const next = new LiePose(rig, mesh, fold, solved);
        yield;
        // (Measured as stored: half floats.)
        const m = gate && next.check.ok ? measureLying(rig, mesh, next.row(1, row1).map((v) => DataUtils.fromHalfFloat(DataUtils.toHalfFloat(v))), ground) : null;
        yield;
        first ??= {check: next.check, measure: m};
        if (next.check.ok && (!m || m.ok)) {
            lie = next;
            measure = m;
            break;
        }
    }
    if (!lie) {
        const check = first!.check.ok && first!.measure ? {...first!.check, ok: false, reason: first!.measure.reason} : first!.check;
        return {check, rows: null, measure: first!.measure};
    }
    const pose: LiePose = lie;
    const per = bones * 12;
    const own = data.length / per;
    const down = Array.from({length: LIE_FRAMES + 1}, (_, k) => easeInOutCubic(k / LIE_FRAMES));
    const ts = [...down, ...down.slice().reverse(), 1, 1];
    const out = new Uint16Array(data.length + ts.length * per);
    out.set(data, 0);
    const row = new Float32Array(per);
    ts.forEach((t, k) => {
        pose.row(t, row);
        const o = data.length + k * per;
        for (let i = 0; i < per; i++) out[o + i] = DataUtils.toHalfFloat(row[i]);
    });
    return {check: pose.check, rows: {data: out, clips: posedLieClips(own)}, measure};
}

/** Lane SIG5: the clips on a pilot's own lie that are carried over onto the posed lie (`prepareRigPoses`), not dropped. */
export const RETARGETED_ONTO_POSED_LIE: readonly string[] = ["roll", "dust_bathe", "wallow"];

/**
 * Lane SIG5: a clip on one lying pose moved onto another, bone by bone: each frame's matrix S(f) becomes
 * to · from⁻¹ · S(f), where `from` is the pose the clip was made on (the pilot's own lie, its first frame) and `to` the
 * pose it should play on (the posed lie). A frame equal to `from` comes out as `to` exactly; the clip's motion away
 * from its lie is kept, turned and moved with each bone. Rows are 3×4 row-major half floats, 12 a bone.
 */
export function retargetRows(data: Uint16Array, bones: number, fromRow: number, toRow: number, clipRow: number, rows: number): Float32Array {
    const per = bones * 12;
    const f = (row: number, b: number, k: number) => DataUtils.fromHalfFloat(data[row * per + b * 12 + k]);
    const out = new Float32Array(rows * per);
    const delta = new Float64Array(12);
    for (let b = 0; b < bones; b++) {
        // from⁻¹ (rigid: Rᵀ, −Rᵀt; a lie's bone matrices carry no scale), then delta = to · from⁻¹.
        const r = [0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => f(fromRow, b, k));
        const t = [f(fromRow, b, 3), f(fromRow, b, 7), f(fromRow, b, 11)];
        const inv = [r[0], r[3], r[6], -(r[0] * t[0] + r[3] * t[1] + r[6] * t[2]), r[1], r[4], r[7], -(r[1] * t[0] + r[4] * t[1] + r[7] * t[2]), r[2], r[5], r[8], -(r[2] * t[0] + r[5] * t[1] + r[8] * t[2])];
        mul34(Array.from({length: 12}, (_, k) => f(toRow, b, k)), inv, delta);
        const frame = new Float64Array(12);
        const res = new Float64Array(12);
        for (let i = 0; i < rows; i++) {
            for (let k = 0; k < 12; k++) frame[k] = f(clipRow + i, b, k);
            mul34(delta, frame, res);
            for (let k = 0; k < 12; k++) out[i * per + b * 12 + k] = res[k];
        }
    }
    return out;
}

/** a · b for 3×4 row-major affine matrices (the implied bottom row 0 0 0 1). */
function mul34(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array): void {
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 4; j++) {
            out[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
        }
    }
}

function appendRows(data: Uint16Array, rows: Float32Array): Uint16Array {
    const out = new Uint16Array(data.length + rows.length);
    out.set(data, 0);
    for (let i = 0; i < rows.length; i++) out[data.length + i] = DataUtils.toHalfFloat(rows[i]);
    return out;
}

/** The posed lie's clips after a rig's own `own` rows: the way down, the way up, and the held lie (as `lie` and `sleep`). */
export function posedLieClips(own: number): RigClipData[] {
    const n = LIE_FRAMES + 1;
    const clip = (name: string, at: number, rows: number, loop: boolean, seconds: number, base?: string): RigClipData => ({name, row: own + at, rows, frames: rows - 1, loop, seconds, pass: true, ...(base ? {base} : {})}) as RigClipData;
    return [clip("lie_down", 0, n, false, LIE_SECONDS), clip("get_up", n, n, false, LIE_SECONDS), clip("lie", 2 * n, 2, true, 4, "lying"), clip("sleep", 2 * n, 2, true, 4, "lying")];
}

/**
 * ARK-ANIM (the owner on batch 13: the eared dove's and the robin's necks tearing, a resting horse in mid-air with its
 * muzzle bent and its tail torn, a sleeping elk's legs in the ground): a rig's skin and clips fixed as it loads, in
 * place (the rest mesh is unchanged; only how the bones move it). Birds: head turns capped and spread, the wing off the
 * neck (`locomotion/bird-neck.ts`). Four-legged: lying clips seated by their lowest point, the tail off the hind legs,
 * an equid's muzzle on its head (`locomotion/skin-fixes.ts`).
 */
export function skinAndClipFixes(rig: LocoRig, slug: string, plan: string | null, geometry: BufferGeometry, data: Uint16Array, bones: number, clips: Record<string, RigClipData>): SkinFixReport {
    const position = geometry.getAttribute("position");
    const joints = geometry.getAttribute("arkJoints");
    const weights = geometry.getAttribute("arkWeights");
    const report: SkinFixReport = {};
    if (!position || !joints || !weights) return report;
    const skin = {positions: position.array, joints: joints.array as Uint8Array, weights: weights.array as Float32Array};
    const names = rig.bones.map((b) => b.name);
    if (isBirdRig(plan, names)) {
        const limits = birdYawLimits(slug);
        // Its split: the head-heavy one, or the neck-heavy one where its neck stretches less so (`pickBirdShares`).
        const index = geometry.getIndex();
        const split = index ? pickBirdShares(rig, skin, index.array, limits.cap, limits.shares) : {shares: limits.shares, stretch: []};
        report.birdShares = split.shares;
        report.birdYaw = spreadBirdRows(rig, data, bones, limits.cap, split.shares);
        // (The wing kept off the neck, `birdWingWeights`, is not applied: across the 654 bird rigs it stretched the seam it
        // made 2–8 times further at the capped turn. With the turn capped and mostly on the head the neck moves 18° at
        // most and the wing's top no longer folds over it.)
    }
    if (plan === "quadruped") {
        report.tailVertices = tailOffLegs(rig, skin);
        // (The rig harness's `?flank=0` compares without it.)
        if ((globalThis as {__arkFlankFix?: boolean}).__arkFlankFix !== false) report.flankVertices = flankOffLegs(rig, skin);
        if (isEquid(slug)) report.muzzleVertices = rigidMuzzle(rig, skin);
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const legs = new Set(names.flatMap((name, i) => (/^leg\d+[LR]_/.test(name) ? [i] : [])));
        report.seated = seatLyingRows(skin, box.min.y, box.max.z - box.min.z, legs, data, bones, clips as unknown as Record<string, {row: number; rows: number; base?: string; ends?: string; starts?: string}>);
    }
    joints.needsUpdate = true;
    weights.needsUpdate = true;
    return report;
}
export type SkinFixReport = {
    birdYaw?: {worstBefore: number; worstAfter: number};
    birdShares?: readonly [number, number, number];
    wingVertices?: number;
    tailVertices?: number;
    flankVertices?: number;
    muzzleVertices?: number;
    seated?: Record<string, {belly: number; low: number; shift: number}>;
};

/**
 * A rig's skeleton as the locomotion layer reads it (`locomotion/skeleton.ts` buildLocoRig): its texture bones, their
 * parents and rest matrices (the mesh's space), and the rest mesh with its skin (`restGeometry`).
 */
export function rawSkeletonOf(mesh: SkinnedMesh, boneNames: string[], geometry: BufferGeometry, slug: string, entry: Pick<RigEntry, "plan" | "pose">): RawSkeleton {
    const bones = mesh.skeleton.bones as Bone[];
    const byName = new Map(bones.map((bone) => [bone.name, bone]));
    const rest = boneNames.map((name) => {
        const bone = byName.get(name);
        if (!bone) throw new Error(`no bone ${name}`);
        return Array.from(bone.matrixWorld.elements);
    });
    const parents = boneNames.map((name) => {
        let parent = byName.get(name)?.parent ?? null;
        // The first texture bone up the tree (a parent outside the texture, the rig's root, carries no weight).
        while (parent && !boneNames.includes(parent.name)) parent = parent.parent;
        return parent && boneNames.includes(parent.name) ? parent.name : null;
    });
    return {
        slug,
        plan: typeof entry.plan === "string" ? entry.plan : null,
        pose: entry.pose ?? null,
        bones: boneNames,
        parents,
        rest,
        positions: geometry.getAttribute("position").array,
        joints: geometry.getAttribute("arkJoints").array,
        weights: geometry.getAttribute("arkWeights").array
    };
}

/**
 * The skinned mesh in its rest pose, in the model's space (what the bone
 * matrices start from), as a plain geometry with float positions and
 * normals, the uv, and the skin renumbered to the texture's bones.
 */
export function restGeometry(mesh: SkinnedMesh, boneNames: string[]): BufferGeometry {
    const source = mesh.geometry;
    const position = source.getAttribute("position");
    const normal = source.getAttribute("normal");
    const uv = source.getAttribute("uv");
    const skinIndex = source.getAttribute("skinIndex");
    const skinWeight = source.getAttribute("skinWeight");
    if (!position || !skinIndex || !skinWeight) throw new Error("no skin");
    const count = position.count;
    const bones = mesh.skeleton.bones as Bone[];
    // A joint that is not one of the texture's bones (the rig's root) carries no weight: bone 0.
    const remap = bones.map((bone) => Math.max(boneNames.indexOf(bone.name), 0));
    const jointMatrices = bones.map((bone, i) => new Matrix4().multiplyMatrices(bone.matrixWorld, mesh.skeleton.boneInverses[i]));
    const toWorld = new Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
    const blended = new Matrix4();
    const weighted = new Matrix4();
    const normalMatrix = new Matrix3();
    const v = new Vector3();
    const n = new Vector3();
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const joints = new Uint8Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        blended.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        let total = 0;
        for (let k = 0; k < 4; k++) {
            const w = skinWeight.getComponent(i, k);
            const j = skinIndex.getComponent(i, k);
            joints[i * 4 + k] = remap[j] ?? 0;
            weights[i * 4 + k] = w;
            total += w;
            if (w <= 0 || !jointMatrices[j]) continue;
            weighted.copy(jointMatrices[j]);
            const e = weighted.elements;
            const out = blended.elements;
            for (let m = 0; m < 16; m++) out[m] += e[m] * w;
        }
        if (total > 0 && Math.abs(total - 1) > 1e-3) {
            for (let k = 0; k < 4; k++) weights[i * 4 + k] /= total;
            const out = blended.elements;
            for (let m = 0; m < 16; m++) out[m] /= total;
        }
        if (total <= 0) blended.identity();
        blended.premultiply(toWorld).multiply(mesh.bindMatrix);
        v.fromBufferAttribute(position, i).applyMatrix4(blended);
        positions[i * 3] = v.x;
        positions[i * 3 + 1] = v.y;
        positions[i * 3 + 2] = v.z;
        if (normal) {
            normalMatrix.getNormalMatrix(blended);
            n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
            normals[i * 3] = n.x;
            normals[i * 3 + 1] = n.y;
            normals[i * 3 + 2] = n.z;
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    if (normal) geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    if (uv) {
        const uvs = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
            uvs[i * 2] = uv.getX(i);
            uvs[i * 2 + 1] = uv.getY(i);
        }
        geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    }
    geometry.setAttribute("arkJoints", new BufferAttribute(joints, 4));
    geometry.setAttribute("arkWeights", new BufferAttribute(weights, 4));
    const index = source.getIndex();
    if (index) geometry.setIndex(new BufferAttribute(index.array.slice(0), 1));
    if (!normal) geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

// MARK: Playing

/** One clip playing on an animal: its name and where in its cycle (0…1, or 0…1 once through for a one-shot). */
export type RigPlay = {name: string; phase: number};

/** What an animal's rig is doing: the clip now, the one it is leaving (fading out), and how far it has faded. */
export type RigState = {
    weight: number;
    now: RigPlay;
    from: RigPlay | null;
    fade: number;
    last: Vector3 | null;
    /** In the air on its rig (from its take-off until its landing has played). */
    flying: boolean;
    /** Its path's climb angle (radians, + up) and turn rate (radians a second, + left), eased; its last heading. */
    climb: number;
    /** How fast it goes down (scene units a second, + down; eased): head first down a trunk plays climb_down. */
    sink?: number;
    turn: number;
    yaw: number | null;
    /** When (the scene's clock, seconds) its last landing ended: no take-off on the tail of the same flight. */
    landedAt: number;
    /**
     * Its pace (model units a second) for choosing a clip, eased: a path that moves in steps (the reactive layer's
     * offset on alternate frames) never flips walk and graze, or walk and run, frame by frame.
     */
    pace: number;
    /** A clip played by distance: how fast it moves against the clip's own ground speed (1: its natural pace). 0 otherwise. */
    ratio: number;
    /** Moving backwards (backing off, a step back): its walk plays in reverse. */
    reverse: boolean;
    /** Its base pose now (contract 8.3), and the transition playing toward another, if any. */
    base: RigBase;
    toward: {clip: string; ends: RigBase} | null;
    /**
     * ARK-CONTACT (the owner, 2026-11-21: "zooming in and out on a resting animal makes it get up and lie back down"):
     * out of its rig (a far or near level) since it last played: its first clip back starts in that clip's own pose,
     * never the way into it (a lie_down for a horse already lying, a get_up on the way out).
     */
    entering?: boolean;
    /** The locomotion layer's state on it (`locomotion/layer.ts`), and its gait this frame. */
    loco?: LocoAnimal;
    /** Lane SURFACES: the gait on its ladder its clip was last chosen for (`locomotion/gait-clip.ts`; held near the edges). */
    ladderGait?: GaitName | null;
    /** Lane SURFACES: a kangaroo or wallaby hopping (past its switch speed), else on five legs (`locomotion/macropod.ts`). */
    macropodHop?: boolean;
};

export const RIG_FADE_SECONDS = 0.25;

export function newRigState(): RigState {
    return {weight: 0, now: {name: "idle", phase: 0}, from: null, fade: 1, last: null, flying: false, climb: 0, turn: 0, yaw: null, landedAt: -1e9, pace: 0, ratio: 0, reverse: false, base: "stand", toward: null, entering: true};
}

/** Switch to a clip (a cross-fade from the one playing). */
export function rigSwitch(state: RigState, name: string, phase = 0) {
    if (state.now.name === name) return;
    state.from = {...state.now};
    state.now = {name, phase};
    state.fade = 0;
}

/**
 * The ground clip for a pace (model units a second), from the clips in order of preference (walk, run, hop,
 * slither): the first while its own pace covers the speed within 1.5 times (1.7 while it plays, so it doesn't flip
 * at the edge); faster than that, the faster gait whose own pace is nearest the speed (a run, or a bird's hop when
 * it is the quicker). A bird whose hop is slower than its walk keeps walking. Played by the distance covered, its
 * feet stay planted.
 */
export function paceClip(speed: number, clips: readonly RigClipData[], current?: string | null): RigClipData | null {
    const usable = clips.filter((c) => (c.ground_speed ?? 0) > 0);
    if (!usable.length) return null;
    const first = usable[0];
    const covers = (c: RigClipData) => speed <= c.ground_speed! * (c.name === current ? 1.7 : 1.5);
    if (covers(first)) return first;
    const faster = usable.filter((c) => c.ground_speed! > first.ground_speed!);
    if (!faster.length) return first;
    const off = (c: RigClipData) => Math.abs(Math.log(Math.max(speed, 1e-6) / c.ground_speed!));
    return faster.reduce((best, c) => (off(c) < off(best) ? c : best));
}

/**
 * BIG-CATS: the ground clip for a pace on a rig that bakes its own gaits (`bakedGaitRig`), from its gaits slowest
 * first (`BAKED_STRIDES`): the first whose own pace covers the speed within 1.35 times (1.5 while it plays), else
 * its fastest. Each is baked at the pace it is for (the stroll half a trip's, the walk the trip's own, `walkPace`,
 * the trot 1.2 times it, the gallop the run's), so a trip plays the walk at any pace walking goes (PACE_FLOOR to
 * PACE_CAP of it, `behaviour-profile.ts`) and a run or a clash the gallop (2.1 times it and up); the trot shows
 * only in between. While a clip still fades out (`fading`) it keeps the gait it is fading to: a third within a
 * quarter of a second would cut the first off mid-blend.
 */
export function bakedPaceClip(speed: number, clips: readonly RigClipData[], current?: string | null, fading = false): RigClipData | null {
    const usable = clips.filter((c) => (c.ground_speed ?? 0) > 0);
    if (!usable.length) return null;
    const playing = usable.find((c) => c.name === current);
    if (fading && playing) return playing;
    // (Slowest first by its own baked pace: a rabbit's hop and bound sit among the walk and run wherever their paces fall.)
    const byPace = usable.slice().sort((a, b) => a.ground_speed! - b.ground_speed!);
    return byPace.find((c) => speed <= c.ground_speed! * (c.name === current ? 1.5 : 1.35)) ?? byPace[byPace.length - 1];
}

/**
 * Every visible animal's gait, rigged or not: where it was drawn, how far through its step cycle (by the distance it
 * covers: a cycle, two steps, every 0.6 body lengths), and its pace (m/s, eased over about 0.3 s so a stepped path
 * reads as one pace). It picks which movers get a rig from the island view, and gives every mover without one a
 * cheap gait (`gaitPose`), so nothing slides along still.
 */
export type Gait = {x: number; z: number; phase: number; speed: number; yaw?: number};

/**
 * gfx (PLACE): how far its feet go as it turns on the spot (m): a turning body steps round, its feet on an arc about a
 * third of its length out from its middle. The owner, 2026-11-16: "horses seem to spin around on one spot": a big
 * walker's turn on the spot before it sets off (`behaviour-schedule.ts`, TURN_RATE 1.6 rad/s: a horse's half turn in
 * 2 s) played with its feet still, the whole body pivoting like a turntable. Only a real turn steps (over a third of a
 * radian a second); a cut in its heading (a new spot) is no step.
 */
export function turnSteps(dyaw: number, dt: number, length: number): number {
    let d = dyaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const turn = Math.abs(d);
    if (dt <= 0 || turn > Math.PI * 0.75 || turn / dt < 0.35) return 0;
    return turn * 0.35 * length;
}

export function stepGait(gait: Gait | null | undefined, x: number, z: number, dt: number, length: number, yaw?: number): Gait {
    if (!gait) return {x, z, phase: 0, speed: 0, ...(yaw === undefined ? {} : {yaw})};
    const moved = Math.hypot(x - gait.x, z - gait.z);
    // A jump (a new spot, an act's cut) is no step.
    const walked = moved > Math.max(length * 4, 2) ? 0 : moved;
    // (Turning on the spot steps too: `turnSteps`.)
    const turned = yaw !== undefined && gait.yaw !== undefined ? turnSteps(yaw - gait.yaw, dt, length) : 0;
    const step = turned > 0 ? Math.hypot(walked, turned) : walked;
    gait.phase = (gait.phase + step / Math.max(0.6 * length, 0.02)) % 1000;
    if (dt > 0) gait.speed += (step / dt - gait.speed) * Math.min(dt * 3.5, 1);
    gait.x = x;
    gait.z = z;
    if (yaw !== undefined) gait.yaw = yaw;
    return gait;
}

/** Whether it moves now at a walk or more (not a shuffle in place): a fifth of its body length a second. */
export function gaitMoving(gait: Gait | null | undefined, length: number): boolean {
    return Boolean(gait && gait.speed > 0.2 * Math.max(length, 0.05));
}

/**
 * The cheap gait of a mover with no rig: the body bobs up at every step and rocks a little side to side and fore and
 * aft with its steps, as much as it moves (none standing, full from about half a body length a second).
 */
export function gaitPose(gait: Gait, length: number, height: number): {weight: number; bob: number; roll: number; pitch: number} {
    const weight = Math.min(Math.max((gait.speed / Math.max(length, 0.05) - 0.1) / 0.4, 0), 1);
    if (weight <= 0) return {weight: 0, bob: 0, roll: 0, pitch: 0};
    const a = Math.PI * 2 * gait.phase;
    return {
        weight,
        bob: weight * 0.035 * height * Math.abs(Math.sin(a)),
        roll: weight * 0.045 * Math.sin(a),
        pitch: weight * 0.025 * Math.sin(2 * a)
    };
}

/**
 * Which way its moving clip plays: backwards while the body moves back along its facing (more than half of the step
 * against the way it faces: backing off from a threat or the camera, a step back), forwards again once the step is
 * more forward than not. Sideways steps keep the clip forwards. A walk played forwards while the body goes back is
 * the "going backwards" moonwalk.
 */
export function stepReverses(was: boolean, dx: number, dz: number, yaw: number): boolean {
    const flat = Math.hypot(dx, dz);
    if (flat < 1e-6) return was;
    const forward = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / flat;
    return was ? forward < 0.2 : forward < -0.5;
}

/**
 * A clip's ground speed as the scene uses it: the speed the body moves for its feet to stay planted, so that
 * `ground_speed × seconds` is the distance a full cycle covers (`cyclesFor`).
 *
 * A v2 file already says so (contract section 3.2: `stride` = sweep / duty). A v1 file's `ground_speed` is the
 * stance sweep a second (`stride` = the sweep), which understates the body's speed by 1 / duty (contract section 6):
 * played by it, a walk's legs cycle 1.6 times too fast and a run's 2.6 times, and the feet slide (the owner's
 * "walking animations seem weird" and the moonwalk "going backwards"). So a v1 moving clip's speed is divided by
 * its duty (its own `duty`, else the contract's: walk 0.62, run 0.38, climb 0.72).
 */
export function withCycleSpeed<T extends RigClip>(clip: T & {name: string}, entryVersion: number): T & {name: string} {
    if (entryVersion >= 2 || !clip.ground_speed) return clip;
    const stated = Number((clip as {duty?: number}).duty);
    const duty = stated > 0.05 && stated < 1 ? stated : V1_DUTY[clip.name];
    if (!duty) return clip;
    return {...clip, ground_speed: clip.ground_speed / duty};
}
const V1_DUTY: Record<string, number> = {walk: 0.62, run: 0.38, climb: 0.72};

/**
 * The texture rows of a clip at a phase, for the shader: the frame's row,
 * the next row, and how far between. Looping clips wrap (their last row is
 * their first frame again); a one-shot holds its last frame.
 */
export function clipRows(clip: RigClipData, phase: number): [number, number, number] {
    const frames = clip.rows - 1;
    const p = clip.loop ? ((phase % 1) + 1) % 1 : Math.min(Math.max(phase, 0), 1);
    const at = p * frames;
    const f0 = Math.min(Math.floor(at), frames);
    const f1 = Math.min(f0 + 1, frames);
    return [clip.row + f0, clip.row + f1, at - f0];
}

/**
 * How far through its cycle a clip moves for a distance walked (model
 * units): the feet stay planted when the root moves at the clip's own
 * ground speed, whatever the pace.
 */
export function cyclesFor(clip: RigClip, distance: number): number {
    const perCycle = (clip.ground_speed ?? 0) * clip.seconds;
    return perCycle > 1e-6 ? distance / perCycle : 0;
}

/**
 * How far a clip's own root motion has carried the body's middle from where
 * it stood (model units), at a phase: the first bone's matrix applied to the
 * rest mesh's middle. A leap carries its body forward in the clip; the scene
 * already moves it along its path, so it takes this off.
 */
export function rootOffset(model: RigModel, clip: RigClipData, phase: number, out: Vector3, fromRest = false): Vector3 {
    const [r0, r1, t] = clipRows(clip, phase);
    const c = model.centre;
    const at = (row: number, axis: number) => {
        const base = row * model.bones * 12 + axis * 4;
        const d = model.data;
        return halfToFloat(d[base]) * c.x + halfToFloat(d[base + 1]) * c.y + halfToFloat(d[base + 2]) * c.z + halfToFloat(d[base + 3]);
    };
    const first = clip.row;
    for (let axis = 0; axis < 3; axis++) {
        const value = at(r0, axis) * (1 - t) + at(r1, axis) * t;
        // From where the clip began (its first frame), so a clip that starts in place adds nothing then; or from the
        // rest pose (a landing or a climb out of the water ends there, it does not start there).
        const start = fromRest ? (axis === 0 ? c.x : axis === 1 ? c.y : c.z) : at(first, axis);
        if (axis === 0) out.x = value - start;
        else if (axis === 1) out.y = value - start;
        else out.z = value - start;
    }
    return out;
}

/**
 * Clips whose own root motion the scene's path already makes: take-off and
 * landing rise and come down on the path, and the bank's way into and out
 * of the water goes where the schedule (and the depth band) puts it. The
 * scene takes the clip's body offset from the rest pose off, so the body
 * keeps to its path while the clip moves its legs, wings and back.
 */
export const PATH_CARRIED_CLIPS: ReadonlySet<string> = new Set(["takeoff", "land", "enter_water", "exit_water", "fly_up", "fly_down"]);

/**
 * Lane TURKEY: a flight up to a roost or down off one this many metres or more plays the rig's own `fly_up` or `fly_down`
 * (a wild turkey's: up 10 m over about 7 m in 3.2 s, down 10 m over about 17 m in 4 s; `bakeoff` turkey.py), its phase
 * the leg's time share so the settle on the limb meets the arrival; only when the leg lasts no more than `ROOST_CLIP_STRETCH`
 * times the clip (a long flight down to its feeding ground keeps its flap and glide).
 */
export const ROOST_CLIP_RISE = 3;
export const ROOST_CLIP_STRETCH = 2.2;

/** The roost clip for an air leg from `from` to `to` (m, the surfaces' heights) lasting `seconds`, or null. */
export function roostFlightClip(from: number, to: number, seconds: number, has: (name: string) => {seconds: number} | null | undefined): "fly_up" | "fly_down" | null {
    const name = to - from >= ROOST_CLIP_RISE ? "fly_up" : from - to >= ROOST_CLIP_RISE ? "fly_down" : null;
    const clip = name ? has(name) : null;
    return name && clip && seconds > 0 && seconds <= clip.seconds * ROOST_CLIP_STRETCH ? name : null;
}

/** Whether a loaded rig flies: its flight is approved and it has a flap or an open-wing clip to fly with. */
export function rigFlies(model: Pick<RigModel, "flight" | "clips">): boolean {
    return model.flight && (Boolean(model.clips.flap) || OPEN_WING_CLIPS.some((name) => Boolean(model.clips[name])) || Boolean(model.clips.takeoff));
}

/**
 * The last resort for open wings (contract `flight_fallback_open`): a rig with no flap and no open-wing loop holds its
 * take-off's last frame, wings spread (the scene's path carries the body; `PATH_CARRIED_CLIPS`).
 */
export const OPEN_WINGS_HOLD = "takeoff";

// MARK: Choosing clips

/** Open-wing flight clips, in the order a flyer with no playable flap holds one (contract: `flight_fallback_open`). */
export const OPEN_WING_CLIPS = ["glide", "soar", "bank_l", "bank_r", "hover"] as const;

export type FlightClipInput = {
    /** Whether the rig has a playable clip of that name. */
    has: (name: string) => boolean;
    /** The clip playing now (for hysteresis: no flicker between flap and glide on a level path). */
    current?: string | null;
    /** The path's climb angle (radians; + up, − down). */
    climb: number;
    /** How fast it turns (radians a second; + toward its left, +x: a left turn). */
    turn: number;
    /** Its ground speed in body lengths a second. */
    speed: number;
    /** The schedule's beat in the air ("glide" on a long glide leg), when it is on the schedule. */
    beat?: string | null;
    /** Soaring (the schedule's "soar", a raptor circling a thermal). */
    soaring?: boolean;
    /** The shared clock (seconds) and the animal's own seed in [0, 1): flap and glide take turns, the same for every viewer. */
    clock: number;
    seed: number;
    /** The species' share of the time spent gliding (the glide clip's `glide_share`; 0.3 when absent). */
    glideShare?: number;
    /** No playable flap (`flight_fallback_open`): an open-wing clip is held. */
    open?: boolean;
};

/**
 * A flyer's clip in the air (contract section 4): it flaps to climb, glides
 * down, banks into a turn (`bank_l` turning left, `bank_r` right), soars on
 * a soaring leg, hovers when it hangs still (hummingbirds, kestrels), and on
 * a level path flaps and glides by turns in the species' own share. A flyer
 * with no playable flap holds an open-wing clip (never the closed rest
 * pose). Null: no flight clip at all (the procedural flight).
 */
export function flightClip(input: FlightClipInput): string | null {
    const {has} = input;
    const current = input.current ?? null;
    if (input.open || !has("flap")) {
        if (input.soaring && has("soar")) return "soar";
        return OPEN_WING_CLIPS.find((name) => has(name)) ?? (has(OPEN_WINGS_HOLD) ? OPEN_WINGS_HOLD : null);
    }
    // Hanging still in the air (a hummingbird at a flower, a kestrel over a field).
    if (has("hover") && input.speed < (current === "hover" ? 0.4 : 0.25)) return "hover";
    // Climbing: wing beats.
    if (input.climb > (current === "flap" ? 0.04 : 0.08)) return "flap";
    const left = input.turn > 0;
    const turning = Math.abs(input.turn) > (current === "bank_l" || current === "bank_r" ? 0.08 : 0.12);
    const bank = turning ? (left ? "bank_l" : "bank_r") : null;
    if (input.soaring && has("soar")) return bank && has(bank) && Math.abs(input.turn) > 0.5 ? bank : "soar";
    const share = Math.min(Math.max(input.glideShare ?? 0.3, 0), 1);
    // Flap and glide by turns over a 7 s cycle, offset per animal: the same at the same moment for every viewer.
    const cycle = (((input.clock / 7 + input.seed) % 1) + 1) % 1;
    const gliding = input.beat === "glide" || input.climb < -0.1 || cycle < share;
    if (gliding && (has("glide") || (bank && has(bank)))) return bank && has(bank) ? bank : "glide";
    return "flap";
}

/**
 * The behaviour recipes' named states (`behaviour-blocks.ts` ARK_RECIPE_STATES; docs/ark/behaviour-recipes.md) that
 * a rig clip expresses: the clips to try in order, and how they play (by the distance covered, as a loop, or once
 * from the start). The table of what is mapped and what falls back is in docs/ark/rig-player.md.
 */
export type RecipeClipRule = {clips: readonly string[]; play: "distance" | "loop" | "once"; playFor?: Readonly<Record<string, "distance" | "loop" | "once">>; still?: string | readonly string[]; plans?: Readonly<Record<string, ReadonlySet<string>>>};
/** The rig plans of the insects, spiders and crustaceans: still on their legs is how they rest (their `sleep`, ANIMATIONS 12-05). */
export const ARTHROPOD_PLANS: ReadonlySet<string> = new Set(["insect", "flying_insect", "arachnid", "crustacean"]);
const SLEEP_POSTURES = ["sleep_one_leg", "sleep_tuck", "sleep_hang", "sleep_curl", "sleep_float", "sleep_stand", "sleep_side", "sleep"] as const;
export const RECIPE_CLIPS: Readonly<Record<string, RecipeClipRule>> = {
    walk: {clips: ["walk", "slither", "hop"], play: "distance"},
    // (Lane SIG5: a cat's knead, its forepaws treading before it settles; SPECIES-ANIM-A2 Kit34.)
    knead: {clips: ["knead"], play: "loop"},
    // (Lane SIG5: a cat's stretch, kit39c, once; a gecko's slow tail wave, kit42.)
    stretch: {clips: ["stretch"], play: "once"},
    tail_wave: {clips: ["tail_wave"], play: "loop"},
    // (Lane SIG5: the clash itself, kit40's butt, held braced where the rivals meet, legs planted.)
    // (ANIMATIONS 12-04: a rig without a butt shows its own clash, the head-on impact, or else its pushing fight: deer and the
    // other bovids in horn_clash; antler_clash's first contact.)
    butt: {clips: ["butt", "clash", "fight"], play: "once", playFor: {fight: "loop"}},
    // (Lane SIG5: a hen raking the ground back with its feet; SPECIES-ANIM-A2 kit36.)
    scratch: {clips: ["scratch", "graze"], play: "loop"},
    run: {clips: ["run", "walk"], play: "distance"},
    // (BIG-CATS: a rig's own stalk, low and slow with the head under the shoulders, where it has one: the re-made big cats.)
    stalk: {clips: ["stalk", "walk"], play: "distance"},
    crawl: {clips: ["walk", "slither"], play: "distance"},
    wade: {clips: ["walk", "paddle"], play: "distance"},
    carry: {clips: ["walk"], play: "distance"},
    push: {clips: ["walk"], play: "distance"},
    charge: {clips: ["run", "walk"], play: "distance"},
    // A run at the rival, then the clash itself where they meet (contract 8.4: after the run).
    // (Lane SIG5: a goat's or a sheep's butt, kit40, where the rig has it.)
    clash: {clips: ["run", "walk"], play: "distance", still: ["clash", "butt"]},
    climb: {clips: ["climb"], play: "distance"},
    swim: {clips: ["swim", "slither", "paddle"], play: "loop", playFor: {paddle: "distance"}},
    leap: {clips: ["leap"], play: "once"},
    fly: {clips: ["flap", "glide"], play: "loop"},
    glide: {clips: ["glide", "soar"], play: "loop"},
    hover: {clips: ["hover"], play: "loop"},
    takeoff: {clips: ["takeoff"], play: "once"},
    land: {clips: ["land"], play: "once"},
    plunge: {clips: ["plunge"], play: "loop"},
    slide: {clips: ["enter_water"], play: "once"},
    slip_in: {clips: ["enter_water"], play: "once"},
    dive_in: {clips: ["enter_water"], play: "once"},
    launch: {clips: ["enter_water"], play: "once"},
    haul_out: {clips: ["exit_water"], play: "once"},
    hop_out: {clips: ["exit_water"], play: "once"},
    surface: {clips: ["surface"], play: "once"},
    dive: {clips: ["dive"], play: "once"},
    // (Lane SIG5: a mallard's dabble, kit41: tipped 55° nose-down about its middle; the rig's old upend only stretches the neck.)
    upend: {clips: ["dabble", "upend"], play: "loop"},
    scan: {clips: ["scan"], play: "loop"},
    peck: {clips: ["graze"], play: "loop"},
    // (EATING gap G, owner 12-05: a flamingo filter-feeds with its head upside down at its feet, swinging it side to side:
    // its rig's filter_feed, `filter_feed.py` in lane RIG-FIX; a spoonbill's or an avocet's sweep its graze, as before.)
    sweep: {clips: ["filter_feed", "graze"], play: "loop"},
    // (EATING gap A, owner 12-05: a hand-feeder, a squirrel or a rat, sits up and eats its food held to its mouth: its rig's
    // eat_hold, from the sit where it has one, `baseStep`.)
    eat: {clips: ["eat_hold", "graze"], play: "loop"},
    pick_up: {clips: ["graze"], play: "loop"},
    place: {clips: ["graze"], play: "loop"},
    perch: {clips: ["perch"], play: "loop"},
    shake: {clips: ["shake_off"], play: "once"},
    // (Lane SIG7: a bath is dip after dip, the shake over and over while it lasts: played once, the 1.5 s shake held its last
    // frame for the rest of a 3-6 s bathe, and with the clip carrying the attitude the bather sat still on the water.)
    bathe: {clips: ["shake_off"], play: "loop"},
    // v6 (contract 8.5): the sleep and rest postures, and the behaviour clips.
    sleep: {clips: SLEEP_POSTURES, play: "loop"},
    // (ANIMATIONS 12-05: an insect, spider or crab has no lie, bask or one-leg rest; resting, it holds still on its legs with
    // the head and feelers lowered and the abdomen settled: its own sleep clip, for those plans only (`plans`).)
    rest: {clips: ["lie", "bask", "rest_one_leg", "sleep"], play: "loop", plans: {sleep: ARTHROPOD_PLANS}},
    incubate: {clips: ["lie", "bask", "rest_one_leg"], play: "loop"},
    bask: {clips: ["bask", "lie"], play: "loop"},
    float_back: {clips: ["sleep_float"], play: "loop"},
    groom: {clips: ["groom"], play: "loop"},
    groom_other: {clips: ["groom"], play: "loop"},
    wing_dry: {clips: ["groom"], play: "loop"},
    call: {clips: ["call"], play: "loop"},
    pushup: {clips: ["display", "call"], play: "loop"},
    // (PEACOCK TRAIN FAN: a peacock raises its train and the scene draws the wheel on it, `peacock-fan.ts`; males only,
    // the scene's own filter. Only the peafowl rigs have it.)
    display: {clips: ["train_fan", "display"], play: "loop"},
    dance: {clips: ["train_fan", "display"], play: "loop"},
    strike: {clips: ["strike"], play: "once"},
    swipe: {clips: ["strike"], play: "once"},
    scoop: {clips: ["strike"], play: "once"},
    beat_prey: {clips: ["strike"], play: "once"},
    pull: {clips: ["strike"], play: "once"},
    probe: {clips: ["strike"], play: "once"},
    tool: {clips: ["strike"], play: "once"},
    fight: {clips: ["fight"], play: "loop"},
    // (ANIMATIONS 12-04: play-fighting on its own clip where the rig has it: rears and bats, mouth-spars, paw-bats
    // (West 1974; Henry & Herrero 1974; Bekoff 1974); else the kind's fight as before. The bow likewise, else display.)
    play_fight: {clips: ["play_wrestle", "fight"], play: "loop"},
    play_bow: {clips: ["play_bow", "display"], play: "loop"},
    box: {clips: ["fight"], play: "loop"},
    // (Lane SIG5: a goat's rear, kit40: up on its hind legs, horns forward, once.)
    rear: {clips: ["rear", "fight"], play: "loop", playFor: {rear: "once"}},
    dig: {clips: ["dig"], play: "loop"},
    mark: {clips: ["dig"], play: "loop"},
    bury: {clips: ["dig"], play: "loop"},
    dust_bathe: {clips: ["dust_bathe"], play: "loop"},
    wallow: {clips: ["wallow"], play: "loop"},
    roll: {clips: ["roll"], play: "loop"}
};

/**
 * The states no clip expresses (neither v5 nor v6), and the block's fallback beat each plays (`beatClip`: peck
 * grazes; the rest keep the idle). A v6 state on a rig without its clip falls back to its block's beat the same way.
 */
export const RECIPE_FALLBACK: Readonly<Record<string, string>> = {
    crouch: "pause",
    drum: "peck",
    yawn: "rest",
    freeze: "pause",
    strike_feet: "glide"
};

/** The sleep postures to try for an animal asleep (contract 8.2), the rig's own first: only its species' are in its file. */
export const ASLEEP_CLIPS: readonly string[] = ["sleep_one_leg", "sleep_tuck", "sleep_curl", "sleep_stand", "sleep"];

/**
 * A recipe state's clip on this rig (the first of its rule's clips it has, and a clip the rule keeps to some plans only
 * for a rig of one of them), or null: the block's beat plays (`beatClip`).
 */
export function recipeClip(state: string | null | undefined, has: (name: string) => boolean, plan?: string | null): {name: string; play: RecipeClipRule["play"]; still?: string} | null {
    const rule = state ? RECIPE_CLIPS[state] : undefined;
    if (!rule) return null;
    const name = rule.clips.find((clip) => has(clip) && (!rule.plans?.[clip] || (plan != null && rule.plans[clip].has(plan))));
    if (!name) return null;
    const still = (typeof rule.still === "string" ? [rule.still] : rule.still ?? []).find((name) => has(name));
    return {name, play: rule.playFor?.[name] ?? rule.play, ...(still ? {still} : {})};
}

/**
 * ARK-POSE: how much of the head look the rig takes this frame (0…1): its playing clip's share (`RigClipData.lookShare`),
 * the clip it fades from mixed in while it fades. A clip that already holds the head far from rest (a primate's posed
 * sit, a groom back to the flank) takes less, or none: the look turns the bones on top of the clip.
 */
export function rigLookShare(model: Pick<RigModel, "clips">, state: Pick<RigState, "now" | "from" | "fade"> | null | undefined): number {
    if (!state) return 1;
    const now = model.clips[state.now.name]?.lookShare ?? 1;
    if (!state.from) return now;
    const from = model.clips[state.from.name]?.lookShare ?? 1;
    const k = Math.min(Math.max(state.fade, 0), 1);
    return from + (now - from) * k;
}

/** A rig's base pose (contract 8.3): standing (the rest pose), lying, on its side, or a sitting rig leaning forward. */
export type RigBase = "stand" | "lying" | "side" | "leaning" | "sitting" | "tucked";

/** The base pose a clip is held in: its `base`, else standing. */
export function clipBase(clip: {base?: string} | null | undefined): RigBase {
    const base = clip?.base;
    return base === "lying" || base === "side" || base === "leaning" || base === "sitting" || base === "tucked" ? base : "stand";
}

/**
 * The one-shot that takes a rig from its base pose toward another (contract 8.3): standing → lying (`lie_down`),
 * lying → standing (`get_up`, or `get_up_fast` when startled), lying → side (`side_down`), side → lying
 * (`side_up`), standing → leaning (`drop`), leaning → standing (`rise`); to go further it chains (side → standing is
 * side_up, then get_up); standing → tucked (`tuck_in`), tucked → standing (`tuck_out`). Null: it is there, or it has no
 * way (then it stays as it is).
 */
export function baseStep(from: RigBase, to: RigBase, has: (name: string) => boolean, urgent = false): {clip: string; ends: RigBase} | null {
    if (from === to) return null;
    const step = (clip: string, ends: RigBase) => (has(clip) ? {clip, ends} : null);
    switch (from) {
        case "stand":
            return to === "leaning" ? step("drop", "leaning") : to === "sitting" ? step("sit_down", "sitting") : to === "tucked" ? step("tuck_in", "tucked") : step("lie_down", "lying");
        case "sitting":
            // (A pilot rig's sit: back up to standing first, whatever comes next.)
            return step("sit_up", "stand");
        case "lying":
            if (to === "side") return step("side_down", "side");
            return (urgent ? step("get_up_fast", "stand") : null) ?? step("get_up", "stand");
        case "side":
            return step("side_up", "lying");
        case "leaning":
            return step("rise", "stand");
        case "tucked":
            // (PETS-RIG stage 11, the penguins: asleep standing with the head turned back and the bill behind the flipper.
            // The turn is its own one-shot each way, `tuck_in` / `tuck_out`: a 0.25 s cross-fade would swing the head
            // 165 degrees through the neck. Back to standing first, whatever comes next.)
            return step("tuck_out", "stand");
        default:
            return null;
    }
}

/**
 * The clip for the reactive layer's action (`reactive.ts`; intelligence-review-30 section 6), on its own feet on
 * land: a flee runs (a walk without a run; a walk too while it is still slow), played by the distance it covers;
 * a sentinel stands up and scans (its idle, upright, without a scan); withdrawn or frozen, its idle (the reactive
 * crouch lowers the body). Null: the action has no clip of its own.
 */
export function reactiveClip(action: string | null | undefined, has: (name: string) => boolean, fast: boolean, cross?: CrossRuleId | null, lift = 0): {name: string; byDistance: boolean} | null {
    // (REACTION POSES: the cross reaction's own display where its rig was posed one; a squirrel's climb by the distance it climbs.)
    const posed = reactionClipOf(cross, action, lift);
    if (posed && has(posed)) return {name: posed, byDistance: posed === "react_climb"};
    const baked = posed ? REACTION_OWN[posed] : undefined;
    if (baked && has(baked)) return {name: baked, byDistance: false};
    switch (action) {
        // (Cross reactions: a short flight off the ground, a flush, a mobbing dive, a chase on the wing: its wing beats.)
        case "sally":
            return has("flap") ? {name: "flap", byDistance: false} : has("hover") ? {name: "hover", byDistance: false} : has("glide") ? {name: "glide", byDistance: false} : null;
        // (Cross reactions: a run at or after another plays as a flight does, by the distance it covers.)
        case "chase":
        case "flee": {
            // A sitting rig (a meerkat): its bound, leaning forward (it drops into it and rises after: `baseStep`).
            if (!has("walk") && !has("run") && has("bound")) return {name: "bound", byDistance: true};
            const walk = has("walk") ? "walk" : has("slither") ? "slither" : has("hop") ? "hop" : null;
            const name = has("run") && (fast || !walk) ? "run" : walk;
            return name ? {name, byDistance: true} : null;
        }
        case "sentinel":
            return has("scan") ? {name: "scan", byDistance: false} : has("idle") ? {name: "idle", byDistance: false} : null;
        case "withdraw":
        case "freeze":
            return has("idle") ? {name: "idle", byDistance: false} : null;
        default:
            return null;
    }
}

/**
 * EATING gap A: a clip made on land, its feet planted (a hand-feeder's eat_hold: a rodent sitting up, a primate's
 * crouch, an otter hunched over its fish on the bank). Afloat it is not played: the animal eats as it swims.
 */
export function heldOnLand(name: string | null | undefined): boolean {
    return name === "eat_hold";
}

/**
 * The clip for the schedule's beat while it stays somewhere (contract
 * section 4; `behaviour-schedule.ts`): bite and chew graze (browse while it
 * browses), a peck or a drink takes the head down too, a scan looks round,
 * a shake shakes the water off, and the bank's way in and out of the water
 * its enter and exit. Null: the beat has no clip of its own (the scene's
 * walk, run, idle).
 */
export function beatClip(beat: string | null | undefined, doing: string | null | undefined, has: (name: string) => boolean): string | null {
    switch (beat) {
        case "bite":
        case "chew":
            // Head up to leaves while it browses, down to the ground otherwise: never the one for the other.
            if (doing === "browse") return has("browse") ? "browse" : null;
            return has("graze") ? "graze" : null;
        case "drink":
            // A rig's own drink (lapping, the muzzle at the water), else its graze.
            return has("drink") ? "drink" : has("graze") ? "graze" : null;
        case "peck":
            // (EATING gap A, owner 12-05: a hand-feeder sits up and eats what it found, held in its forepaws at its mouth:
            // its rig's eat_hold where it has one, `eat_hold.py` in lane RIG-FIX; the sit it starts from, `baseStep`.)
            return has("eat_hold") ? "eat_hold" : has("graze") ? "graze" : null;
        case "scan":
            return has("scan") ? "scan" : null;
        case "shake":
            return has("shake_off") ? "shake_off" : null;
        case "enter_water":
            return has("enter_water") ? "enter_water" : null;
        case "exit_water":
            return has("exit_water") ? "exit_water" : null;
        default:
            return null;
    }
}

// MARK: The locomotion layer

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Whether the locomotion layer poses rigs (development: `globalThis.__arkLoco = false` turns it off for a before/after). */
export function locoOn(): boolean {
    return (globalThis as {__arkLoco?: boolean}).__arkLoco !== false;
}

export type RigLiveInput = {
    /** The instance as drawn (mesh space to world) and its scale (metres per mesh unit). */
    instance: Matrix4;
    scale: number;
    yaw: number;
    dt: number;
    /** The shared clock (s). */
    clock: number;
    /** The animal's seed in [0, 1). */
    seed: number;
    /** On its own feet on the ground (not flying, swimming, on a branch or a wall, nor lying down). */
    grounded: boolean;
    /** The act's state and speed (L7's chases), if any. */
    actState?: string | null;
    actSpeed?: number | null;
    /** PETS-RIG stage 11: a snake swallowing (`ActPose.swallow`). */
    swallow?: {u: number; girth: number} | null;
    /** Its air leg's stage on the schedule while it flies (MA1: the flight driver tucks its legs by it). */
    airStage?: string | null;
    /** Lane SIG-OTHER: its species' tail posture and how socially it signals now (`tail-posture.ts`), or null. */
    tail?: {spec: TailPostureSpec; social: number} | null;
    ground?: GroundQuery;
    /** ARK-CANOPY: on its canopy route, its arms' holds (`locomotion/brachiate.ts`). */
    canopy?: LocoCanopy | null;
    /** PETS-RIG stage 10: at rest on a canopy limb, the limb's radius (m) (`locomotion/types.ts`). */
    limb?: {radius: number} | null;
    /** PETS-RIG stage 11: up a trunk, its bark's radius (m). */
    trunk?: {radius: number} | null;
    /** Lane SURFACES: a snake hurrying on sand sidewinds (`locomotion/sidewind.ts`). */
    sidewind?: boolean;
    /** C34-ANIM: who it is, for the body layers (`anim/layers.ts`). */
    anim?: AnimFrame | null;
};

/**
 * The rigged animal's pose this frame through the locomotion layer, written into its species' live pose texture at
 * `row` (the instance's index). Returns the clip-row code the shader reads it by (`liveRowCode`), or null: the layer
 * is off or has no skeleton for this rig, and the baked rows play as before.
 */
export function rigLivePose(model: RigModel, state: RigState, input: RigLiveInput, row: number): {code: number; gait: GaitState | null} | null {
    if (!model.loco || !locoOn() || state.weight <= 0) return null;
    // BIG-CATS: a rig that bakes its own gaits plays them from its rows, as the shader blends them (null here): its
    // paws are pinned in the clip. Only while another clip fades out does the layer still blend the two.
    const ownGaits = bakedGaitRig(model.code);
    // C34-ANIM: with a body layer on (`input.anim`), the baked rows come through here too, unplanted and with no driver
    // (as during a fade), so the layers can work on them; with every anim switch off this is unchanged.
    const loco = (state.loco ??= newLocoAnimal());
    const ask: LocoInput = {
        instance: input.instance,
        scale: input.scale,
        yaw: input.yaw,
        dt: input.dt,
        clock: input.clock,
        seed: input.seed,
        ground: input.ground ?? locoGround(),
        grounded: input.grounded && state.base === "stand" && !state.flying,
        clipNow: state.now.name,
        clipFrom: state.from?.name ?? null,
        clipPhase: state.now.phase,
        actState: input.actState ?? null,
        actSpeed: input.actSpeed ?? null,
        swallow: input.swallow ?? null,
        airStage: input.airStage ?? null,
        tail: input.tail ?? null,
        clipBake: null,
        bakedGaits: ownGaits,
        canopy: input.canopy ?? null,
        limb: input.limb ?? null,
        trunk: input.trunk ?? null,
        sidewind: input.sidewind ?? false,
        anim: input.anim ?? null
    };
    // (Turning on the spot, its feet step round under its clip: `locomotion/turn.ts`. Until they are home again.)
    ask.turning = stepsOnClip(model.loco.rig, ownGaits) && row < model.loco.live.rows && turningOnClip(loco, model.loco.rig, ask);
    if (ownGaits && !input.anim && !ask.turning && loco.share <= 0 && BAKED_GAIT_CLIPS.has(state.now.name) && (!state.from || BAKED_GAIT_CLIPS.has(state.from.name))) return null;
    const now = model.clips[state.now.name];
    const from = state.from ? model.clips[state.from.name] : undefined;
    const a: ClipRows | null = now ? clipRows(now, state.now.phase) : null;
    const b: ClipRows | null = from && state.from ? clipRows(from, state.from.phase) : null;
    const fromWeight = b ? 1 - easeInOutCubic(Math.min(state.fade, 1)) : 0;
    if (row >= model.loco.live.rows) return null;
    ask.clipBake = clipBakeOf(model.code, now);
    const gait = model.loco.pose(
        loco,
        ask,
        a,
        b,
        fromWeight,
        row
    );
    return {code: liveRowCode(row), gait};
}
