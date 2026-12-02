/**
 * Lane PC-FEEL item 1, no dead buttons (the owner, 2026-12-02: "sometimes they work, sometimes greyed out"). Each act
 * button either plays or says why not and what would make it work. What an act needs comes from its own blocks
 * (`behaviour-blocks.ts`): a `wet` block needs water, a dig, a scrape, a probe or a bury needs soft ground, a hover needs
 * the air, and the rest are done standing, perched or swimming, never in mid-flight (a bird lands to preen).
 *
 * Why buttons did nothing before (the causes, each fixed here or in the room):
 * - a step whose clip its rig lacks played nothing for that step's seconds (the button was kept if any step had one);
 * - the recipe states the scene maps to a rig's own clip (`RECIPE_CLIPS`: "mark" → its scent-mark rub) were looked up
 *   by their bare name, so the puppet played nothing for them;
 * - steered with a key held, the act was cancelled 0.3 s in (any push ended it, not only a new one);
 * - before its rig was in, every behaviour was listed and none could play (the list was never refreshed);
 * - in the air, mid-crossing or mid-jump, the act was set and never drawn.
 *
 * Pure: no DOM, no three.
 */

import {TEMPLATES} from "@/ark-scene/recipe-templates";
import {BLOCKS} from "@/ark-scene/behaviour-blocks";
import {signatureIds, type KindBehaviour} from "@/ark-control/behaviours";

/** What an act needs where the animal is. */
export type ActNeeds = {water: boolean; soil: boolean; air: boolean; wetOrSoil: boolean};

const DIG_STATES = new Set(["dig", "probe", "scratch", "bury"]);
const needsMemo = new Map<string, ActNeeds>();

/** What a behaviour needs (its template's held and leaping blocks, as `behaviours.ts` keeps them). */
export function actNeeds(b: KindBehaviour): ActNeeds {
    const hit = needsMemo.get(b.id);
    if (hit) return hit;
    const out: ActNeeds = {water: false, soil: false, air: false, wetOrSoil: false};
    const t = b.source === "signature" ? TEMPLATES[b.id] : undefined;
    for (const step of t ? [...t.steps, ...(t.tail ?? [])] : []) {
        const block = BLOCKS[step.b];
        if (!block || (block.motion !== "hold" && block.curve !== "leap") || step.if === "caught") continue;
        // (A wallow is in mud or in water: either will do.)
        if (block.id === "wallow") out.wetOrSoil = true;
        else if (block.wet) out.water = true;
        else if (block.mark === "hole" || block.mark === "pit" || block.mark === "mound" || block.mark === "hollow" || block.states.some((s) => DIG_STATES.has(s))) out.soil = true;
        if (block.aloft && block.motion === "hold") out.air = true;
    }
    needsMemo.set(b.id, out);
    return out;
}

/** Where the steered animal is, for the gate. */
export type ActPlace = {
    mode: "ground" | "wade" | "paddle" | "swim" | "climb" | "air" | "burrow" | "strait";
    /** Water under it (a wade, the surface, under it). */
    wet: boolean;
    /** On soft ground (the cell's SOIL: earth, sand, mud; not a road, a floor, a rock's top, a roof). */
    soft: boolean;
    /** On the island's own ground (not up a tree, on a wall, on a host, on a deck or a solid's top). */
    onGround: boolean;
    /** Mid-crossing or mid-jump (back down in a moment). */
    inMotion: boolean;
    canFly: boolean;
    /** The rig is in (its clips known); false: still loading; null: it has none (drawn without moves). */
    rig: boolean | null;
    /** Touch: the Fly/Land button, not the F key. */
    touch?: boolean;
};

/** Why a behaviour can't play here and now, with what would make it work; null when it can. */
export function actRefusal(b: KindBehaviour, at: ActPlace): string | null {
    const name = b.label;
    if (at.rig === false) return `${name}: its moves are still loading`;
    if (at.rig === null) return `${name}: no moves drawn for it yet`;
    if (at.inMotion) return `${name}: wait till it lands`;
    const need = actNeeds(b);
    const land = at.touch ? "tap Land" : "press F";
    const fly = at.touch ? "tap Fly" : "press F";
    if (at.mode === "air" && !need.air) return `${name}: land first (${land})`;
    if (need.air && at.mode !== "air") return at.canFly ? `${name}: take off first (${fly})` : null;
    if (need.water && !at.wet) return `${name}: get into water`;
    if (need.wetOrSoil && !at.wet && !(at.soft && at.onGround)) return `${name}: needs mud or water`;
    if (need.soil) {
        if (at.wet && (at.mode === "paddle" || at.mode === "swim")) return `${name}: get onto land`;
        if (!at.onGround) return `${name}: get down onto the ground`;
        if (!at.soft) return `${name}: needs soft ground`;
    }
    return null;
}

/**
 * A behaviour with only the steps its rig can play (each step's clips, its own name or the scene's recipe mapping:
 * `has`); null when none is left. Its length is theirs.
 */
export function playableBehaviour(b: KindBehaviour, has: (name: string) => boolean): KindBehaviour | null {
    const steps = b.steps.map((s) => ({...s, clips: s.clips.filter(has)})).filter((s) => s.clips.length > 0);
    if (!steps.length) return null;
    if (steps.length === b.steps.length && steps.every((s, i) => s.clips.length === b.steps[i].clips.length)) return b;
    return {...b, steps, clips: Array.from(new Set(steps.flatMap((s) => s.clips))), seconds: steps.reduce((sum, s) => sum + s.seconds, 0)};
}

/**
 * PC-FEEL rule C: its courtship display, from its own mating-season (or male-and-female pair) template: the blocks it
 * holds or leaps in, in order (a pair's walk to the other is the player's to steer). None: its data has no display.
 */
export function courtBehaviour(slug: string): KindBehaviour | null {
    for (const {id} of signatureIds(slug)) {
        const t = TEMPLATES[id];
        if (!t || !(t.season === "mating" || (t.kind === "pair" && t.sex === "mixed"))) continue;
        const steps: Array<{clips: readonly string[]; seconds: number}> = [];
        for (const step of [...t.steps, ...(t.tail ?? [])]) {
            const block = BLOCKS[step.b];
            if (!block || (block.motion !== "hold" && block.curve !== "leap") || step.if === "caught") continue;
            steps.push({clips: block.states, seconds: step.s ? (step.s[0] + step.s[1]) / 2 : block.curve === "leap" ? 0.7 : 1.5});
        }
        if (!steps.length) continue;
        const seconds = Math.min(steps.reduce((sum, s) => sum + s.seconds, 0), 8);
        return {id: "court", label: "Court", about: t.label, source: "signature", clips: Array.from(new Set(steps.flatMap((s) => s.clips))), steps, seconds};
    }
    return null;
}
