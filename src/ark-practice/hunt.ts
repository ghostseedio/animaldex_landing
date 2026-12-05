/**
 * Lane PC-FEEL item 3: the practice hunt. Hunt picks the nearest prey its kind really eats (the scene's `canEat`: the
 * food links' groups and species, within its size range) and steers itself there in its kind's own way, till the player
 * steers (then it is theirs, the chase still on), a catch, or the prey gets away. A catch plays the catch moment and ends
 * it: nothing is eaten, nothing is sent, nothing changes on the shared Ark (live stage 1 never offers Hunt).
 *
 * Styles, from its own hunt data (`intelligence-profile.ts` ArkHunt):
 * - stalk: low and slow to about its prey's flight distance, then a rush (a cat, a leopard: Schaller 1972);
 * - pounce: a stalk that ends in a leap at a couple of body lengths (a fox's mousing jump, a serval);
 * - pursuit / pack: an open approach at a walk, then a long run from far out (a wolf, a cheetah, a wild dog);
 * - ambush / perch-and-wait: a slow creep, a strike at a body length or two (a crocodile, a frog, a mantis);
 * - wade-and-strike (probe_strike, a wading bird): a slow wade, a lunge at neck's reach (a heron);
 * - stoop (aerial_swoop / aerial_hawk, a flyer): up, over it, then a dive (a falcon, a hawk).
 *
 * Pure: no DOM, no three.
 */

import type {ArkHunt} from "@/ark-scene/intelligence-profile";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";

export type HuntStyle = "stalk" | "pounce" | "pursuit" | "ambush" | "wade" | "stoop";

/** Its hunting style from its own data (first that fits), its body and whether it flies. */
export function huntStyleOf(hunt: readonly ArkHunt[], o: {length: number; canFly: boolean; plan: string}): HuntStyle {
    if (o.canFly && hunt.some((h) => h === "aerial_swoop" || h === "aerial_hawk")) return "stoop";
    if (hunt.includes("probe_strike") && /bird/.test(o.plan)) return "wade";
    if (hunt.includes("stalk")) return o.length < 1.3 && o.plan === "quadruped" ? "pounce" : "stalk";
    if (hunt.includes("pursuit") || hunt.includes("pack")) return "pursuit";
    if (hunt.includes("ambush") || hunt.includes("perch_wait") || hunt.includes("probe_strike")) return "ambush";
    // (No hunt in its data, only food links (practice Hunt from `canEat`): a flyer drops on it; a small one (a toad, a
    // lizard, a shrew) creeps up and strikes from close, as an ambusher; a large one runs it down.)
    if (o.canFly) return "stoop";
    return o.length < 0.5 ? "ambush" : "pursuit";
}

export type HuntTarget = {id: string; name: string; length: number; /** Its flight distance (m): a stalker rushes from about there. */ flight: number; /** SENSES: the steered hunter's sense that found it (the prompt's icon). */ sense?: "sight" | "smell" | "hearing" | "trail" | null};
export type HuntPhase = "approach" | "rush";
export type Hunt = {target: HuntTarget; style: HuntStyle; phase: HuntPhase; since: number; rushAt: number | null; rushFrom: number; takenOver: boolean; jumped: boolean};

/** How far from its prey it starts its rush (m). */
export function rushDistance(style: HuntStyle, myLength: number, t: HuntTarget): number {
    const L = Math.max(myLength, 0.05);
    switch (style) {
        case "stalk":
            return Math.min(Math.max(t.flight * 1.05, 2 * L + 1), 25);
        case "pounce":
            return Math.max(2.2 * L + 0.4, 0.4);
        case "pursuit":
            return Math.min(Math.max(t.flight * 2.5, 8 * L + 4), 45);
        case "ambush":
            return Math.max(1.6 * L + 0.6, 0.3);
        case "wade":
            return Math.max(0.9 * L + 0.3, 0.25);
        case "stoop":
            return Math.max(12 * L + 6, 8);
    }
}

/** How long its rush can last before it gives up (s): a long chase for a courser, a burst for the rest. */
export function rushSeconds(style: HuntStyle): number {
    return style === "pursuit" ? 15 : style === "stalk" ? 7 : style === "stoop" ? 5 : style === "pounce" ? 3 : 2;
}

/** Near enough to have it: their bodies touch (half lengths, and a little for the reach of a jaw, a bill or talons). */
export function catchDistance(myLength: number, preyLength: number): number {
    return Math.max(myLength, 0.03) * 0.5 + Math.max(preyLength, 0.01) * 0.4 + 0.12;
}

/**
 * How hard it presses on in the approach (0–1 of its walk): far off, every style walks openly toward it (a cat crossing a
 * field to the hedge its prey is by); inside two rush distances a stalker slows, an ambusher creeps, a wader wades step by
 * step, and only just outside its rush does a stalker drop into its crouch; a courser keeps its steady walk.
 */
