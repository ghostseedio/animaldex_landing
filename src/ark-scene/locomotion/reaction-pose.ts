/**
 * REACTION POSES (lane CALLS for coordinator 70, 2026-12-05, taken off ANIMATIONS' queue): the eleven reactions the cross
 * reactions ask for and no rig bakes (`cross-reactions.ts` CROSS_RULES `wants`), posed from each rig's own skeleton as it
 * loads (as `big-cat-pose.ts`), played by the scene while the reactive layer has the animal in that reaction
 * (`reactionClipOf`, through `rig-player.ts` reactiveClip). Each is a loop; the scene's reactive layer moves and turns the
 * animal and aims its head on top.
 *
 * The postures, and where they are described:
 * - react_bark (a dog barking at a cat, a squirrel, a fox, a stranger): the front lowered on bent fore legs, weight
 *   forward, the head thrust forward on each bark, the tail up. Yin 2002, J Comp Psychol 116:189 (disturbance barks);
 *   the threat posture, Fox 1971, Behaviour of Wolves, Dogs and Related Canids (forward-leaning, tail raised).
 * - react_play_bow (two friendly dogs meeting): the chest down on the fore legs, the rump up, the tail up and wagging.
 *   Bekoff 1995, Behaviour 132:419 (play bows).
 * - react_arch (a cat side-on to a dog): legs stiff and straight, the back arched up, the head low, the tail up in an
 *   inverted U. Leyhausen 1979, Cat Behavior (the defensive "Halloween" arch, shown broadside). Fur, ears and the open
 *   mouth have no bones in the rigs: not posed.
 * - react_mob_dive (a crow or a songbird stooping past a perched hawk or owl): the body nose down, the wings half open and
 *   fluttering, the feet tucked. Curio 1978, Z Tierpsychol 48:175 (mobbing); a dive pass as Hurd 1996 describes.
 * - react_neck_hiss (a goose or swan at a dog, a fox, a person): the neck stretched out low and forward, the bill open
 *   (no jaw bone: not posed), the wings half raised from the body, a low stance. Owen 1980, Wild Geese of the World
 *   (the forward threat); Birkhead & Perrins 1986, The Mute Swan.
 * - react_stand (a monkey or ape that has seen a snake): up on its hind legs, the arms hanging, the head down staring at
 *   the ground. Cheney & Seyfarth 1990, How Monkeys See the World (vervets stand bipedally and peer at a snake).
 * - react_groom (a monkey grooming another): sitting, the hands reaching forward and picking in turn, the head bent
 *   to the work. Dunbar 1991, Folia Primatol 57:121 (grooming).
 * - react_ears_out (an elephant's threat before a mock charge): the head high and tossed, the fore legs braced. Poole
 *   1987, Behaviour 102:283 (musth and threat displays); Kahl & Armstrong 2002 (head-high threat). Ears and trunk have no
 *   bones in the rigs (`missing`): the head carries it.
 * - react_kick (a zebra or an ass with a predator behind): the weight onto the fore legs, the head down, both hind legs
 *   kicked out back and up, back under. Kruuk 1972, The Spotted Hyena (zebras kicking at hyenas); Estes 1991, The
 *   Behavior Guide to African Mammals.
 * - react_tail_flick (a tree squirrel scolding a predator below): still and alert, the tail held up over the back and
 *   jerked forward in quick flicks. Bakken 1959 and Lishak 1984 (grey squirrel tail flagging with the kuk call).
 * - react_climb (two tree squirrels chasing round a trunk): the body up the trunk, head up, the hind pair pushing and the
 *   fore paws reaching and gripping a half cycle apart (a bound up the bark). Thompson 1977 (grey squirrel chases);
 *   the gait an ESTIMATE from film. Played by the distance it climbs (the scene lifts it: `reactive.ts` squirrel_spiral).
 * - react_mantle (PC-FEEL for coordinator 70, 12-05: a hawk, eagle, falcon or owl standing on its kill): the wings spread
 *   wide and drooped down over the prey like a cloak, the tail fanned and pressed down, the body hunched forward and the
 *   head low over it. Mantling: Brown & Amadon 1968, Eagles, Hawks and Falcons of the World; Ferguson-Lees & Christie
 *   2001, Raptors of the World (the wings and tail spread to hide the kill from other birds). Played by the practice room
 *   and a meal's subdue while it pins its kill (`room.ts` mantleShow), not by the reactive layer.
 *
 * ESTIMATES (flagged): every angle, share and timing below (the descriptions give the shape, not the degrees).
 * Space: the rig file's mesh space (+y up; its front by its chest). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {hasRole, type CrossRuleId} from "@/ark-scene/cross-reactions";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import {BACK_DEG, SitSleepPose, sitShaped, type SitShape} from "@/ark-scene/locomotion/sit-sleep-pose";
import type {LocoRig} from "@/ark-scene/locomotion/types";

export const REACTION_NAMES = ["react_bark", "react_play_bow", "react_arch", "react_mob_dive", "react_neck_hiss", "react_stand", "react_groom", "react_ears_out", "react_kick", "react_tail_flick", "react_climb", "react_mantle"] as const;
export type ReactionName = (typeof REACTION_NAMES)[number];
/** Posed here but asked for by a meal, not by a cross rule (`reactionClipOf` never gives it): a raptor's mantle. */
export const MEAL_POSES: ReadonlySet<ReactionName> = new Set<ReactionName>(["react_mantle"]);

/** Each loop's length (s) and its frames. Estimates. */
export const REACTION_LOOP: Record<ReactionName, {seconds: number; frames: number}> = {
    react_bark: {seconds: 1, frames: 20},
    react_play_bow: {seconds: 1.2, frames: 24},
    react_arch: {seconds: 2, frames: 16},
    react_mob_dive: {seconds: 0.6, frames: 12},
    react_neck_hiss: {seconds: 1.2, frames: 16},
    react_stand: {seconds: 3, frames: 16},
    react_groom: {seconds: 2.4, frames: 24},
    react_ears_out: {seconds: 2, frames: 16},
    react_kick: {seconds: 1.6, frames: 24},
    react_tail_flick: {seconds: 1, frames: 20},
    react_climb: {seconds: 0.45, frames: 12},
    react_mantle: {seconds: 2.4, frames: 16}
};
/** react_climb: body lengths up the trunk a cycle carries it (an estimate: a bound of about a third of its length), and the body's pitch up the bark. */
export const CLIMB_STRIDE_BL = 0.35;
export const CLIMB_PITCH_DEG = 85;
/** Poses in the air (a dive pass): not stood on the ground. */
const AIRBORNE = new Set<ReactionName>(["react_mob_dive"]);

