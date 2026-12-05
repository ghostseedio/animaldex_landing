/**
 * EATING gap B (owner 12-05, lane RIG-FIX, coordinator 70: "do all animals show their realistic eating behaviours?"):
 * fish feed. Until now a fish never ate: its forage beat played `graze`, which no fish rig has, so it kept swimming its
 * loop (`tanks.ts` tankPose, `index.ts` waterPose) without a pause, a tilt or a pick.
 *
 * How fish feed, by guild (what is drawn is the body's part; the mouth's own suction strike is over in some 10-50 ms,
 * shorter than a frame: Wainwright et al. 2007, Integr. Comp. Biol. 47:96):
 *  - bottom: carp, goldfish, koi, catfish, loaches, cichlids, sturgeons, rays: it stops, tips nose down to the bed (a
 *    goldfish or a carp near vertical), takes a mouthful of the substrate, sorts it there for a second or two and moves
 *    on (Sibbing et al. 1986, J. Fish Biol. 28: "pick, suck, sort, spit");
 *  - surface: guppies, platies, mollies, danios, bettas, gouramis, rainbowfish, arowanas: a rise to just under the
 *    surface, nose up, and a quick pick at a floating item, then back down to its depth (their upturned mouths);
 *  - plankton: tetras, barbs, chromis, clownfish, anchovies, pilchards, smelt: a darting pick in open water every few
 *    seconds (a short dart and a tiny tilt to the item), without stopping;
 *  - graze: surgeonfish, angelfish, the Moorish idol, triggerfish, wrasses: it stops at a surface and nips at it, a
 *    bite or two a second for a few seconds (algae and small invertebrates off the rock);
 *  - ambush: pike-likes, perch, gars, snakeheads, piranhas, lionfish, morays: still in wait, then a fast strike (a lunge
 *    of most of a body length in about a tenth of a second: Harper & Blake 1991, J. Exp. Biol. 157:19) and a gulp.
 *
 * Each pick is a slice of its time (`pickAt`): the loop slows to a stop for it (`feedClock`: its loop's clock with the
 * stops taken out, so a loop placed from the shared clock pauses rather than jumps), the body tips toward the food and
 * reaches, and moves on. Seeded per animal, so a tank's fish do not pick in step.
 */

import {unit} from "@/lib/ark-clock";

export type FeedGuild = "bottom" | "surface" | "plankton" | "graze" | "ambush";

const BOTTOM = /(^|-)(goldfish|koi|carp|catfish|loach|tilapia|acara|oscar|cichlid|sturgeon|stingray|ray|bamboo-shark|razorfish|mullet|iridescent-shark|pangasius|corydoras|pleco|plecostomus|barbel|tench|gudgeon|goby|bream|paddlefish|sailfin)(-|$)/;
const SURFACE = /(^|-)(guppy|platy|platy-fish|molly|danio|betta|gourami|rainbowfish|arowana|hatchetfish|killifish|swordtail|halfbeak|archerfish|medaka|mosquitofish|trout)(-|$)/;
const PLANKTON = /(^|-)(tetra|barb|chromis|clownfish|anchovy|pilchard|sardine|herring|smelt|rasbora|minnow|pompano|silverside|damselfish|fusilier|discus)(-|$)/;
/** Ram filter feeders: open water, mouth open, no pick at a bed (a manta, a paddlefish, a whale shark). */
const FILTER = /(^|-)(manta|paddlefish|whale-shark|basking-shark|megamouth)(-|$)/;
const GRAZE = /(^|-)(surgeonfish|tang|angelfish|idol|triggerfish|wrasse|cunner|parrotfish|rabbitfish|butterflyfish|pufferfish|puffer|boxfish|filefish|blenny)(-|$)/;
const AMBUSH = /(^|-)(pike|perch|gar|snakehead|piranha|lionfish|moray|eel|knifefish|frogfish|grouper|bass|barracuda|scorpionfish|stonefish|reef-shark|bichir)(-|$)/;

const FISH_PLANS: ReadonlySet<string> = new Set(["fish", "ray", "eel", "flatfish"]);

