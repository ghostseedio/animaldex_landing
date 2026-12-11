import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkSpeciesPlural, type ArkReplayText} from "@/ark-scene/replay/text";
import type {ArkMomentFacts, ArkMomentType} from "@/lib/ark-clips/moment-picker";
import {END_SECONDS, type ArkCue, type ArkMark} from "@/lib/ark-clips/shots";

/**
 * An Ark moment's words on screen (GROWTH item 1): the story told plainly for someone scrolling past. Pure.
 *
 * The hook sets the scene without giving the end away ("RED-TAILED HAWK ON THE HUNT"), the record's own sentence comes
 * as the act ends (what happened is the record's, never invented), then who these animals are: real ones, captured by
 * players. Species only; never a user (`replay/README.md` rule 4).
 */

/** The end of a moment's title after its hook (`replay-shots.ts`); the share copy takes the hook back from it (`captions.ts`). */
export const MOMENT_TITLE_TAIL = ": real animals on the AnimalDex Ark";
export const ARK_MOMENT_REAL_LINE = "Real animals, captured by our players";
export const ARK_MOMENT_END_LINE = "Watch it live";

const at = (mark: ArkMark, offset: number) => ({mark, offset});

/** "Eastern Gray Squirrel" → "squirrel" is not safe across 600 species: the name as it is, lower-cased after "a". */
function aName(name: string): string {
    const article = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name) ? "an" : "a";
    return `${article} ${name}`;
}

/** `title`: the long hook, for the posts' titles (YouTube search), when the screen's `hook` is a payoff's punch line. */
export type ArkMomentHook = {hook: string; tease: string | null; title?: string};

const ordinal = (n: number) => {
    const tens = n % 100;
    const suffix = tens >= 11 && tens <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
    return `${n}${suffix}`;
};
/** "20 hours", "2 days" (whole days from 36 h). */
const span = (hours: number) => (hours >= 36 ? `${Math.floor(hours / 24)} days` : `${hours} hours`);
/** The species in the plural, as the Ark's other words make it ("Grey Herons"; "Indian Peafowl" kept). */
const plural = arkSpeciesPlural;

/**
 * The first seconds' words (upper-case on screen) and the line under them as the act begins. v2 (coordinator 70: "specific
 * and curious ... from the record's real facts ... never generic"): the record's facts first (`ArkMomentFacts`: hungry
 * for how long, the how-manieth try, the generation born aboard, the litter), the species always named; a plain line only
 * when the log says nothing more. Every claim is the log's: nothing invented, nothing about any player.
 */
export function arkMomentHook(type: ArkMomentType, replay: ArkEventReplay, facts: ArkMomentFacts | null = null): ArkMomentHook {
    const long = hookOf(type, replay, facts);
    const own = facts?.payoff ? {...long, hook: arkPunchHook(type, replay, facts)} : long;
    const hook = own.hook;
    // (Honest lines, coordinator 70 12-05: a moment of a kind with a Power whose act here is not the matched one says
    // it plainly, "Its lesson: X", never the matched act's words.)
    const tease = type !== "power" && facts?.power ? `Its lesson: ${facts.power.name}` : own.tease;
    const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    return {hook: upper(hook), tease: tease ? upper(tease) : tease, ...(facts?.payoff ? {title: upper(long.hook)} : {})};
}

