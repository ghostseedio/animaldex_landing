import {arkSpeciesPlural} from "@/ark-scene/replay/text";
import type {ArkMomentFacts, ArkMomentType} from "@/lib/ark-clips/moment-picker";
import type {ArkMarks} from "@/lib/ark-clips/shots";

/**
 * C34-MINISTORY (owner 12-09: "I thought we were going to relate them to their lessons like mini stories?"): an Ark moment
 * told as a mini story in four beats, the animal speaking in the first person. Pure.
 *
 *   1. Setup: who and where ("I'm a Great White Pelican on the AnimalDex Ark, and I'm hungry.")
 *   2. Tension: what it is up against, from the Ark's record (the prey, the hunter, the mate, the rival, named as recorded)
 *   3. The moment: the real event as filmed; the words add only how its kind really behaves (field guide, Power basis)
 *   4. The lesson card: ITS LESSON · {principle_name}, the lesson in one plain line, "Talk to this {animal} in AnimalDex"
 *
 * Every line here is a template filled from the record and the species' stored data (deterministic). An LLM may smooth
 * the wording (`story-words.ts`), and its lines are kept only when `checkArkStoryWords` passes them; else these stand.
 * The beats are stored as structured text with the moment (`story_beats`): the template key and its arguments, so the
 * apps can draw them in the viewer's language, and the English as said.
 */

export type ArkStoryKind = "meal" | "courting" | "play" | "young" | "escape" | "contest" | "farewell";
export type ArkStoryBeat = "setup" | "tension" | "moment" | "lesson";

/** A story's line: what is said (English), and the template it came from with its arguments (for the apps' languages). */
export type ArkStoryLine = {beat: ArkStoryBeat; text: string; template: string; args: Record<string, string | number>; smoothed?: boolean};

export type ArkStoryPrinciple = {name: string; motto: string | null; core: string | null; example: string | null; basis: string | null};

export type ArkStoryInput = {
    type: ArkMomentType;
    /** For a `power` moment: what it shows (a hunt, a display...). */
    shows?: ArkMomentType | null;
    /** The animal speaking: the moment's subject (the hunter, the displaying male, the mother, the prey that escaped). */
    speaker: {name: string; sex?: "m" | "f" | null};
    /** The other animal of the record (the prey, the hunter, the partner, the rival), named as recorded. */
    other?: {name: string; sex?: "m" | "f" | null} | null;
    facts: ArkMomentFacts;
    /** The record's own sentence (`arkReplayText(...).headline`): a fact source for the wording pass, never shown as is. */
    record: string;
    /** A court's answer, when the record has it (accepted: true / false). */
    accepted?: boolean | null;
    /** How many rivals a contest had. */
    rivals?: number | null;
    principle: ArkStoryPrinciple | null;
    /** The species' stored behaviour, verbatim (Power basis, field-guide traits and facts): what the moment line may add. */
    behaviour: string[];
};

export type ArkStoryScript = {
    v: 1;
    kind: ArkStoryKind;
    species: string;
    /** Setup, tension, moment: spoken and subtitled in this order. */
    lines: ArkStoryLine[];
    /** The lesson card's Power and its line (null: the species has no Power stored; the card says only the CTA). */
    power: {name: string; line: string; template: string; args: Record<string, string | number>} | null;
    /** The card's spoken line ("My lesson: Scoop Strategy. The right tool turns effort into one clean motion."). */
    lessonSpoken: string | null;
    cta: {talk: string; real: string; url: string};
};

export const ARK_STORY_URL = "animaldex.app";
export const ARK_STORY_REAL = "Real animals, caught by our players";
export const ARK_STORY_WHERE = "on the AnimalDex Ark";

export function arkStoryKind(type: ArkMomentType, shows: ArkMomentType | null = null): ArkStoryKind | null {
    const t = type === "power" ? shows ?? "hunt" : type;
    switch (t) {
        case "hunt":
        case "forage":
            return "meal";
        case "display":
        case "courtship":
            return "courting";
        case "play":
            return "play";
        case "birth":
        case "hatch":
            return "young";
        case "escape":
            return "escape";
        case "contest":
            return "contest";
        case "extinction":
        case "death":
            return "farewell";
        default:
            return null;
    }
}