/** Its feeding guild (null: not a fish we feed: a filter feeder of the open sea, a whale, a non-fish). */
export function feedGuildOf(slug: string, plan: string | null | undefined): FeedGuild | null {
    if (plan && !FISH_PLANS.has(plan)) return null;
    // (In this order: a manta filters, an "angelfish" grazes, an "iridescent shark" roots on the bed, a "reef shark" strikes.)
    if (FILTER.test(slug)) return "plankton";
    if (GRAZE.test(slug)) return "graze";
    if (BOTTOM.test(slug)) return "bottom";
    if (AMBUSH.test(slug)) return "ambush";
    if (SURFACE.test(slug)) return "surface";
    if (PLANKTON.test(slug)) return "plankton";
    return plan ? "plankton" : null;
}

/**
 * A guild's pick (s): `period` between picks (each animal's own, +-35%), `ramp` to tip in or out, `hold` at the food,
 * `stop` how much of its loop's pace it gives up at the food (1 stops), `tip` its pitch there (rad, + nose down, as
 * three.js turns +z about x: `swimPitch`), `reach`
 * its lunge (body lengths), `nips` a second at the food (0: one reach), `to` where the food is.
 */
export type PickStyle = {period: number; ramp: number; hold: number; stop: number; tip: number; reach: number; nips: number; to: "bed" | "surface" | "level"};

export const PICK_STYLES: Record<FeedGuild, PickStyle> = {
    bottom: {period: 16, ramp: 1.2, hold: 2.4, stop: 1, tip: 0.75, reach: 0.12, nips: 0.8, to: "bed"},
    surface: {period: 18, ramp: 1.0, hold: 0.9, stop: 1, tip: -0.45, reach: 0.18, nips: 0, to: "surface"},
    plankton: {period: 5, ramp: 0.25, hold: 0.3, stop: 0.6, tip: -0.1, reach: 0.25, nips: 0, to: "level"},
    graze: {period: 14, ramp: 0.8, hold: 3.5, stop: 1, tip: 0.35, reach: 0.1, nips: 1.4, to: "level"},
    ambush: {period: 70, ramp: 0.08, hold: 1.6, stop: 1, tip: 0, reach: 0.7, nips: 0, to: "level"},
};

/** How much of a pick it is in now (0-1) at `u` seconds into its period: up over `ramp`, `hold` there, down over `ramp`. */
function weight(s: PickStyle, u: number): number {
    const {ramp, hold} = s;
    if (u <= 0 || u >= 2 * ramp + hold) return 0;
    if (u < ramp) return smooth(u / ramp);
    if (u < ramp + hold) return 1;
    return smooth((2 * ramp + hold - u) / ramp);
}

function smooth(x: number): number {
    const t = Math.min(Math.max(x, 0), 1);
    return t * t * (3 - 2 * t);
}

/** ∫0..u of the weight (s): the time its loop gives up to the pick by `u` (smoothstep integrates to ramp/2 each side). */
function weightArea(s: PickStyle, u: number): number {
    const {ramp, hold} = s;
    const end = 2 * ramp + hold;
    if (u <= 0) return 0;
    const ramped = (x: number) => ramp * (x * x * x - 0.5 * x * x * x * x); // ∫ smoothstep over [0, x] (x in ramps)
    if (u < ramp) return ramped(u / ramp);
    if (u < ramp + hold) return ramp / 2 + (u - ramp);
    if (u < end) return ramp / 2 + hold + (ramp / 2 - ramped((end - u) / ramp));
    return ramp + hold;
}

/** Its period (s) and offset: its own, seeded. */
function own(s: PickStyle, seed: number): {period: number; offset: number} {
    const period = s.period * (0.65 + 0.7 * ((seed * 7.31) % 1));
    return {period: Math.max(period, 2 * s.ramp + s.hold + 0.5), offset: seed * period};
}

export type Pick = {
    /** In a pick, 0-1 (its tip and reach scale by it). */
    k: number;
    /** Its pitch now (rad, + nose down), its reach forward (body lengths), its loop's pace now (0-1). */
    pitch: number;
    reach: number;
    pace: number;
    /** Where the food is. */
    to: PickStyle["to"];
};

/** Its pick at the clock `t` (s), by its seed (0-1). */
export function pickAt(guild: FeedGuild, t: number, seed: number): Pick {
    const s = PICK_STYLES[guild];
    const {period, offset} = own(s, seed);
    const u = (((t + offset) % period) + period) % period;
    const k = weight(s, u);
    const inHold = u - s.ramp;
    // At the food: nips (a small reach in and out), else one reach that eases back as it leaves.
    const nip = s.nips > 0 && inHold > 0 && inHold < s.hold ? 0.5 - 0.5 * Math.cos(inHold * s.nips * Math.PI * 2) : 1;
    // (An ambusher's strike: the whole lunge in its 0.08 s ramp, held while it gulps, then it drifts back.)
    return {k, pitch: s.tip * k, reach: s.reach * k * nip, pace: 1 - s.stop * k, to: s.to};
}