const legs = (rig: LocoRig, end: string) => rig.legs.filter((leg) => leg.end === end).length;
const fourLegged = (rig: LocoRig) => rig.legs.length === 4 && legs(rig, "fore") === 2 && legs(rig, "hind") === 2;
const winged = (rig: LocoRig) => rig.wings.left.length >= 2 && rig.wings.right.length >= 2;

/** The reactions this kind's rig takes (by its role in the cross reactions and its skeleton). */
export function reactionsFor(slug: string, rig: LocoRig): ReactionName[] {
    const out: ReactionName[] = [];
    const neck = rig.neck >= 0 && rig.head >= 0;
    const tail = rig.tail.filter((b) => b >= 0).length >= 2;
    if (hasRole(slug, "dog") && fourLegged(rig) && !rig.sitting) out.push("react_bark", "react_play_bow");
    if (hasRole(slug, "cat") && fourLegged(rig) && !rig.sitting) out.push("react_arch");
    if ((hasRole(slug, "corvid") || hasRole(slug, "songbird")) && winged(rig)) out.push("react_mob_dive");
    if (hasRole(slug, "waterfowl") && winged(rig) && neck && rig.legs.length === 2) out.push("react_neck_hiss");
    if (hasRole(slug, "primate") && fourLegged(rig) && !rig.sitting) out.push("react_stand", "react_groom");
    if (hasRole(slug, "elephant") && fourLegged(rig) && neck) out.push("react_ears_out");
    if (hasRole(slug, "equid") && fourLegged(rig)) out.push("react_kick");
    if (hasRole(slug, "treeSquirrel") && tail) out.push("react_tail_flick");
    if (hasRole(slug, "treeSquirrel") && fourLegged(rig)) out.push("react_climb");
    if (hasRole(slug, "raptor") && winged(rig) && rig.legs.length === 2) out.push("react_mantle");
    return out;
}

/**
 * The posed clip for the reaction the reactive layer has it in (`ReactiveOut.cross` and `.action`), or null (its own
 * clips: a run, a flap, its idle). Only where the reaction holds the pose: a dog's bark and its play bow, not its chase; a
 * mobber's dive pass, not its hops; a goose's and an elephant's display at the end of the run, not the run; a climbing
 * squirrel only off the ground (`lift`).
 */
export function reactionClipOf(cross: CrossRuleId | null | undefined, action: string | null | undefined, lift = 0): ReactionName | null {
    switch (cross) {
        case "dog_bark":
            return action === "threat_display" ? "react_bark" : null;
        case "dog_meet":
            return action === "play" ? "react_play_bow" : null;
        case "cat_arch":
            return "react_arch";
        case "mob":
            return action === "sally" ? "react_mob_dive" : null;
        case "waterfowl_guard":
            return action === "threat_display" ? "react_neck_hiss" : null;
        case "primate_snake":
            return "react_stand";
        case "allogroom":
            return action === "groom" ? "react_groom" : null;
        case "elephant_charge":
            return action === "threat_display" ? "react_ears_out" : null;
        case "equid_kick":
            return "react_kick";
        case "squirrel_scold":
            return "react_tail_flick";
        case "squirrel_spiral":
            return action === "chase" && lift > 0.05 ? "react_climb" : null;
        default:
            return null;
    }
}

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wave = (t: number, n = 1) => Math.sin(2 * Math.PI * n * t);
/** A sharp beat at the start of each of `n` beats a loop, gone by `width` of the beat. */
const beat = (t: number, n: number, width = 0.5) => {
    const p = (t * n) % 1;
    return p < 0.15 ? ease(p / 0.15) : 1 - ease(span(p, 0.15, width));
};
const DEG = Math.PI / 180;

const at = (m: Matrix4, out: Vector3) => out.set(m.elements[12], m.elements[13], m.elements[14]);
const A = new Vector3();
const B = new Vector3();
const NOW = new Vector3();
const TARGET = new Vector3();
const AXIS = new Vector3();
const Q = new Quaternion();
const TURN = new Matrix4();
const INV = new Matrix4();
const ROT = new Matrix4();
const SCALE = new Vector3();

type Leg = LocoRig["legs"][number];
/** A rig's rest mesh as skinned: xyz a vertex, four texture bones and four weights a vertex. */
/** Its rest mesh: positions, four bones and weights a vertex; `index` (its triangles) lets a pose be checked for torn skin. */
export type ReactionSkin = {positions: ArrayLike<number>; joints: ArrayLike<number>; weights: ArrayLike<number>; index?: ArrayLike<number> | null};

/**
 * The gate a posed reaction passes before it is made (coordinator 70, 12-05: the chimpanzee's stand drew an arm as a flat
 * blade to the ground; the dog's bark read as its idle). A pose is not made when:
 * - it draws any edge of its mesh out by more than `REACTION_MAX_STRETCH` of its body's length (skin left on another bone
 *   pulled into a strip: the live chimpanzee's hind toes are skinned to its chest, so standing drags them 0.43 of its length
 *   up its front; the rigs' own baked clips stay under 0.08, the posed dog's 0.11 to 0.14);
 * - its bones turn on average less than `REACTION_MIN_TURN` degrees from its own idle (it would not read at 20 m).
 * The reactive layer then plays what it played before (`reactiveClip`); a rig re-skinned passes on its next load.
 */
export const REACTION_MAX_STRETCH = 0.15;
export const REACTION_MIN_TURN = 15;
/**
 * The most its torso (hips and chest: their up) may turn from its idle's, degrees (coordinator 70, 12-05: a body flipped
 * or folded over reads as broken). 60 for a display made in place; a pose that rises by design may turn as far as it is
 * made to and a little more: the stand (to upright, 68 degrees, or sat up tall), the climb (85, onto the trunk), the
 * groom (sat, ~64).
 */
export const REACTION_TORSO_MAX: Record<ReactionName, number> = {
    react_bark: 60,
    react_play_bow: 60,
    react_arch: 60,
    react_mob_dive: 60,
    react_neck_hiss: 60,
    react_stand: 100,
    react_groom: 85,
    react_ears_out: 60,
    react_kick: 60,
    react_tail_flick: 60,
    react_climb: 100,
    react_mantle: 60
};
/**
 * Not posed on these kinds until their skin is mended (coordinator 70, 12-05: RIG-FIX's re-skin list): the chimpanzee's
 * and bonobo's hind toes are skinned to the chest. They play what they played before.
 */