function approachAmount(style: HuntStyle, d: number, rushFrom: number): number {
    if (style === "pursuit" || style === "stoop" || d > rushFrom * 2 + 3) return 1;
    return style === "stalk" || style === "pounce" ? 0.55 : 0.6;
}

/** Steered at its prey within this of straight at it (cos of 30°): a pouncer's leap goes. */
export const POUNCE_AIM_COS = Math.cos(Math.PI / 6);

export type HuntStep = {input: ControlInput; hunt: Hunt | null; outcome: "caught" | "got_away" | "lost" | null; line: string | null};

/**
 * One step of the autopilot: the input toward its prey (`prey`: where it is drawn now; null: out of sight), the phase,
 * and the outcome. `pushed`: the player is steering (the chase stays on, theirs to steer from now). `stamina` 0–1.
 */
export function huntStep(h: Hunt, me: {x: number; z: number; y: number; length: number; mode: string; canJump: boolean; stamina: number}, prey: {x: number; z: number} | null, player: ControlInput, nowS: number): HuntStep {
    if (!prey) return {input: player, hunt: null, outcome: "lost", line: `Lost sight of the ${h.target.name}`};
    const dx = prey.x - me.x;
    const dz = prey.z - me.z;
    const d = Math.hypot(dx, dz);
    const name = h.target.name;
    if (d <= catchDistance(me.length, h.target.length)) return {input: NO_INPUT, hunt: null, outcome: "caught", line: `Caught the ${name} (practice): steer live for real catches`};
    let hunt = h;
    if (player.amount > 0.1 && !h.takenOver) hunt = {...hunt, takenOver: true};
    if (hunt.phase === "approach" && d <= hunt.rushFrom) hunt = {...hunt, phase: "rush", rushAt: nowS};
    if (hunt.phase === "rush") {
        const run = nowS - (hunt.rushAt ?? nowS);
        if (run > rushSeconds(hunt.style) || me.stamina < 0.04 || d > hunt.rushFrom * 2.5 + 3) return {input: hunt.takenOver ? player : NO_INPUT, hunt: null, outcome: "got_away", line: `The ${name} got away`};
    } else if (d > 120) return {input: player, hunt: null, outcome: "lost", line: `The ${name} is too far off`};
    const line = hunt.takenOver ? `Hunting the ${name}: you're steering` : hunt.phase === "rush" ? (hunt.style === "stoop" ? `Stooping on the ${name}` : `Rushing the ${name}`) : hunt.style === "ambush" || hunt.style === "wade" ? `Creeping up on the ${name}` : hunt.style === "pursuit" ? `Closing in on the ${name}` : `Stalking the ${name}`;
    if (hunt.takenOver) {
        // PC-FEEL signature movement 11: steered in at its prey (the stick toward it), a pouncer still pounces: one leap
        // from its rush distance (a cat's, a fox's mousing jump), as the autopilot's.
        const at = player.amount > 0.3 && (player.dirX * dx + player.dirZ * dz) / (d || 1) > POUNCE_AIM_COS;
        if (hunt.style === "pounce" && at && d <= hunt.rushFrom && !hunt.jumped && me.canJump && me.mode === "ground") {
            return {input: {...player, jump: true}, hunt: {...hunt, phase: "rush", rushAt: hunt.rushAt ?? nowS, jumped: true}, outcome: null, line: `Pouncing on the ${name}`};
        }
        return {input: player, hunt, outcome: null, line};
    }
    const ux = dx / (d || 1);
    const uz = dz / (d || 1);
    const rush = hunt.phase === "rush";
    // (Far off, it travels at its trot or run, as a predator crossing open ground to where its prey is does; it slows
    // to its walk and its stalk only nearer.)
    const far = !rush && d > hunt.rushFrom * 3 + 10;
    let input: ControlInput = {...NO_INPUT, dirX: ux, dirZ: uz, amount: rush ? 1 : approachAmount(hunt.style, d, hunt.rushFrom), run: rush || far, sprint: rush && hunt.style === "pursuit", stalk: !rush && (hunt.style === "stalk" || hunt.style === "pounce") && d <= hunt.rushFrom * 1.6 + 1};
    if (hunt.style === "stoop") {
        // A flyer: up off the ground, over it, then down on it.
        if (me.mode !== "air") input = {...input, takeoff: true, flap: true, run: false, sprint: false};
        else input = {...input, run: false, sprint: false, vertical: rush ? -1 : 0, dive: rush, flap: !rush && me.stamina > 0.3};
    } else if (hunt.style === "pounce" && rush && !hunt.jumped && me.canJump && me.mode === "ground") {
        // The pounce: one leap at it.
        input = {...input, jump: true};
        hunt = {...hunt, jumped: true};
    }
    return {input, hunt, outcome: null, line};
}

/**
 * After its meal (ms), no prey or nest is pointed out (coordinator 70, 12-05: "suppress prey/hunt prompts while a meal is
 * in progress, and for a few seconds after, as a satiated predator would ignore prey").
 */
export const SATED_PROMPT_MS = 8000;