function hookOf(type: ArkMomentType, replay: ArkEventReplay, facts: ArkMomentFacts | null): ArkMomentHook {
    const by = (role: string) => replay.cast.find((member) => member.role === role)?.record.name ?? null;
    const first = replay.cast[0]?.record.name ?? replay.species.name;
    const species = replay.species.name || first;
    const f = facts ?? {};
    switch (type) {
        case "hunt": {
            const hunter = by("predator") ?? first;
            const prey = by("prey");
            const tease = prey ? `Its target: ${aName(prey)}` : null;
            if ((f.hungryHours ?? 0) >= 12) return {hook: `This ${hunter} has been hungry for ${span(f.hungryHours!)}`, tease};
            if ((f.sinceMealHours ?? 0) >= 12) return {hook: `${span(f.sinceMealHours!)} since this ${hunter} last ate`, tease};
            if (prey && f.preyDays !== undefined) return {hook: `${aName(hunter)} and a ${f.preyDays <= 1 ? "day-old" : `${f.preyDays}-day-old`} ${prey}`, tease: null};
            if (f.generation) return {hook: `Born on the Ark. Now this ${hunter} hunts`, tease};
            return {hook: prey ? `${aName(hunter)} picks out ${aName(prey)}` : `${aName(hunter)} on the hunt`, tease: prey ? "Watch the strike" : null};
        }
        case "escape": {
            const prey = by("prey") ?? first;
            const hunter = by("predator") ?? "a hunter";
            if ((f.hungryHours ?? 0) >= 12) return {hook: `A ${hunter}, hungry for ${span(f.hungryHours!)}, spots ${aName(prey)}`, tease: "Can it get away?"};
            return {hook: `Can this ${prey} outrun ${aName(hunter)}?`, tease: null};
        }
        case "forage":
            return {hook: `${aName(first)} finds a meal`, tease: null};
        case "birth":
        case "hatch": {
            const young = f.litter ?? replay.cast.filter((member) => member.role === "young").length;
            const what = type === "hatch" ? "hatched" : "born";
            if (f.generation && f.generation >= 2) return {hook: `The ${ordinal(f.generation + 1)} generation of ${plural(species)} ${what} on the Ark`, tease: young > 1 ? `${young} young, with their parents` : null};
            if (young > 1) return {hook: `${young} baby ${plural(species)}, ${what} on the Ark`, tease: null};
            return {hook: `A baby ${species}, ${what} on the Ark`, tease: null};
        }
        case "courtship": {
            if (f.rebond) return {hook: `Two ${plural(species)} find each other again`, tease: null};
            if ((f.attempts ?? 0) >= 2) return {hook: `Will the ${ordinal(f.attempts!)} try work for these ${plural(species)}?`, tease: null};
            if (f.generation && f.generation >= 2) return {hook: `${plural(species)} born on the Ark, ${ordinal(f.generation)} generation, pair up`, tease: null};
            return {hook: `Two ${plural(species)} court on the Ark`, tease: null};
        }
        case "display": {
            // (GROWTH v3: his display to her; her answer is the record's, said at the end.)
            if (f.rebond) return {hook: `Two ${plural(species)} find each other again`, tease: "Watch his display"};
            if ((f.attempts ?? 0) >= 2) return {hook: `His ${ordinal(f.attempts!)} try. Will she say yes?`, tease: `${aName(species)} shows off`};
            if (f.generation && f.generation >= 1) return {hook: `Born on the Ark. Now this ${species} shows off`, tease: "Will she say yes?"};
            return {hook: `This ${species} shows off for her`, tease: "Will she say yes?"};
        }
        case "play": {
            // (GROWTH v4: a wild pair's play bout, the schedule's: the kind's own play, said plainly.)
            const how = replay.feed.bout?.recipe ?? "";
            if (/~bow$/.test(how)) return {hook: `Two ${plural(species)}. One bows`, tease: "That means: let’s play"};
            if (/~pounce$/.test(how)) return {hook: `This ${species} is about to pounce`, tease: "It’s only play"};
            if (/^play_box/.test(how)) return {hook: `Two ${plural(species)} square up`, tease: "It’s only play"};
            return {hook: `Two ${plural(species)} start a play fight`, tease: "Watch them play"};
        }
        case "contest": {
            const how = replay.feed.bout?.recipe ?? "";
            if (/^antler_clash/.test(how)) return {hook: `Two ${plural(species)} lock antlers`, tease: "Who backs down?"};
            if (/^horn_clash/.test(how)) return {hook: `Two ${plural(species)}. Heads down`, tease: "Watch the clash"};
            if (/^box_spar/.test(how)) return {hook: `Two ${plural(species)} stand up and box`, tease: "Who backs down?"};
            if (replay.feed.bout) return {hook: `Two ${plural(species)} face off`, tease: "Who backs down?"};
            // (The record's rivals, every one of them: one with no record in the log read is not drawn, but did contest.)
            const rivals = replay.feed.contests?.[0]?.rivals.length ?? replay.cast.filter((member) => member.role === "rival").length;
            if (rivals >= 2) return {hook: `${rivals + 1} ${plural(species)}. Only one wins`, tease: "Watch the clash"};
            if (f.generation && f.generation >= 1) return {hook: `Born on the Ark. Now this ${species} fights for his place`, tease: "Watch the clash"};
            return {hook: `Two ${plural(species)} face off`, tease: "Who backs down?"};
        }
        case "power": {
            // (POWERS IN THE ARK: its kind's Power, the catalog's name, and how it shows here; else the moment's own words.)
            if (f.power?.how) return {hook: `This ${f.power.shows === "hunt" ? by("predator") ?? species : species} shows its lesson: ${f.power.name}`, tease: f.power.how};
            if (f.power) return {hook: `This ${species}`, tease: `Its lesson: ${f.power.name}`};
            return hookOf("hunt", replay, facts);
        }
        case "extinction":
            return {hook: `The last ${species} on the Ark`, tease: "The last of its kind"};
        case "death":
            return {hook: f.daysAboard ? `${aName(species)}, ${f.daysAboard} days on the Ark` : `The end of a long life`, tease: null};
    }
}

/** The most words a payoff hook may have (batch 2: "a bold 3–5 word text hook"). */
export const ARK_PUNCH_WORDS = 5;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** A kind's last `n` words, for a hook that would run long ("Spotted Wood Owl" → "Wood Owl" → "Owl"). */
const lastWords = (name: string, n: number) => name.trim().split(/\s+/).slice(-n).join(" ") || name;
const shortName = (name: string) => lastWords(name, 1);