export const REACTION_HELD: Readonly<Record<string, readonly ReactionName[]>> = {
    chimpanzee: ["react_stand", "react_groom"],
    bonobo: ["react_stand", "react_groom"]
};
/** A groomer's sit: ARK-SLEEP's, sat a little more upright (it tears the skin least: the live chimpanzee's 0.11), the head held level ahead to the other's back, not sunk. */
const GROOM_SIT: SitShape = {back: BACK_DEG + 6, neck: 0.5, face: 18, level: 1};
/** Sat up tall to stare at the ground ahead (a snake): the back upright, the face down at it. */
const STARE_SIT: SitShape = {back: BACK_DEG + 18, neck: 0.5, face: 30, level: 1};

/** How many shapes each has (`ReactionPose.pose`): tried in turn, the first that passes the gate made. */
export const REACTION_SHAPES: Record<ReactionName, number> = {
    react_bark: 1,
    react_play_bow: 1,
    react_arch: 1,
    react_mob_dive: 3,
    react_neck_hiss: 2,
    react_stand: 4,
    react_groom: 3,
    react_ears_out: 2,
    react_kick: 1,
    react_tail_flick: 3,
    react_climb: 2,
    react_mantle: 3
};
/** The phases a pose is checked at (each loop's still and its strongest beats). */
const CHECK_AT = [0, 0.125, 0.25, 0.5, 0.75] as const;
/** A rig's own baked clip that is the same display: played in its stead, not posed (the dog rigs' `play_bow`). */
export const REACTION_OWN: Partial<Record<ReactionName, string>> = {react_play_bow: "play_bow"};

/** The reactions' poses on one rig: bone world matrices (mesh space) at any phase of a loop, and texture rows. */
export class ReactionPose {
    /** +1: its front toward +z (by its chest from its hips; a bird's legs say nothing of it), -1 toward -z. */
    readonly fwd: number;
    private readonly inv: Matrix4[];
    private readonly skinM: Matrix4[];
    private ground: number | null = null;
    private seam: ReturnType<ReactionPose["seams"]> | undefined = undefined;
    private readonly sits = new Map<SitShape, SitSleepPose | null>();

    /** A primate's sit in `shape` (ARK-SLEEP's sit: `GROOM_SIT`, `STARE_SIT`); null without a skin or not sit-shaped. */
    private sitter(shape: SitShape = GROOM_SIT): SitSleepPose | null {
        let sit = this.sits.get(shape);
        if (sit === undefined) {
            sit = this.skin && sitShaped(this.rig) ? new SitSleepPose(this.rig, this.skin, shape) : null;
            this.sits.set(shape, sit);
        }
        return sit;
    }
    private low: Int32Array | null = null;

    /**
     * One bone, a bone and its parent, or two off one parent (skin over a joint: a tail's root between the thighs, both
     * off the hips, stretches as the tail lifts; a cat's arch).
     */
    private joined(a: number, b: number): boolean {
        if (a === b || a < 0 || b < 0) return true;
        const bones = this.rig.bones;
        return bones[a].parent === b || bones[b].parent === a || (bones[a].parent >= 0 && bones[a].parent === bones[b].parent);
    }

    constructor(readonly rig: LocoRig, readonly skin: ReactionSkin | null = null) {
        this.inv = rig.bones.map((bone) => bone.restWorld.clone().invert());
        this.skinM = rig.bones.map(() => new Matrix4());
        const hips = rig.hips >= 0 ? at(rig.bones[rig.hips].restWorld, new Vector3()) : null;
        const chest = rig.chest >= 0 ? at(rig.bones[rig.chest].restWorld, new Vector3()) : null;
        if (hips && chest && Math.abs(chest.z - hips.z) > 1e-6) this.fwd = chest.z > hips.z ? 1 : -1;
        else {
            const z = (end: string) => rig.legs.filter((leg) => leg.end === end).reduce((s, leg) => s + leg.hip[2], 0) / Math.max(legs(rig, end), 1);
            this.fwd = z("fore") >= z("hind") ? 1 : -1;
        }
    }

