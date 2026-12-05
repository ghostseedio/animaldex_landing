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
 *
 * ESTIMATES (flagged): every angle, share and timing below (the descriptions give the shape, not the degrees).
 * Space: the rig file's mesh space (+y up; its front by its chest). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {hasRole, type CrossRuleId} from "@/ark-scene/cross-reactions";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";

export const REACTION_NAMES = ["react_bark", "react_play_bow", "react_arch", "react_mob_dive", "react_neck_hiss", "react_stand", "react_groom", "react_ears_out", "react_kick", "react_tail_flick", "react_climb"] as const;
export type ReactionName = (typeof REACTION_NAMES)[number];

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
    react_climb: {seconds: 0.45, frames: 12}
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
export type ReactionSkin = {positions: ArrayLike<number>; joints: ArrayLike<number>; weights: ArrayLike<number>};

/** The reactions' poses on one rig: bone world matrices (mesh space) at any phase of a loop, and texture rows. */
export class ReactionPose {
    /** +1: its front toward +z (by its chest from its hips; a bird's legs say nothing of it), -1 toward -z. */
    readonly fwd: number;
    private readonly inv: Matrix4[];
    private readonly skinM: Matrix4[];
    private ground: number | null = null;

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

    /** The pose of `name` at `t` (0…1 of its loop). */
    pose(name: ReactionName, t: number, world: Matrix4[]): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        const fore = rig.legs.filter((l) => l.end === "fore");
        const hind = rig.legs.filter((l) => l.end === "hind");
        switch (name) {
            case "react_bark": {
                // Two barks a loop: each a thrust of the head forward and down, the front dipping with it.
                const thrust = beat(t, 2);
                this.pitchAll(world, -6 - 5 * thrust, this.feet("hind"));
                for (const leg of fore) this.leg(world, leg, -45 * (0.6 + 0.2 * thrust), 65 * (0.6 + 0.2 * thrust));
                for (const leg of hind) this.leg(world, leg, 6, -8);
                this.plantEnds(world);
                this.aim(world, rig.neck, rig.head, 118 - 22 * thrust);
                this.tail(world, 125, 0);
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
                this.aim(world, rig.neck, rig.head, 100);
                this.pitchAll(world, -25, this.joint(rig.hips));
                const flutter = 12 * wave(t);
                this.wings(world, 55, 20 + flutter);
                for (const leg of rig.legs) this.leg(world, leg, -115, -150);
                this.tail(world, 95, 0);
                break;
            }
            case "react_neck_hiss": {
                // Low, the neck stretched out forward, the head thrust in hisses (three a loop), the wings raised from the body.
                const hiss = beat(t, 3, 0.6);
                for (const leg of rig.legs) this.leg(world, leg, 18, -30);
                this.pitchAll(world, -12, this.feet("hind"));
                this.aim(world, rig.neck, rig.head, 86 + 8 * (1 - hiss));
                this.wings(world, 32, 38 + 6 * hiss);
                this.tail(world, 100, 0);
                break;
            }
            case "react_stand": {
                // Up on its hind legs, arms hanging, the head bent down at the ground before it.
                // (Its arms bent at the elbow, hands before its chest: a chimpanzee's arms are longer than its legs, and hanging
                // straight they would stand it on its hands.)
                this.pitchAll(world, 68 + 2 * wave(t), this.feet("hind"));
                for (const leg of hind) this.leg(world, leg, 6, -4);
                for (const leg of fore) this.leg(world, leg, 15, 80);
                this.aim(world, rig.neck, rig.head, 160);
                this.bend(world, rig.head, -28);
                this.tail(world, 40, 0);
                this.settle(world, true, "hind");
                return world;
            }
            case "react_groom": {
                // Sitting (the rump down, the thighs forward), the hands reaching to the other's back and picking in turn.
                this.pitchAll(world, 55, this.joint(rig.hips));
                for (const leg of hind) this.leg(world, leg, 80, -10);
                for (const leg of fore) this.leg(world, leg, 50, 85 + 22 * Math.max(0, wave(t + (leg.side === 1 ? 0 : 0.5), 2)));
                this.aim(world, rig.neck, rig.head, 125 + 6 * wave(t));
                this.bend(world, rig.head, -25);
                this.tail(world, 20, 0);
                this.settle(world, true, "hind");
                return world;
            }
            case "react_ears_out": {
                // The head high and tossed once a loop, the front braced (the fore legs a little ahead).
                const toss = beat(t, 1, 0.45);
                this.bend(world, rig.chest, 4 + 2 * toss);
                for (const leg of fore) this.leg(world, leg, 10, 10);
                for (const leg of hind) this.leg(world, leg, 14, -14);
                this.aim(world, rig.neck, rig.head, 120 + 18 * toss);
                this.tail(world, 120, 0);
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
                const flick = (k: number) => 40 * beat(t - 0.03 * k, 2, 0.4);
                this.tail(world, 150, 30, flick);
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
                this.tail(world, 60, 0);
                this.settle(world, true);
                this.pitchAll(world, CLIMB_PITCH_DEG, this.feet("hind"));
                return world;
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
        const n = skin.positions.length / 3;
        for (let i = 0; i < n; i++) {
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
    private tail(world: Matrix4[], deg: number, curl: number, extra: (k: number) => number = () => 0): void {
        const tail = this.rig.tail.filter((b) => b >= 0);
        for (let k = 0; k + 1 < tail.length; k++) this.aim(world, tail[k], tail[k + 1], -(deg + curl * k + extra(k)));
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
export type PosedReactionClip = {name: ReactionName; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: number; stride?: number; pass: true; posed: true; lookShare: number};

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
    react_climb: 0.2
};

/** The kind's reaction rows appended after its own, and their clips; null when its rig takes none. `skin`: nothing posed under the ground. */
export function posedReactionRows(slug: string, rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number, skin: ReactionSkin | null = null, only?: readonly ReactionName[]): {data: Uint16Array; clips: PosedReactionClip[]} | null {
    const names = reactionsFor(slug, rig).filter((name) => !only || only.includes(name));
    if (!names.length) return null;
    const pose = new ReactionPose(rig, skin);
    const per = bones * 12;
    const own = data.length / per;
    const total = names.reduce((sum, name) => sum + REACTION_LOOP[name].frames + 1, 0);
    const out = new Uint16Array(data.length + total * per);
    out.set(data, 0);
    const world = rig.bones.map(() => new Matrix4());
    const row = new Float32Array(per);
    const clips: PosedReactionClip[] = [];
    let at0 = own;
    const length = rig.length > 1e-6 ? rig.length : 1;
    for (const name of names) {
        const {seconds, frames} = REACTION_LOOP[name];
        for (let k = 0; k <= frames; k++) {
            pose.pose(name, (k % frames) / frames, world);
            pose.row(world, row);
            const o = (at0 + k) * per;
            for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
        }
        const stride = name === "react_climb" ? CLIMB_STRIDE_BL * length : 0;
        clips.push({name, row: at0, rows: frames + 1, frames, loop: true, seconds, ground_speed: stride / seconds, ...(stride ? {stride} : {}), pass: true, posed: true, lookShare: LOOK_SHARE[name]});
        at0 += frames + 1;
    }
    return {data: out, clips};
}
