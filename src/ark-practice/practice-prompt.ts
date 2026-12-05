/**
 * Practice's prompt, the one line of what to do now (coordinator 70 for the owner, 2026-12-05: "practice must have the
 * SAME guidance as live: relation lines, the Lines toggle, the proximity prompts and the first-time card"). Live's order
 * and words (`control/index.ts` LiveDriver.prompt, `HUD_WORDS.prompts`), from the scene's own reads (practice has no
 * server): a predator near enough to hunt it; prey its kind eats in reach, or a nest it raids; a partner (in season: Court;
 * out of season: said); its stamina below the strike line.
 */
import {STRIKE_MIN_STAMINA} from "@/ark-control/meters";
import {HUD_WORDS, type SteerPrompt} from "@/ark-scene/control/hud";
import type {PracticeButton} from "@/ark-practice/room";

type Sense = SteerPrompt["sense"];

/** What the scene says is round it now, and the room's state. */
export type PromptSources = {
    buttons: readonly PracticeButton[];
    threat: {name: string; sense?: Sense} | null;
    prey: {name: string; sense?: Sense} | null;
    nest: boolean;
    partner: {name: string; inSeason: boolean; sense?: Sense} | null;
    stamina: number;
    /** A hunt, a raid or a press under way (its own line says what is happening). */
    busy: boolean;
    /** Eating its catch, or just done (`SATED_PROMPT_MS`): a fed predator pays prey no mind, so no prey is pointed out. */
    sated?: boolean;
};

const withSense = (sense: Sense | undefined) => (sense ? {sense} : {});

export function practicePrompt(s: PromptSources): SteerPrompt | null {
    const has = (kind: PracticeButton["kind"]) => s.buttons.some((b) => b.kind === kind);
    if (s.threat) return {tone: "danger", text: HUD_WORDS.prompts.threat(s.threat.name), glow: null, ...withSense(s.threat.sense)};
    const fresh = s.stamina >= STRIKE_MIN_STAMINA;
    if (has("hunt") && !s.busy && fresh && !s.sated) {
        if (s.prey) return {tone: "hunt", text: HUD_WORDS.prompts.prey(s.prey.name), glow: "hunt", ...withSense(s.prey.sense)};
        if (s.nest) return {tone: "hunt", text: HUD_WORDS.prompts.eggs, glow: "hunt"};
    }
    if (has("eggs") && !s.busy && fresh && !s.sated && s.nest) return {tone: "hunt", text: HUD_WORDS.prompts.eatEggs, glow: "eggs"};
    if (has("court") && !s.busy && s.partner) {
        if (s.partner.inSeason) return {tone: "court", text: HUD_WORDS.prompts.partner(s.partner.name), glow: "court", ...withSense(s.partner.sense)};
        return {tone: "info", text: HUD_WORDS.prompts.outOfSeason(s.partner.name), glow: null, ...withSense(s.partner.sense)};
    }
    if (!fresh) return {tone: "info", text: HUD_WORDS.prompts.rest, glow: null};
    return null;
}