    /**
     * The pose of `name` at `t` (0…1 of its loop), in its `shape` (0: the full display; each next one moves less of the
     * body against the part its skin is fused to, for the rigs the full one tears: `REACTION_SHAPES`).
     */
    pose(name: ReactionName, t: number, world: Matrix4[], shape = 0): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        const fore = rig.legs.filter((l) => l.end === "fore");
        const hind = rig.legs.filter((l) => l.end === "hind");
        switch (name) {
            case "react_bark": {
                // Two barks a loop: forequarters braced low and spread, the head out level with each bark thrust
                // forward and up (the muzzle lifts as it opens), the tail stiff and high. (Read at 20 m: the front a
                // third lower than it stands, the neck straight out ahead.)
                const thrust = beat(t, 2);
                this.pitchAll(world, -12 - 6 * thrust, this.feet("hind"));
                for (const leg of fore) this.leg(world, leg, -38 - 6 * thrust, 78 + 8 * thrust);
                for (const leg of hind) this.leg(world, leg, 10, -14);
                this.plantEnds(world);
                this.aim(world, rig.neck, rig.head, 100 - 12 * thrust);
                this.bend(world, rig.head, 10 + 14 * thrust);
                this.tail(world, 140, 0);
                break;
            }
            case "react_play_bow": {
                // Chest down on the fore legs, rump up, the tail up wagging (four wags a loop, ~3.3 a second).
                // (The forearms flat along the ground ahead, the elbows down: Bekoff's "forequarters lowered".)
                this.pitchAll(world, -22, this.feet("hind"));
                for (const leg of fore) this.leg(world, leg, -30, 85);
                for (const leg of hind) this.leg(world, leg, 6, -6);
                this.plantEnds(world);
                this.aim(world, rig.neck, rig.head, 128);
                this.tail(world, 120, 0);
                this.wag(world, 28 * wave(t, 4));
                break;
            }
            case "react_arch": {
                // The back arched up at the middle (the chest's joint the top), the legs stiff and straight under it.
                const breathe = 2 * wave(t);
                this.bend(world, rig.chest, -26 + breathe);
                this.pitchAll(world, 13, this.joint(rig.chest));
                for (const leg of rig.legs) this.leg(world, leg, leg.end === "fore" ? 4 : -4, 0);
                this.aim(world, rig.neck, rig.head, 72);
                this.bend(world, rig.head, -12);
                this.tail(world, 150, 32);
                break;
            }
            case "react_mob_dive": {
                // Nose down in the stoop, the wings half open and fluttering, the feet tucked back.
                // (The neck out ahead, as a stooping bird's: not the upright neck of a bird at rest.)
                // (Shape 1: the neck as it is, the whole body nose down: a rig whose back is skinned half to its hips and
                // half to its neck, no blend between, the crows'; its feet half tucked. Shape 2: its feet left hanging, for
                // a rig whose belly skin meets its thighs unblended, the robin's.)
                if (shape === 0) this.aim(world, rig.neck, rig.head, 100);
                this.pitchAll(world, shape === 0 ? -25 : -40, this.joint(rig.hips));
                const flutter = 12 * wave(t);
                this.wings(world, 55, 20 + flutter);
                if (shape < 2) for (const leg of rig.legs) this.leg(world, leg, shape === 0 ? -115 : -60, shape === 0 ? -150 : -70);
                this.tail(world, 95, 0);
                break;
            }
            case "react_neck_hiss": {
                // Low, the neck stretched out forward, the head thrust in hisses (three a loop), the wings raised from the body.
                const hiss = beat(t, 3, 0.6);
                for (const leg of rig.legs) this.leg(world, leg, 18, -30);
                this.pitchAll(world, -12, this.feet("hind"));
                this.aim(world, rig.neck, rig.head, 86 + 8 * (1 - hiss));
                this.wings(world, shape === 0 ? 32 : 18, shape === 0 ? 38 + 6 * hiss : 22 + 4 * hiss);
                this.tail(world, 100, 0);
                break;
            }
            case "react_stand": {
                // Up on its hind legs, arms hanging, the head bent down at the ground before it.
                // (Its arms bent at the elbow, hands before its chest: a chimpanzee's arms are longer than its legs, and hanging
                // straight they would stand it on its hands.)
                // (Shape 1: the arms carried as they hang from its chest, before it; 2: half risen, so. A rig whose forearm
                // skin is fused to its chest, the macaques', tears if its arms move against its chest. Shape 3: sat up tall,
                // staring at the ground ahead, for a rig whose legs cannot straighten under a risen body without tearing:
                // the live chimpanzee's hind toes are skinned to its chest.)
                const tall = shape === 3 ? this.sitter(STARE_SIT) : null;
                if (tall) {
                    tall.pose(1, world);
                    for (const leg of fore) this.bend(world, leg.lower, 20);
                    this.bend(world, rig.head, -3 * wave(t));
                    return world;
                }
                this.pitchAll(world, (shape === 2 ? 42 : 68) + 2 * wave(t), this.feet("hind"));
                for (const leg of hind) this.leg(world, leg, 6, -4);
                if (shape === 0) for (const leg of fore) this.leg(world, leg, 15, 80);
                this.aim(world, rig.neck, rig.head, 160);
                this.bend(world, rig.head, -28);
                this.tail(world, 40, 0);
                this.settle(world, true, "hind");
                return world;
            }
            case "react_groom": {
                // Sitting (the rump down, the thighs forward), the hands reaching to the other's back and picking in turn.
                // Shape 0: sat down as a primate sits (the rump on the ground, the thighs folded forward: ARK-SLEEP's sit,
                // `sit-sleep-pose.ts`, measured on the primate rigs), leaned in, the head up to the other's back, the
                // forearms lifted and working in turn. Shape 1: crouched, the arms reaching; 2: so, the arms carried from
                // its chest, only the forearms picking (a rig whose arm skin is fused to its chest).
                const pick = (leg: Leg) => Math.max(0, wave(t + (leg.side === 1 ? 0 : 0.5), 2));
                const sit = shape === 0 ? this.sitter() : null;
                if (sit) {
                    sit.pose(1, world);
                    for (const leg of fore) this.bend(world, leg.lower, 30 + 30 * pick(leg));
                    this.bend(world, rig.head, 6 * wave(t));
                    return world;
                }
                const reach = shape === 0 || shape === 1;
                this.pitchAll(world, reach ? 55 : 40, this.joint(rig.hips));
                for (const leg of hind) this.leg(world, leg, 80, -10);
                if (reach) for (const leg of fore) this.leg(world, leg, 50, 85 + 22 * pick(leg));
                else for (const leg of fore) this.bend(world, leg.lower, 25 + 20 * pick(leg));
                this.aim(world, rig.neck, rig.head, 125 + 6 * wave(t));
                this.bend(world, rig.head, -25);
                this.tail(world, 20, 0);
                this.settle(world, true, "hind");
                return world;
            }
            case "react_ears_out": {
                // The head high and tossed once a loop, the front reared a little and braced, one fore foot swung forward
                // to kick the dust as the head goes up (Poole 1987: "head high", "dust kick"; no rig has ears or a trunk to
                // spread: the head, the front and the foot carry it at 20 m).
                const toss = beat(t, 1, 0.45);
                this.pitchAll(world, 10 + 4 * toss, this.feet("hind"));
                this.bend(world, rig.chest, 4 + 2 * toss);
                fore.forEach((leg, k) => (k === 0 ? this.leg(world, leg, 16 + 44 * toss, -6 + 30 * toss) : this.leg(world, leg, -4, 6)));
                for (const leg of hind) this.leg(world, leg, 14, -14);
                this.aim(world, rig.neck, rig.head, 146 + 22 * toss);
                // (Shape 1: the tail left hanging, for a rig whose tail's skin lies along its thighs.)
                if (shape === 0) this.tail(world, 135, 0);
                break;
            }
            case "react_kick": {
                // Weight forward and the head down, both hind legs out back and up, back under, a moment standing.
                const load = ease(span(t, 0, 0.25)) * (1 - ease(span(t, 0.7, 0.9)));
                const kick = ease(span(t, 0.28, 0.42)) * (1 - ease(span(t, 0.5, 0.68)));
                for (const leg of fore) this.leg(world, leg, lerp(-12, -4, load), lerp(12, 4, load));
                for (const leg of hind) this.leg(world, leg, lerp(15, -100, kick), lerp(-15, -125, kick));
                this.pitchAll(world, -14 * load, this.feet("fore"));
                this.aim(world, rig.neck, rig.head, 134 - 40 * load);
                this.tail(world, 90 + 50 * kick, 0);
                break;
            }
            case "react_tail_flick": {
                // Still, head up; the tail up over the back, jerked forward twice a loop, the flick running down it.
                this.aim(world, rig.neck, rig.head, 140);
                // (Shape 1: lower and lighter; 2: its root left where it lies, the rest up and flicking: for a rig whose
                // tail's skin lies fused over its hind feet, the tree squirrels' sitting with the tail curled down behind.)
                const flick = (k: number) => (shape === 0 ? 40 : 24) * beat(t - 0.03 * k, 2, 0.4);
                this.tail(world, shape === 0 ? 150 : 115, shape === 0 ? 30 : 15, flick, shape === 2 ? 1 : 0);
                break;
            }
            case "react_climb": {
                // On the bark (its floor while posed), the hind pair pushing, the fore pair reaching a half cycle on; then up it.
                for (const leg of hind) {
                    const u = (t + (leg.side === 1 ? 0 : 0.08)) % 1;
                    this.leg(world, leg, u < 0.5 ? lerp(45, -40, ease(u / 0.5)) : lerp(-40, 45, ease((u - 0.5) / 0.5)), -20);
                }
                for (const leg of fore) {
                    const u = (t + 0.5 + (leg.side === 1 ? 0 : 0.08)) % 1;
                    this.leg(world, leg, u < 0.55 ? lerp(80, -10, ease(u / 0.55)) : lerp(-10, 80, ease((u - 0.55) / 0.45)), 30);
                }
                if (shape === 0) this.tail(world, 60, 0);
                this.settle(world, true);
                this.pitchAll(world, CLIMB_PITCH_DEG, this.feet("hind"));
                return world;
            }
            case "react_mantle": {
                // Hunched forward over the kill on its feet, the wings swung out wide and a little forward, their tips
                // drooped to the ground round it (a cloak), heaving slowly; the tail fanned down behind; the head low at it,
                // tearing (it stays mantled while it feeds: the practice meal's and a live raptor's eat and scan).
                // (The whole body pitched forward from its feet and the head bent down at the joint: a bird's neck aimed
                // down tears its skin, 0.34 to 0.87 of its length on the live buzzard, eagle, falcon and barn owl.
                // Shape 1: less of each, the tail left as it is; 2: the body as it stands, only the wings out.)
                // (The wings opened before the body tips: opened after, about the world's axes, they rise behind it.)
                const heave = 4 * wave(t);
                this.wings(world, shape === 0 ? 100 : 85, (shape === 0 ? -28 : -18) + heave);
                if (shape === 0) this.tail(world, 60, 0);
                if (shape < 2) this.pitchAll(world, shape === 0 ? -30 : -18, this.feet("hind"));
                // (Tearing at it: the head pulled down and up twice a loop, the bill at the meat.)
                const tug = beat(t, 2, 0.6);
                this.bend(world, rig.head, (shape === 0 ? 25 : shape === 1 ? 15 : 10) + 20 * tug);
                break;
            }
        }
        if (!AIRBORNE.has(name)) this.settle(world, true);
        return world;
    }

    /** Stands it on its lowest foot (of one end: a primate up on its hind legs), and nothing of it under the ground (`groundY`). */
    settle(world: Matrix4[], onFeet: boolean, end?: "fore" | "hind"): void {
        const foot = this.groundY - this.lowestFoot(world, end);
        const lift = Math.max(onFeet && Number.isFinite(foot) ? foot : -Infinity, this.groundY - this.lowestVertex(world));
        if (Number.isFinite(lift) && lift) for (const m of world) m.elements[13] += lift;
    }

    /** The ground under it at rest: its lowest foot's sole (mesh space y). */
    get groundY(): number {
        if (this.ground === null) {
            const rest = this.rig.bones.map((bone) => bone.restWorld.clone());
            const feet = this.rig.legs.length ? Math.min(...this.rig.legs.map((leg) => leg.contact[1])) : this.rig.minY;
            const mesh = this.lowestVertex(rest);
            this.ground = Math.min(feet, Number.isFinite(mesh) ? mesh : feet);
        }
        return this.ground;
    }

    /** The lowest point of its mesh as posed (its rest mesh skinned to `world`); +Infinity without a skin. */
    lowestVertex(world: Matrix4[]): number {
        const skin = this.skin;
        if (!skin) return Infinity;
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        let low = Infinity;
        const candidates = this.lowCandidates();
        for (let c = 0; c < candidates.length; c++) {
            const i = candidates[c];
            let y = 0;
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[i * 4 + k];
                if (!w) continue;
                const e = this.skinM[skin.joints[i * 4 + k]].elements;
                y += w * (e[1] * skin.positions[i * 3] + e[5] * skin.positions[i * 3 + 1] + e[9] * skin.positions[i * 3 + 2] + e[13]);
            }
            if (y < low) low = y;
        }
        return low;
    }

    /**
     * The vertices that can be its lowest in any pose (each posed every frame: a 16,000-vertex dog skinned whole took 2 ms a
     * frame): each bone's own vertices (by their bone of most weight) that lie furthest along any of `LOW_DIRECTIONS` (the
     * lowest point of a part turned rigidly is its furthest along the turned down; 64 directions miss it by about 2% of the
     * part's size; a blended vertex lies between its bones' rigid places, near its own bone's hull).
     */
    private lowCandidates(): Int32Array {
        if (this.low) return this.low;
        const skin = this.skin!;
        const n = skin.positions.length / 3;
        const bones = this.rig.bones.length;
        const dirs = LOW_DIRECTIONS.length / 3;
        const main = mainBones(skin, bones);
        const far = new Float64Array(bones * dirs).fill(-Infinity);
        const at = new Int32Array(bones * dirs).fill(-1);
        const p = skin.positions;
        for (let i = 0; i < n; i++) {
            const bone = main[i];
            if (bone < 0) continue;
            const x = p[i * 3];
            const y = p[i * 3 + 1];
            const z = p[i * 3 + 2];
            const o = bone * dirs;
            for (let d = 0; d < dirs; d++) {
                const along = x * LOW_DIRECTIONS[d * 3] + y * LOW_DIRECTIONS[d * 3 + 1] + z * LOW_DIRECTIONS[d * 3 + 2];
                if (along > far[o + d]) {
                    far[o + d] = along;
                    at[o + d] = i;
                }
            }
        }
        const keep = new Set<number>();
        for (let k = 0; k < at.length; k++) if (at[k] >= 0) keep.add(at[k]);
        return (this.low = Int32Array.from(keep));
    }

    /** Its lowest foot's sole as posed (each leg's rest contact carried by its foot bone); +Infinity without legs. */
    lowestFoot(world: Matrix4[], end?: "fore" | "hind"): number {
        let low = Infinity;
        for (const leg of this.rig.legs) {
            if (end && leg.end !== end) continue;
            const bone = leg.foot >= 0 ? leg.foot : leg.lower;
            if (bone < 0) continue;
            INV.copy(this.rig.bones[bone].restWorld).invert();
            B.set(...leg.contact).applyMatrix4(INV).applyMatrix4(world[bone]);
            low = Math.min(low, B.y);
        }
        return low;
    }

    /**
     * The most an edge of its mesh is drawn out as posed, in body lengths (0 without a skin or triangles), of the edges
     * across a gap in its skeleton: its two ends mostly on bones that are not one bone nor joined (`joined`; a vertex skinned to
     * a bone far from the part it belongs to, pulled into a strip). A joint bent (a spread wing, a grazing goose's neck)
     * stretches the skin over it; that is not a tear. Only those edges' ends are skinned (`seams`).
     */
    stretch(world: Matrix4[]): number {
        const seam = this.seams();
        if (!seam || !seam.a.length) return 0;
        const skin = this.skin!;
        world.forEach((m, i) => this.skinM[i].multiplyMatrices(m, this.inv[i]));
        const p = seam.posed;
        p.fill(0);
        seam.verts.forEach((v, j) => {
            const x = skin.positions[v * 3];
            const y = skin.positions[v * 3 + 1];
            const z = skin.positions[v * 3 + 2];
            for (let k = 0; k < 4; k++) {
                const w = skin.weights[v * 4 + k];
                if (!w) continue;
                const e = this.skinM[skin.joints[v * 4 + k]].elements;
                p[j * 3] += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
                p[j * 3 + 1] += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
                p[j * 3 + 2] += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
            }
        });
        let worst = 0;
        for (let k = 0; k < seam.a.length; k++) {
            const a = seam.a[k] * 3;
            const b = seam.b[k] * 3;
            const grown = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) - seam.rest[k];
            if (grown > worst) worst = grown;
        }
        return worst / (this.rig.length > 1e-6 ? this.rig.length : 1);
    }

    /** Its mesh's edges across a gap in its skeleton (each once: its ends as indices into `verts`, its rest length). */
    private seams(): {verts: Int32Array; a: Int32Array; b: Int32Array; rest: Float32Array; posed: Float32Array} | null {
        if (this.seam !== undefined) return this.seam;
        const skin = this.skin;
        const index = skin?.index;
        if (!skin || !index || !index.length) return (this.seam = null);
        const main = mainBones(skin, this.rig.bones.length);
        const slot = new Map<number, number>();
        const verts: number[] = [];
        const seen = new Set<number>();
        const a: number[] = [];
        const b: number[] = [];
        const rest: number[] = [];
        const r = skin.positions;
        const n = r.length / 3;
        const of = (v: number) => {
            let s = slot.get(v);
            if (s === undefined) {
                s = verts.length;
                slot.set(v, s);
                verts.push(v);
            }
            return s;
        };
        for (let t = 0; t + 2 < index.length; t += 3) {
            for (let s = 0; s < 3; s++) {
                const ia = index[t + s];
                const ib = index[t + ((s + 1) % 3)];
                if (this.joined(main[ia], main[ib])) continue;
                const key = Math.min(ia, ib) * n + Math.max(ia, ib);
                if (seen.has(key)) continue;
                seen.add(key);
                a.push(of(ia));
                b.push(of(ib));
                rest.push(Math.hypot(r[ia * 3] - r[ib * 3], r[ia * 3 + 1] - r[ib * 3 + 1], r[ia * 3 + 2] - r[ib * 3 + 2]));
            }
        }
        return (this.seam = {verts: Int32Array.from(verts), a: Int32Array.from(a), b: Int32Array.from(b), rest: Float32Array.from(rest), posed: new Float32Array(verts.length * 3)});
    }

    /** The most its torso (the hips' and the chest's up) turns from `from`'s (its idle; its rest without), in degrees. */
    torsoTurn(world: Matrix4[], from: readonly Matrix4[] | null): number {
        let worst = 0;
        for (const bone of [this.rig.hips, this.rig.chest]) {
            if (bone < 0) continue;
            const base = from ? from[bone] : this.rig.bones[bone].restWorld;
            // (Its up as the bone carries it: the rest up turned by the bone's turn from rest.)
            const up = (m: Matrix4) => new Vector3(0, 1, 0).transformDirection(TURN.multiplyMatrices(m, this.inv[bone]));
            const now = up(world[bone]);
            const was = up(base as Matrix4);
            worst = Math.max(worst, now.angleTo(was) / DEG);
        }
        return worst;
    }

    /** The mean turn of its bones (each from its parent's joint) from `from`'s (its idle; its rest without), in degrees. */
    turnFrom(world: Matrix4[], from: readonly Matrix4[] | null): number {
        const base = from ?? this.rig.bones.map((bone) => bone.restWorld);
        let sum = 0;
        let count = 0;
        this.rig.bones.forEach((bone, i) => {
            if (bone.parent < 0) return;
            at(world[i], A).sub(at(world[bone.parent], B));
            const was = at(base[i], new Vector3()).sub(at(base[bone.parent], new Vector3()));
            if (A.lengthSq() < 1e-12 || was.lengthSq() < 1e-12) return;
            sum += A.angleTo(was) / DEG;
            count++;
        });
        return count ? sum / count : 0;
    }

    /** The pose as the bone texture's row (`skinRow`). */
    row(world: Matrix4[], out: Float32Array, offset = 0): Float32Array {
        skinRow(this.rig, world, out, offset);
        return out;
    }

    /** Both ends down: the body pitched about its hind feet (as posed) until its fore feet are as low as its hind. */
    private plantEnds(world: Matrix4[]): void {
        const ends = (["fore", "hind"] as const).map((end) => {
            const list = this.rig.legs.filter((leg) => leg.end === end);
            const p = new Vector3();
            for (const leg of list) {
                const bone = leg.foot >= 0 ? leg.foot : leg.lower;
                INV.copy(this.rig.bones[bone].restWorld).invert();
                p.add(B.set(...leg.contact).applyMatrix4(INV).applyMatrix4(world[bone]));
            }
            return {n: list.length, at: p.multiplyScalar(1 / Math.max(list.length, 1)), low: this.lowestFoot(world, end)};
        });
        const [fore, hind] = ends;
        if (!fore.n || !hind.n) return;
        const run = Math.abs(fore.at.z - hind.at.z);
        if (run < 1e-6) return;
        this.pitchAll(world, -Math.atan2(fore.low - hind.low, run) / DEG, hind.at);
    }

    /** The mean rest contact of its fore or hind feet (all its feet when it has none of that end). */
    private feet(end: "fore" | "hind"): Vector3 {
        const list = this.rig.legs.filter((leg) => leg.end === end);
        const use = list.length ? list : this.rig.legs;
        const p = new Vector3();
        for (const leg of use) p.add(A.set(...leg.contact));
        return use.length ? p.multiplyScalar(1 / use.length) : this.joint(this.rig.hips);
    }

    private joint(bone: number): Vector3 {
        return at(this.rig.bones[bone >= 0 ? bone : 0].restWorld, new Vector3());
    }

    /** Every bone turned about the body's cross axis through `pivot`: + lifts the front. */
    private pitchAll(world: Matrix4[], deg: number, pivot: Vector3): void {
        if (!deg) return;
        Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -deg * DEG);
        TURN.makeRotationFromQuaternion(Q);
        for (const m of world) {
            const p = at(m, B).sub(pivot).applyQuaternion(Q).add(pivot);
            ROT.extractRotation(m);
            SCALE.setFromMatrixScale(m);
            m.copy(TURN).multiply(ROT).scale(SCALE).setPosition(p);
        }
    }

    /** A bone and all it carries turned about its own joint on the body's cross axis: + lifts what lies ahead of it. */
    private bend(world: Matrix4[], bone: number, deg: number): void {
        if (bone < 0 || !deg) return;
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -deg * DEG), at(world[bone], new Vector3()));
    }

    /** A leg's upper and lower bones aimed (degrees from straight down, + toward its head). */
    private leg(world: Matrix4[], leg: Leg, upper: number, lower: number): void {
        this.aim(world, leg.upper, leg.lower, upper);
        this.aim(world, leg.lower, leg.foot, lower);
    }

    /** The tail out at `deg` from straight down toward its back (90 level behind, 180 straight up), each segment `curl` more, plus `extra(k)`. */
    /** The tail aimed back and up (`deg` from straight down behind, + up; `curl` more each bone on), from its `from`th bone. */
    private tail(world: Matrix4[], deg: number, curl: number, extra: (k: number) => number = () => 0, from = 0): void {
        const tail = this.rig.tail.filter((b) => b >= 0);
        for (let k = from; k + 1 < tail.length; k++) this.aim(world, tail[k], tail[k + 1], -(deg + curl * k + extra(k)));
    }

    /** The tail swung side to side about its root (degrees, + to its left). */
    private wag(world: Matrix4[], deg: number): void {
        const root = this.rig.tail.find((b) => b >= 0);
        if (root === undefined || !deg) return;
        rotateSubtree(this.rig, world, root, new Quaternion().setFromAxisAngle(AXIS.set(0, 1, 0), deg * DEG * this.fwd), at(world[root], new Vector3()));
    }

    /** Both wings opened out from the body (`sweep`, degrees from folded along it) and raised (`lift`, degrees up from level). */
    private wings(world: Matrix4[], sweep: number, lift: number): void {
        for (const [chain, side] of [[this.rig.wings.left, 1], [this.rig.wings.right, -1]] as const) {
            const shoulder = chain[0];
            if (shoulder === undefined || shoulder < 0) continue;
            const pivot = at(world[shoulder], new Vector3());
            // (A folded wing lies back along the body: swung out to its side about the vertical, then raised about the body's long axis.)
            rotateSubtree(this.rig, world, shoulder, new Quaternion().setFromAxisAngle(AXIS.set(0, 1, 0), side * this.fwd * sweep * DEG), pivot);
            rotateSubtree(this.rig, world, shoulder, new Quaternion().setFromAxisAngle(AXIS.set(0, 0, 1), side * lift * DEG), pivot);
        }
    }

    /** Turn `bone` (with all it carries) so the line to `child` points `deg` from straight down in the body's long plane. */
    private aim(world: Matrix4[], bone: number, child: number, deg: number): void {
        if (bone < 0 || child < 0) return;
        at(world[bone], A);
        NOW.subVectors(at(world[child], B), A);
        if (NOW.lengthSq() < 1e-12) return;
        NOW.normalize();
        TARGET.set(0, -Math.cos(deg * DEG), this.fwd * Math.sin(deg * DEG));
        TARGET.x = NOW.x;
        TARGET.normalize();
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromUnitVectors(NOW, TARGET), A.clone());
    }
}