/** Its loop's clock with its picks' stops taken out (s): a loop placed from the clock pauses at each pick, not jumps. */
export function feedClock(guild: FeedGuild, t: number, seed: number): number {
    const s = PICK_STYLES[guild];
    const {period, offset} = own(s, seed);
    const shifted = t + offset;
    const whole = Math.floor(shifted / period);
    const u = shifted - whole * period;
    const lost = whole * (s.ramp + s.hold) * s.stop + weightArea(s, u) * s.stop - lostBefore(s, offset, period);
    return t - lost;
}

/** (What was lost before the clock's 0 in its first period, so `feedClock(0) = 0`.) */
function lostBefore(s: PickStyle, offset: number, period: number): number {
    const whole = Math.floor(offset / period);
    return whole * (s.ramp + s.hold) * s.stop + weightArea(s, offset - whole * period) * s.stop;
}

/** A seed for its picks (0-1), from its id. */
export function feedSeed(id: string): number {
    return unit(id, "feed");
}

/** Half its tipped extent up and down (m): about its middle, half its length's sine and half its height's cosine. */
function span(pitch: number, length: number, height: number): number {
    return 0.5 * length * Math.abs(Math.sin(pitch)) + 0.5 * height * Math.cos(pitch);
}

/**
 * The pose at a pick: tipped by `pick.pitch`, reached forward along its heading by `pick.reach` body lengths, and (with
 * the water's `floor` and `surface` given) down until its nose is just over the bed or up until it is just under the
 * surface, by `pick.k`. Its tipped body (`length` by `height`, about its middle) is kept in the water: its lowest point
 * no lower than it was or just over the floor, its highest no higher than it was or just under the surface.
 */
export function pickPose<P extends {x: number; z: number; yaw: number; pitch: number; base: number}>(pose: P, pick: Pick, length: number, height: number, floor?: number | null, surface?: number | null): P {
    if (pick.k <= 0.0001) return pose;
    const reach = pick.reach * length;
    const pitch = pose.pitch + fitTip(pose.pitch, pick.pitch, length, height, floor, surface);
    const was = span(pose.pitch, length, height);
    const now = span(pitch, length, height);
    let base = pose.base;
    if (pick.to === "bed" && floor != null) base += (floor + 0.005 + now - 0.5 * height - base) * pick.k;
    if (pick.to === "surface" && surface != null) base += (surface - 0.005 - now - 0.5 * height - base) * pick.k;
    if (floor != null) base = Math.max(base, Math.min(pose.base + 0.5 * height - was, floor + 0.005) + now - 0.5 * height);
    if (surface != null) base = Math.min(base, Math.max(pose.base + 0.5 * height + was, surface - 0.005) - now - 0.5 * height);
    // (Never under its water's floor, or lower than it already was: the surface's hold above can only push it down so far.)
    if (floor != null) base = Math.max(base, Math.min(pose.base, floor));
    return {...pose, x: pose.x + Math.sin(pose.yaw) * reach, z: pose.z + Math.cos(pose.yaw) * reach, pitch, base};
}

/**
 * The pick's tip, eased until the tipped body fits its own water's column (a tank, a pond, the sea): a long fish in a
 * shallow window tank (koi, arowana: 0.38 m of water) tipped nose-down to the sand would stand taller than the water, and
 * the surface's hold then pushed it under the tank's floor (ark-town-grounding, 12-05). Without both a floor and a
 * surface, or when it already fits, the pick's own tip.
 */
function fitTip(at: number, tip: number, length: number, height: number, floor?: number | null, surface?: number | null): number {
    if (floor == null || surface == null) return tip;
    const room = Math.max(surface - floor - 0.01, 0);
    const fits = (t: number) => 2 * span(at + t, length, height) <= Math.max(room, 2 * span(at, length, height));
    if (fits(tip)) return tip;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
        const mid = 0.5 * (lo + hi);
        if (fits(tip * mid)) lo = mid;
        else hi = mid;
    }
    return tip * lo;
}