/**
 * BATCH 2 (coordinator 70, 12-06: "the first 1–3 s is the payoff frame ... with a bold 3–5 word text hook"): the hook
 * over the cold open, said in at most `ARK_PUNCH_WORDS` words, species always named (a kind's last two words, then its
 * last word, only when the full names run long). The same facts as the long hook (nothing invented); the long hook's story is left to
 * the tease and the record's sentence.
 */
export function arkPunchHook(type: ArkMomentType, replay: ArkEventReplay, facts: ArkMomentFacts | null = null): string {
    const by = (role: string) => replay.cast.find((member) => member.role === role)?.record.name ?? null;
    const first = replay.cast[0]?.record.name ?? replay.species.name;
    const species = replay.species.name || first;
    const f = facts ?? {};
    const how = replay.feed.bout?.recipe ?? "";
    // (The full names; else each name's last two words; else its last word: "White Pelican vs Walking Catfish", never
    // "Pelican vs Catfish" where five words hold more.)
    const say = (long: (name: (n: string) => string) => string) => {
        for (const keep of [Infinity, 2, 1]) {
            const line = long((n) => (keep === Infinity ? n : lastWords(n, keep)));
            if (words(line) <= ARK_PUNCH_WORDS) return line;
        }
        return `${shortName(species)} on the Ark`;
    };
    let line: string;
    switch (type) {
        case "hunt": {
            const prey = by("prey");
            const hunter = by("predator") ?? first;
            line = say((n) => (prey ? `${n(hunter)} vs ${n(prey)}` : `${n(hunter)} strikes`));
            break;
        }
        case "escape":
            line = say((n) => `${n(by("prey") ?? first)} gets away`);
            break;
        case "forage":
            line = say((n) => `${n(first)} finds a meal`);
            break;
        case "birth":
        case "hatch": {
            const young = f.litter ?? replay.cast.filter((member) => member.role === "young").length;
            const what = type === "hatch" ? "hatched" : "born";
            line = say((n) => (young > 1 ? `${young} baby ${plural(n(species))} ${what}` : `Baby ${n(species)} ${what}`));
            break;
        }
        case "courtship":
            line = say((n) => (f.rebond ? `${plural(n(species))} together again` : `Two ${plural(n(species))} pair up`));
            break;
        case "display":
            line = say((n) => `${n(species)} shows off`);
            break;
        case "play":
            line = say((n) => (/~bow$/.test(how) ? `${plural(n(species))}: let’s play` : `Two ${plural(n(species))} play`));
            break;
        case "contest":
            line = say((n) => (/^antler_clash/.test(how) ? `${plural(n(species))} lock antlers` : `${plural(n(species))} face off`));
            break;
        case "power": {
            const who = f.power?.shows === "hunt" ? by("predator") ?? species : species;
            line = f.power ? say((n) => `${n(who)}: ${f.power!.name}`) : arkPunchHook("hunt", replay, {...f, power: undefined});
            break;
        }
        case "extinction":
            line = say((n) => `The last ${n(species)}`);
            break;
        case "death":
            line = say((n) => `${n(species)}: a long life`);
            break;
        default:
            line = say((n) => `${n(species)} on the Ark`);
    }
    return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The moment's cues, at v2's pace (a hook in the first second and a half, the act on screen by about two seconds in,
 * `trim.ts` ARK_MOMENT_PACE): the hook; the tease as the act begins; the record's own sentence as it ends (the payoff:
 * what happened is the record's, never invented); the "real animals" line; the end card (THE ARK · animaldex.app/ark).
 * `text`: `arkReplayText` of the replay (its headline is the record's).
 */
export function arkMomentCues(type: ArkMomentType, replay: ArkEventReplay, text: ArkReplayText, facts: ArkMomentFacts | null = null): ArkCue[] {
    const {hook, tease} = arkMomentHook(type, replay, facts);
    const cues: ArkCue[] = [{kind: "hook", text: hook.toUpperCase(), from: at("start", 0), to: at("start", 2.2)}];
    if (tease) cues.push({kind: "caption", text: tease, from: at("act", -0.3), to: at("act", 2.6)});
    // (A bout is the island's own day, no row of the record: said so.)
    cues.push({kind: "caption", label: replay.feed.bout ? "On the Ark’s wild island" : "From the Ark’s record", text: text.headline, from: at("actEnd", -2.6), to: at("actEnd", 0.8)});
    cues.push({kind: "caption", text: ARK_MOMENT_REAL_LINE, from: at("actEnd", 1.0), to: at("end", 0)});
    cues.push({kind: "end", text: "THE ARK", from: at("end", 0), to: at("end", END_SECONDS)});
    return cues;
}