/** A posed reaction's metadata (played as any rig clip; react_climb by the distance it climbs). */
export type PosedReactionClip = {name: ReactionName; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: number; stride?: number; pass: true; posed: true; lookShare: number; /** The shape it was made in (`REACTION_SHAPES`). */ shape: number};

/** How much of the scene's head look each takes on top (its own head is the display: the bark, the hiss, the stare). Estimates. */
const LOOK_SHARE: Record<ReactionName, number> = {
    react_bark: 0.5,
    react_play_bow: 0.6,
    react_arch: 0.6,
    react_mob_dive: 0.3,
    react_neck_hiss: 0.3,
    react_stand: 0.5,
    react_groom: 0.3,
    react_ears_out: 0.4,
    react_kick: 0.4,
    react_tail_flick: 0.8,
    react_climb: 0.2,
    react_mantle: 0.2
};

/** The kind's reaction rows appended after its own, and their clips; null when its rig takes none. `skin`: nothing posed under the ground. */
/** 64 directions spread evenly over the sphere (a Fibonacci lattice), x y z each: `ReactionPose.lowCandidates`. */
const LOW_DIRECTIONS: Float64Array = (() => {
    const count = 64;
    const out = new Float64Array(count * 3);
    for (let k = 0; k < count; k++) {
        const y = 1 - (2 * (k + 0.5)) / count;
        const r = Math.sqrt(1 - y * y);
        const a = k * Math.PI * (3 - Math.sqrt(5));
        out.set([r * Math.cos(a), y, r * Math.sin(a)], k * 3);
    }
    return out;
})();