function aName(name: string): string {
    const article = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name) ? "an" : "a";
    return `${article} ${name}`;
}
const ordinal = (n: number) => {
    const tens = n % 100;
    return `${n}${tens >= 11 && tens <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th"}`;
};
/** "20 hours", "2 days" (whole days from 36 h). */
const span = (hours: number) => (hours >= 36 ? `${Math.floor(hours / 24)} days` : `${hours} hour${hours === 1 ? "" : "s"}`);
const words: Record<number, string> = {2: "two", 3: "three", 4: "four", 5: "five", 6: "six"};
const count = (n: number) => words[n] ?? String(n);

/** Fill a template: `{name}` replaced by its argument. Pure. */
export function fillArkStory(template: string, args: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_, key: string) => (args[key] === undefined ? `{${key}}` : String(args[key])));
}

const line = (beat: ArkStoryBeat, template: string, args: Record<string, string | number> = {}): ArkStoryLine => ({beat, template, args, text: fillArkStory(template, args)});

/**
 * The Power's lesson in one plain line: its core lesson when that is a short lesson (not a description of the species,
 * "The Green Peafowl's vibrant plumage..."), else its motto. Never rewritten here: the stored words, trimmed.
 */
export function arkStoryLessonLine(principle: ArkStoryPrinciple | null, species: string): string | null {
    if (!principle) return null;
    const clean = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
    const core = clean(principle.core);
    const describes = (text: string) => {
        const head = text.toLowerCase();
        const kind = species.toLowerCase();
        const last = kind.split(/\s+/).pop() ?? kind;
        return head.startsWith(`the ${kind}`) || head.startsWith(kind) || head.startsWith(`${arkSpeciesPlural(species).toLowerCase()}`) || new RegExp(`\\b${last}s?\\b`).test(head);
    };
    // (A Title Case motto, "Show Your Colors.", said as a sentence: "Show your colors.")
    const sentence = (text: string) => {
        const titled = text.split(/\s+/).length > 1 && text.split(/\s+/).every((word) => /^[A-Z][a-z'’]*[.!?]?$/.test(word));
        const plain = titled ? text.charAt(0) + text.slice(1).replace(/\b([A-Z])([a-z])/g, (_, a: string, b: string) => a.toLowerCase() + b) : text;
        return /[.!?]$/.test(plain) ? plain : `${plain}.`;
    };
    if (core && core.length <= 110 && !describes(core)) return sentence(core);
    const motto = clean(principle.motto);
    if (motto) return sentence(motto);
    return core && core.length <= 140 ? sentence(core) : null;
}

/** The story, from templates: every argument is the record's or the species' stored data. Pure. */
export function arkStoryScript(input: ArkStoryInput): ArkStoryScript | null {
    const kind = arkStoryKind(input.type, input.shows ?? null);
    if (!kind) return null;
    const species = input.speaker.name;
    const other = input.other?.name ?? null;
    const f = input.facts;
    const where = ARK_STORY_WHERE;
    const lines: ArkStoryLine[] = [];
    const hungryFor = (f.hungryHours ?? 0) >= 2 ? f.hungryHours! : (f.sinceMealHours ?? 0) >= 12 ? f.sinceMealHours! : null;
    switch (kind) {
        case "meal": {
            lines.push(hungryFor !== null || other ? line("setup", "I'm {a_species} {where}, and I'm hungry.", {a_species: aName(species), where}) : line("setup", "I'm {a_species} {where}, and I'm looking for food.", {a_species: aName(species), where}));
            if (other && hungryFor !== null) lines.push(line("tension", "I haven't eaten for {span}. Then I spot {a_prey}.", {span: span(hungryFor), a_prey: aName(other)}));
            else if (other) lines.push(line("tension", "Then I spot {a_prey}.", {a_prey: aName(other)}));
            else lines.push(line("tension", "Something to eat is close by.", {}));
            lines.push(other ? line("moment", "I strike, and the {prey} is mine.", {prey: other}) : line("moment", "And I find my meal.", {}));
            break;
        }
        case "courting": {
            lines.push(line("setup", "I'm {a_species} {where}, and I'm looking for a mate.", {a_species: aName(species), where}));
            const her = input.speaker.sex === "m" && input.other?.sex === "f";
            if (f.rebond) lines.push(line("tension", "We've been a pair before. Will she take me back?", {}));
            else if ((f.attempts ?? 0) >= 2 && her) lines.push(line("tension", "A female is watching. This is my {nth} try.", {nth: ordinal(f.attempts!)}));
            else if (her) lines.push(line("tension", "A female is watching me.", {}));
            else lines.push(line("tension", "Another {species} is watching me.", {species}));
            if (input.accepted === true) lines.push(line("moment", "So I show off everything I've got, and we pair up.", {}));
            else if (input.accepted === false) lines.push(line("moment", "So I show off everything I've got. Not this time.", {}));
            else lines.push(line("moment", "So I show off everything I've got.", {}));
            break;
        }
        case "play":
            lines.push(line("setup", "I'm {a_species} {where}, and I want to play.", {a_species: aName(species), where}));
            lines.push(line("tension", "Another {species} is up for it.", {species}));
            lines.push(line("moment", "So we play.", {}));
            break;
        case "young": {
            const n = f.litter ?? 1;
            lines.push(line("setup", "I'm {a_species} {where}, and today I become a parent.", {a_species: aName(species), where}));
            if (f.generation && f.generation >= 1) lines.push(line("tension", "I was born on the Ark myself. Now it's my turn.", {}));
            else lines.push(line("tension", n > 1 ? "My young are on their way." : "My little one is on the way.", {}));
            lines.push(n > 1 ? line("moment", "Here they are: {n} baby {plural}.", {n: count(n), plural: arkSpeciesPlural(species)}) : line("moment", "Here it is: a baby {species}.", {species}));
            break;
        }
        case "escape":
            lines.push(line("setup", "I'm {a_species} {where}, and I'm being hunted.", {a_species: aName(species), where}));
            lines.push(other ? line("tension", "{A_hunter} has spotted me.", {A_hunter: cap(aName(other))}) : line("tension", "A hunter has spotted me.", {}));
            lines.push(line("moment", "I run, and I get away.", {}));
            break;
        case "contest":
            lines.push(line("setup", "I'm {a_species} {where}, and this is my place.", {a_species: aName(species), where}));
            lines.push((input.rivals ?? 1) >= 2 ? line("tension", "{n} rivals want it too.", {n: cap(count(input.rivals!))}) : line("tension", "Another {species} wants it too.", {species}));
            lines.push(line("moment", "So we face off.", {}));
            break;
        case "farewell":
            if (input.type === "extinction") {
                lines.push(line("setup", "I was the last {species} {where}.", {species, where}));
                lines.push(line("tension", "There was no one else of my kind left.", {}));
                lines.push(line("moment", "Now my kind is gone from the Ark.", {}));
            } else {
                lines.push(f.daysAboard ? line("setup", "I'm {a_species}, and I've lived {days} days {where}.", {a_species: aName(species), days: f.daysAboard, where}) : line("setup", "I'm {a_species} {where}.", {a_species: aName(species), where}));
                lines.push(line("tension", "My time is nearly up.", {}));
                lines.push(line("moment", "This is my last day on the Ark.", {}));
            }
            break;
    }
    const lesson = arkStoryLessonLine(input.principle, species);
    const power = input.principle && lesson ? {name: input.principle.name, line: lesson, template: "power", args: {name: input.principle.name}} : null;
    return {
        v: 1,
        kind,
        species,
        lines,
        power,
        lessonSpoken: power ? `My lesson: ${power.name}. ${power.line}` : null,
        cta: {talk: `Talk to this ${shortAnimal(species)} in AnimalDex`, real: ARK_STORY_REAL, url: ARK_STORY_URL}
    };
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "Great White Pelican" → "pelican": the head noun, lower-case, for the card's call to talk. */
export function shortAnimal(species: string): string {
    return (species.trim().split(/\s+/).pop() ?? species).toLowerCase();
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* The wording pass's guard: an LLM's lines are kept only when they say nothing the inputs do not.                     */

/** Words that claim what the record never says (the owner's "no 'all day'"), and sexual words (moments stay mild). */
const INVENTED = /\b(all (day|night|week|morning)|for days|for weeks|for years|forever|every (day|night)|always|never before|first time|biggest|largest|record|champion|king|queen|mate with|sex|kill(ed|s)?|blood|dead|die[sd]?)\b/i;
const numbersIn = (text: string) => (text.match(/\d+(?:\.\d+)?/g) ?? []);
const NUMBER_WORDS = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|dozen)\b/gi;

/**
 * Whether smoothed lines may replace the template's: same beats, each line short enough to say in its beat, the setup
 * still naming the species and the Ark, the record's names (prey, hunter, partner) kept where the template had them, no
 * number or number word the inputs do not hold, none of the invented-specifics words, and the Power's name unchanged.
 * Returns the problems (empty: keep them). Pure.
 */
export function checkArkStoryWords(template: ArkStoryScript, smoothed: {setup: string; tension: string; moment: string; lesson: string | null}, sources: string[]): string[] {
    const problems: string[] = [];
    const known = sources.join(" ") + " " + template.lines.map((l) => l.text).join(" ") + " " + (template.lessonSpoken ?? "");
    const knownNumbers = new Set(numbersIn(known));
    const knownWords = new Set((known.match(NUMBER_WORDS) ?? []).map((w) => w.toLowerCase()));
    const beats: Array<[ArkStoryBeat, string, number]> = [["setup", smoothed.setup, 110], ["tension", smoothed.tension, 110], ["moment", smoothed.moment, 150]];
    if (template.power) beats.push(["lesson", smoothed.lesson ?? "", 130]);
    for (const [beat, text, max] of beats) {
        const clean = (text ?? "").trim();
        if (!clean) {
            problems.push(`${beat}: empty`);
            continue;
        }
        if (clean.length > max) problems.push(`${beat}: ${clean.length} characters (max ${max})`);
        const m = clean.match(INVENTED);
        if (m) problems.push(`${beat}: "${m[0]}" is not in the record`);
        for (const n of numbersIn(clean)) if (!knownNumbers.has(n)) problems.push(`${beat}: number ${n} is not in the inputs`);
        for (const w of clean.match(NUMBER_WORDS) ?? []) if (!knownWords.has(w.toLowerCase()) && w.toLowerCase() !== "one") problems.push(`${beat}: "${w}" is not in the inputs`);
        if (/[<>{}[\]*#]/.test(clean)) problems.push(`${beat}: markup`);
        const sentences = (text: string) => (text.match(/[.!?](\s|$)/g) ?? []).length;
        const draft = beat === "lesson" ? template.lessonSpoken ?? "" : template.lines.find((l) => l.beat === beat)?.text ?? "";
        if (sentences(clean) > Math.max(sentences(draft), 1) + (beat === "moment" ? 1 : beat === "lesson" ? 0 : 0) + (beat === "tension" && sentences(draft) < 2 ? 1 : 0)) problems.push(`${beat}: too many sentences`);
    }
    if (!smoothed.setup.includes(template.species)) problems.push("setup: the species is not named");
    if (!/AnimalDex Ark/.test(smoothed.setup)) problems.push("setup: the AnimalDex Ark is not named");
    // (Every name of the record that a template line said, said again in that line: "Walking Catfish", "Eurasian Wolf".)
    template.lines.forEach((l) => {
        for (const value of Object.values(l.args)) {
            if (typeof value !== "string" || !/^(an? )?[A-Z]/.test(value) || value === template.species) continue;
            const name = value.replace(/^(an?|An?) /, "");
            if (!/[A-Z]/.test(name.charAt(0)) || name.split(/\s+/).length < 1) continue;
            const said = (l.beat === "setup" ? smoothed.setup : l.beat === "tension" ? smoothed.tension : smoothed.moment).toLowerCase();
            if (!said.includes(name.toLowerCase())) problems.push(`${l.beat}: "${name}" from the record is gone`);
        }
    });
    if (template.power && smoothed.lesson && !smoothed.lesson.includes(template.power.name)) problems.push("lesson: the lesson's name changed");
    return problems;
}

/** "My lesson: Scoop Strategy. The right tool..." → "The right tool..." (null when the line does not start that way). */
export function lessonAfterName(spoken: string, name: string): string | null {
    const at = spoken.indexOf(name);
    if (at < 0) return null;
    const rest = spoken.slice(at + name.length).replace(/^[\s.:!,-]+/, "").trim();
    return rest.length >= 8 ? rest : null;
}

/** The smoothed lines laid over the template's (same templates and arguments kept for the apps; the text is what is said). */
export function withSmoothedWords(script: ArkStoryScript, smoothed: {setup: string; tension: string; moment: string; lesson: string | null}): ArkStoryScript {
    const by: Record<string, string> = {setup: smoothed.setup.trim(), tension: smoothed.tension.trim(), moment: smoothed.moment.trim()};
    return {
        ...script,
        lines: script.lines.map((l) => (by[l.beat] ? {...l, text: by[l.beat], smoothed: by[l.beat] !== l.text} : l)),
        lessonSpoken: script.power && smoothed.lesson ? smoothed.lesson.trim() : script.lessonSpoken,
        // (The card shows the lesson as said: the smoothed sentence after "My lesson: X.".)
        power: script.power && smoothed.lesson ? {...script.power, line: lessonAfterName(smoothed.lesson, script.power.name) ?? script.power.line} : script.power
    };
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* Time: the voice decides it.                                                                                        */

export const ARK_STORY_MIN_SECONDS = 15;
export const ARK_STORY_MAX_SECONDS = 25;
/** The lesson card's least time on screen (s), and the time after its voice ends. */
export const ARK_STORY_CARD_MIN = 4.2;
const CARD_TAIL = 1.4;
const GAP = 0.35;
const LEAD = 0.25;

export type ArkStoryCue = {beat: ArkStoryBeat; text: string; start: number; stop: number; voiceAt: number; voiceSeconds: number};
export type ArkStoryTimeline = {cues: ArkStoryCue[]; cardAt: number; total: number; lessonAt: number | null; lessonSeconds: number};

/**
 * When each line is said and shown, when the lesson card comes and how long the clip runs. The lines one after the
 * other from the first quarter second; the moment's line not before the act begins (the filmed `act` mark); the card
 * after the moment's line and not before the act is nearly over; the clip 15–25 s, the card at least 4.2 s.
 * `seconds`: each line's spoken length (a line with no voice: its reading time). Pure.
 */
export function arkStoryTimeline(lines: ReadonlyArray<{beat: ArkStoryBeat; text: string; seconds: number}>, lesson: {seconds: number} | null, marks: ArkMarks): ArkStoryTimeline {
    const cues: ArkStoryCue[] = [];
    let at = LEAD;
    for (const l of lines) {
        const start = l.beat === "moment" ? Math.max(at, Math.min(marks.act + 0.3, marks.actEnd - l.seconds)) : at;
        cues.push({beat: l.beat, text: l.text, start: round(start), stop: round(start + l.seconds + 0.25), voiceAt: round(start), voiceSeconds: l.seconds});
        at = start + l.seconds + GAP;
    }
    // (The card: after the last line, not before the act is nearly done, and room for its words before the 25 s end.)
    const cardSeconds = Math.max(ARK_STORY_CARD_MIN, (lesson?.seconds ?? 0) + CARD_TAIL);
    let cardAt = Math.max(at + 0.2, Math.min(marks.actEnd - 0.6, ARK_STORY_MAX_SECONDS - cardSeconds));
    let total = Math.max(cardAt + cardSeconds, ARK_STORY_MIN_SECONDS);
    if (total > ARK_STORY_MAX_SECONDS) {
        total = ARK_STORY_MAX_SECONDS;
        cardAt = Math.min(cardAt, total - cardSeconds);
    }
    // (A card brought forward by the 15 s floor: it starts later instead, the footage under it longer.)
    if (cardAt + cardSeconds < total) cardAt = total - cardSeconds;
    for (const cue of cues) cue.stop = Math.min(cue.stop, cardAt - 0.05);
    const lessonAt = lesson ? round(cardAt + 0.6) : null;
    return {cues, cardAt: round(cardAt), total: round(total), lessonAt, lessonSeconds: lesson?.seconds ?? 0};
}

/** Words a second a line is read at when nobody speaks it. */
export function arkStoryReadSeconds(text: string): number {
    return Math.max(1.6, text.split(/\s+/).filter(Boolean).length / 2.6 + 0.5);
}

/**
 * A line cut into subtitles of at most two short screen lines each (about `max` characters), at sentence ends, then
 * commas, then words, each timed by its share of the line's characters. Pure.
 */
const JOINING_WORDS = new Set(["and", "but", "or", "so", "with", "from", "to", "in", "on", "at", "for", "while", "when", "because", "until", "into", "through", "like"]);
const ARTICLES = new Set(["a", "an", "the", "my", "our", "its", "their", "his", "her"]);

export function arkStorySubtitles(cue: ArkStoryCue, max = 52): Array<{text: string; start: number; stop: number}> {
    const parts: string[] = [];
    const sentences = cue.text.split(/(?<=[.!?:])\s+/).filter(Boolean);
    for (const sentence of sentences) {
        if (sentence.length <= max) {
            parts.push(sentence);
            continue;
        }
        let current = "";
        for (const piece of sentence.split(/(?<=,)\s+/)) {
            if (current && (current + " " + piece).length > max) {
                parts.push(current);
                current = piece;
            } else current = current ? `${current} ${piece}` : piece;
        }
        if (current) parts.push(current);
    }
    // (A piece still too long: split near its middle, before a joining word if one is close, never after one.)
    const out: string[] = [];
    for (const part of parts) {
        if (part.length <= max * 1.15) {
            out.push(part);
            continue;
        }
        const words = part.split(/\s+/);
        let best = 1;
        let bestScore = Infinity;
        let length = 0;
        for (let cut = 1; cut < words.length; cut++) {
            length += words[cut - 1].length + 1;
            const before = words[cut - 1].toLowerCase().replace(/[^a-z]/g, "");
            const next = words[cut].toLowerCase().replace(/[^a-z]/g, "");
            const score = Math.abs(length - part.length / 2) - (JOINING_WORDS.has(next) ? 10 : 0) + (JOINING_WORDS.has(before) || ARTICLES.has(before) ? 40 : 0);
            if (score < bestScore) {
                bestScore = score;
                best = cut;
            }
        }
        out.push(words.slice(0, best).join(" "), words.slice(best).join(" "));
    }
    // (Two short pieces that fit together: one subtitle.)
    const merged: string[] = [];
    for (const part of out) {
        const last = merged[merged.length - 1];
        if (last && last.length + part.length + 1 <= max && last.length < 22) merged[merged.length - 1] = `${last} ${part}`;
        else merged.push(part);
    }
    const chars = merged.reduce((sum, part) => sum + part.length, 0) || 1;
    const spokenEnd = cue.voiceAt + cue.voiceSeconds;
    let t = cue.start;
    return merged.map((text, index) => {
        const share = (cue.voiceSeconds * text.length) / chars;
        const start = t;
        t += share;
        const stop = index === merged.length - 1 ? Math.max(cue.stop, Math.min(spokenEnd + 0.25, cue.stop)) : t;
        return {text, start: round(start), stop: round(stop)};
    });
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* Stored with the moment (`ark_moments.story_beats`).                                                                */

export type ArkStoryBeats = {
    v: 1;
    kind: ArkStoryKind;
    lang: "en";
    seconds: number;
    beats: Array<{beat: ArkStoryBeat; template: string; args: Record<string, string | number>; text: string; from: number; to: number}>;
    power: {name: string; line: string; from: number} | null;
    cta: {talk: string; real: string; url: string};
    voice: "elevenlabs" | "google" | "none";
};

export function arkStoryBeats(script: ArkStoryScript, timeline: ArkStoryTimeline, voice: ArkStoryBeats["voice"]): ArkStoryBeats {
    return {
        v: 1,
        kind: script.kind,
        lang: "en",
        seconds: timeline.total,
        beats: script.lines.map((l) => {
            const cue = timeline.cues.find((c) => c.beat === l.beat);
            return {beat: l.beat, template: l.template, args: l.args, text: l.text, from: cue?.start ?? 0, to: cue?.stop ?? 0};
        }),
        power: script.power ? {name: script.power.name, line: script.power.line, from: timeline.cardAt} : null,
        cta: script.cta,
        voice
    };
}

/** The social post's caption: the story in two lines, the lesson, the real-animals line and where to watch. Pure. */
export function arkStoryCaption(script: ArkStoryScript): string {
    const [setup, tension, moment] = script.lines.map((l) => l.text);
    const story = [setup, `${tension} ${moment}`].join("\n");
    const lesson = script.power ? `Its lesson: ${script.power.name}. ${script.power.line}` : null;
    return [story, lesson, "Real animals, caught by our players. Watch live: animaldex.app/ark"].filter(Boolean).join("\n\n");
}

const round = (n: number) => Math.round(n * 100) / 100;
