import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import type {ArkReplayText} from "@/ark-scene/replay/text";
import type {ArkMomentType} from "@/lib/ark-clips/moment-picker";
import {END_SECONDS, type ArkCue, type ArkMark} from "@/lib/ark-clips/shots";

/**
 * An Ark moment's words on screen (GROWTH item 1): the story told plainly for someone scrolling past. Pure.
 *
 * The hook sets the scene without giving the end away ("RED-TAILED HAWK ON THE HUNT"), the record's own sentence comes
 * as the act ends (what happened is the record's, never invented), then who these animals are: real ones, captured by
 * players. Species only; never a user (`replay/README.md` rule 4).
 */

export const ARK_MOMENT_REAL_LINE = "Real animals, captured by our players";
export const ARK_MOMENT_END_LINE = "Watch it live";

const at = (mark: ArkMark, offset: number) => ({mark, offset});

/** "Eastern Gray Squirrel" → "squirrel" is not safe across 600 species: the name as it is, lower-cased after "a". */
function aName(name: string): string {
    const article = /^[aeiou]/i.test(name) ? "an" : "a";
    return `${article} ${name}`;
}

export type ArkMomentHook = {hook: string; tease: string | null};

/** The first three seconds' words (upper-case on screen) and the line under them as the act begins. */
export function arkMomentHook(type: ArkMomentType, replay: ArkEventReplay): ArkMomentHook {
    const by = (role: string) => replay.cast.find((member) => member.role === role)?.record.name ?? null;
    const first = replay.cast[0]?.record.name ?? replay.species.name;
    const young = replay.cast.filter((member) => member.role === "young").length;
    switch (type) {
        case "hunt":
            return {hook: `${by("predator") ?? first} on the hunt`, tease: by("prey") ? `Its target: ${aName(by("prey")!)}` : null};
        case "escape":
            return {hook: `${by("prey") ?? first} vs ${by("predator") ?? "a hunter"}`, tease: "Can it get away?"};
        case "forage":
            return {hook: `${first} finds a meal`, tease: null};
        case "birth":
            return {hook: `New life on the Ark`, tease: young > 1 ? `${young} young ${replay.species.name || first}s` : `A young ${replay.species.name || first}`};
        case "hatch":
            return {hook: `Hatching day`, tease: `${replay.species.name || first} eggs are hatching`};
        case "courtship":
            return {hook: `Two ${replay.species.name || first}s meet`, tease: "A pair on the Ark"};
        case "extinction":
            return {hook: `The last ${replay.species.name || first}`, tease: "The last of its kind on the Ark"};
        case "death":
            return {hook: `The end of a long life`, tease: null};
    }
}

/**
 * The moment's cues: hook, the tease as the act begins, the record's sentence as it ends, the "real animals" line,
 * the end card (THE ARK · animaldex.app/ark). `text`: `arkReplayText` of the replay (its headline is the record's).
 */
export function arkMomentCues(type: ArkMomentType, replay: ArkEventReplay, text: ArkReplayText): ArkCue[] {
    const {hook, tease} = arkMomentHook(type, replay);
    const cues: ArkCue[] = [{kind: "hook", text: hook.toUpperCase(), from: at("start", 0), to: at("start", 3.2)}];
    if (tease) cues.push({kind: "caption", text: tease, from: at("act", -0.6), to: at("act", 3.6)});
    // The record's own sentence, as the act ends (an escape: "… got away from …"; a hunt: "… ate …").
    cues.push({kind: "caption", label: "From the Ark’s record", text: text.headline, from: at("actEnd", -3.4), to: at("actEnd", 0.6)});
    cues.push({kind: "caption", text: ARK_MOMENT_REAL_LINE, from: at("actEnd", 0.9), to: at("end", 0)});
    cues.push({kind: "end", text: "THE ARK", from: at("end", 0), to: at("end", END_SECONDS)});
    return cues;
}