/** Each vertex's bone of most weight (-1 unweighted). */
function mainBones(skin: ReactionSkin, bones: number): Int16Array {
    const n = skin.positions.length / 3;
    const out = new Int16Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
        let best = 0;
        for (let k = 0; k < 4; k++) {
            const w = skin.weights[i * 4 + k];
            const j = skin.joints[i * 4 + k];
            if (w > best && j < bones) {
                best = w;
                out[i] = j;
            }
        }
    }
    return out;
}

/** Why a pose was not made (`posedReactionRows`): its worst stretch (body lengths) and its least turn from idle (degrees). */
export type ReactionRefusal = {name: ReactionName; stretch: number; turn: number; flip: number; why: "torn" | "faint" | "flipped" | "held"};

/** One shape's check: its worst stretch, its strongest mean turn from `idle`, its torso's most turn from idle's, over the checked phases. */
export function reactionCheck(pose: ReactionPose, name: ReactionName, idle: readonly Matrix4[] | null, shape = 0): {stretch: number; turn: number; flip: number} {
    const world = pose.rig.bones.map(() => new Matrix4());
    let stretch = 0;
    let turn = 0;
    let flip = 0;
    for (const t of CHECK_AT) {
        pose.pose(name, t, world, shape);
        stretch = Math.max(stretch, pose.stretch(world));
        turn = Math.max(turn, pose.turnFrom(world, idle));
        flip = Math.max(flip, pose.torsoTurn(world, idle));
    }
    return {stretch, turn, flip};
}

/** Why a shape fails the gate (null: it passes), held to `limit` stretch. */
function failing(name: ReactionName, check: {stretch: number; turn: number; flip: number}, limit: number): ReactionRefusal["why"] | null {
    if (check.stretch > limit) return "torn";
    if (check.flip > REACTION_TORSO_MAX[name]) return "flipped";
    if (check.turn < REACTION_MIN_TURN) return "faint";
    return null;
}

/**
 * The most its own baked clips stretch its skin (`ReactionPose.stretch`, each clip at its middle row): a rig whose own
 * graze tears its neck as much (a goose's, 0.45) is held to that, not to `REACTION_MAX_STRETCH`.
 */
export function bakedStretch(pose: ReactionPose, rows: readonly (readonly Matrix4[])[]): number {
    let worst = 0;
    for (const world of rows) worst = Math.max(worst, pose.stretch(world as Matrix4[]));
    return worst;
}

/**
 * Its reactions' texture rows appended to `data`, each that passes the gate (`REACTION_MAX_STRETCH`, `REACTION_MIN_TURN`;
 * the stretch only with the skin's triangles), and not one its rig bakes itself (`own`: `REACTION_OWN`). `idle`: its own
 * idle's bone world matrices (its rest without).
 */
export type ReactionRowsOptions = {
    only?: readonly ReactionName[];
    /** Its own idle's bone world matrices (its rest without). */
    idle?: readonly Matrix4[] | null;
    /** Whether its rig bakes a clip (`REACTION_OWN`: played instead). */
    has?: (clip: string) => boolean;
    /** Its own clips' poses (`bakedStretch`: the stretch it is held to). */
    baked?: readonly (readonly Matrix4[])[];
    /** Filled with the ones not made, and why. */
    refused?: ReactionRefusal[];
};

/**
 * Its reactions' texture rows appended to `data`: each in the first of its shapes that passes the gate (stretches its skin
 * no more than `REACTION_MAX_STRETCH` or its own clips do, `bakedStretch`; turns its bones at least `REACTION_MIN_TURN`
 * from its idle), and not one its rig bakes itself (`REACTION_OWN`). The stretch is checked only with the skin's triangles.
 */
export function posedReactionRows(slug: string, rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number, skin: ReactionSkin | null = null, options: ReactionRowsOptions = {}): {data: Uint16Array; clips: PosedReactionClip[]} | null {
    const {only, idle = null, has = () => false, baked = [], refused = []} = options;
    const pose = new ReactionPose(rig, skin);
    // (Its own clips' stretch read only when a shape passes the plain limit no more: most do.)
    let held: number | null = null;
    const limitFor = (stretch: number) => (stretch <= REACTION_MAX_STRETCH ? REACTION_MAX_STRETCH : (held ??= Math.max(REACTION_MAX_STRETCH, bakedStretch(pose, baked))));
    const shapes = new Map<ReactionName, number>();
    const names = reactionsFor(slug, rig).filter((name) => {
        if (only && !only.includes(name)) return false;
        const own = REACTION_OWN[name];
        if (own && has(own)) return false;
        if (REACTION_HELD[slug]?.includes(name)) {
            refused.push({name, stretch: 0, turn: 0, flip: 0, why: "held"});
            return false;
        }
        let first: {stretch: number; turn: number; flip: number} | null = null;
        for (let shape = 0; shape < REACTION_SHAPES[name]; shape++) {
            const check = reactionCheck(pose, name, idle, shape);
            first ??= check;
            if (!failing(name, check, limitFor(check.stretch))) {
                shapes.set(name, shape);
                return true;
            }
        }
        refused.push({name, ...first!, why: failing(name, first!, limitFor(first!.stretch))!});
        return false;
    });
    if (!names.length) return null;
    const per = bones * 12;
    const ownRows = data.length / per;
    const total = names.reduce((sum, name) => sum + REACTION_LOOP[name].frames + 1, 0);
    const out = new Uint16Array(data.length + total * per);
    out.set(data, 0);
    const world = rig.bones.map(() => new Matrix4());
    const row = new Float32Array(per);
    const clips: PosedReactionClip[] = [];
    let at0 = ownRows;
    const length = rig.length > 1e-6 ? rig.length : 1;
    for (const name of names) {
        const {seconds, frames} = REACTION_LOOP[name];
        for (let k = 0; k <= frames; k++) {
            pose.pose(name, (k % frames) / frames, world, shapes.get(name) ?? 0);
            pose.row(world, row);
            const o = (at0 + k) * per;
            for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
        }
        const stride = name === "react_climb" ? CLIMB_STRIDE_BL * length : 0;
        clips.push({name, row: at0, rows: frames + 1, frames, loop: true, seconds, ground_speed: stride / seconds, ...(stride ? {stride} : {}), pass: true, posed: true, lookShare: LOOK_SHARE[name], shape: shapes.get(name) ?? 0});
        at0 += frames + 1;
    }
    return {data: out, clips};
}
