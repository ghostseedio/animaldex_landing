import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import {anthropicApiKey, anthropicClient} from "@/lib/anthropic-keys";
import {checkArkStoryWords, withSmoothedWords, type ArkStoryInput, type ArkStoryScript} from "@/lib/ark-clips/story";
import {ARK_STORY_PRICES, arkStoryCanSpend, logArkStoryCost} from "@/lib/ark-clips/story-costs";

/**
 * The wording pass (C34-MINISTORY): the template's lines made to sound like the animal talking, by the cheapest
 * adequate model (Claude Haiku 5.5), once per event (cached on disk), its cost in the lane's ledger. The model gets the
 * template's lines and the facts it may use, nothing else; its lines are kept only when `checkArkStoryWords` finds
 * nothing in them the inputs do not say. Any failure, refusal, over-cap or check problem: the template's lines stand.
 */

export const ARK_STORY_WORDS_MODEL = "claude-haiku-5-5";
export const ARK_STORY_WORDS_CACHE = process.env.ARK_STORY_WORDS_CACHE?.trim() || "/Users/lennybeadle/AnimalDex-work/c34-ministory/words-cache";

const SYSTEM = `You polish the voiceover of a 20-second vertical video. A real animal on the AnimalDex Ark (a live simulated island of animals players caught) tells what just happened to it, in the first person, in four short spoken lines. You get a DRAFT written from the record; make it sound natural when spoken aloud, changing as little as possible.

Rules:
- SETUP: who and where. Keep the exact species name and "on the AnimalDex Ark". One sentence.
- TENSION: what it is up against. Keep every animal name exactly as in the draft. One or two short sentences.
- MOMENT: the draft's sentence (keep what happens and how it ends), then at most ONE short sentence (under 12 words) about how its kind really behaves, taken only from BEHAVIOUR and said in the first person ("Pelicans like me scoop fish with our pouches.").
- LESSON: "My lesson: <exact lesson name>." then the stored lesson as one plain, natural sentence for a person (it must keep the stored lesson's meaning; it may use stored_motto or stored_lesson words).
- Use only the facts given. No new numbers, times, places, names, outcomes or feelings. Never "all day", "always", "forever", "for days". No violence words (kill, blood, dead). Mating is "pair up", never sexual.
- Plain, warm, spoken English a 10-year-old understands. Contractions. No lists of facts, no "because our kind is".

Example (a hunt):
DRAFT {"setup":"I'm a Great White Pelican on the AnimalDex Ark, and I'm hungry.","tension":"Then I spot a Walking Catfish.","moment":"I strike, and the Walking Catfish is mine.","lesson":"My lesson: Scoop Strategy. The right tool turns effort into one clean motion."}
GOOD {"setup":"I'm a Great White Pelican on the AnimalDex Ark, and I'm hungry.","tension":"Then I spot a Walking Catfish.","moment":"One clean scoop, and the Walking Catfish is mine. Pelicans like me fish with our big bill pouches.","lesson":"My lesson: Scoop Strategy. The right tool turns hard work into one clean move."}

Reply with JSON only: {"setup": "...", "tension": "...", "moment": "...", "lesson": "..."}`;

export type ArkStoryWordsResult = {script: ArkStoryScript; smoothed: boolean; problems: string[]; usd: number; cached: boolean};

/** What a cached answer was asked for: the prompt (its length and ends) and the template's lines. */
const cacheKey = (script: ArkStoryScript) => JSON.stringify([ARK_STORY_WORDS_MODEL, SYSTEM.length, SYSTEM.slice(-80), ...script.lines.map((l) => l.text), script.lessonSpoken ?? ""]);

function keyFile(eventId: string) {
    return path.join(ARK_STORY_WORDS_CACHE, `${eventId.replace(/[^a-z0-9-]+/gi, "_")}.json`);
}

/** The facts the model may draw on (and the check reads): the record's sentence, the behaviour, the Power's stored words. */
export function arkStoryWordSources(input: ArkStoryInput): string[] {
    const p = input.principle;
    return [input.record, ...input.behaviour, p?.core ?? "", p?.motto ?? "", p?.example ?? "", p?.basis ?? ""].filter(Boolean);
}

export async function smoothArkStoryWords(eventId: string, script: ArkStoryScript, input: ArkStoryInput, options: {apiKey?: string | null; log?: (line: string) => void} = {}): Promise<ArkStoryWordsResult> {
    const log = options.log ?? (() => undefined);
    const sources = arkStoryWordSources(input);
    const file = keyFile(eventId);
    const apply = (raw: {setup: string; tension: string; moment: string; lesson: string | null}, usd: number, cached: boolean): ArkStoryWordsResult => {
        const problems = checkArkStoryWords(script, raw, sources);
        if (problems.length) log(`words: the smoothed lines were not kept (${problems.join("; ")})`);
        return problems.length ? {script, smoothed: false, problems, usd, cached} : {script: withSmoothedWords(script, raw), smoothed: true, problems, usd, cached};
    };
    if (existsSync(file)) {
        try {
            const cached = JSON.parse(readFileSync(file, "utf8")) as {template: string; lines: {setup: string; tension: string; moment: string; lesson: string | null}};
            if (cached.template === cacheKey(script)) return apply(cached.lines, 0, true);
        } catch {
            // (A broken cache file is asked again.)
        }
    }
    const apiKey = options.apiKey?.trim() || process.env.ANTHROPIC_API_KEY?.trim() || anthropicApiKey();
    if (!apiKey) return {script, smoothed: false, problems: ["no Anthropic key: the template's lines"], usd: 0, cached: false};
    if (!arkStoryCanSpend(0.01)) return {script, smoothed: false, problems: ["the lane's $5 cap is reached"], usd: 0, cached: false};
    const facts = {
        species: script.species,
        story_kind: script.kind,
        record: input.record,
        other_animal: input.other?.name ?? null,
        power_name: script.power?.name ?? null,
        stored_lesson: script.power?.line ?? null,
        stored_motto: input.principle?.motto ?? null,
        BEHAVIOUR: input.behaviour.slice(0, 6),
        draft: {setup: script.lines[0]?.text, tension: script.lines[1]?.text, moment: script.lines[2]?.text, lesson: script.lessonSpoken}
    };
    try {
        // Through the shared client: LLM_PROVIDER=gemini answers on Gemini (gemini-bridge.ts).
        const client = anthropicClient({apiKey});
        const response = await client.messages.create({
            model: ARK_STORY_WORDS_MODEL,
            max_tokens: 2000,
            output_config: {effort: "low"},
            system: SYSTEM,
            messages: [{role: "user", content: JSON.stringify(facts)}]
        } as Anthropic.MessageCreateParamsNonStreaming);
        const usd = response.usage.input_tokens * ARK_STORY_PRICES.haikuIn + response.usage.output_tokens * ARK_STORY_PRICES.haikuOut;
        logArkStoryCost({what: "words", provider: ARK_STORY_WORDS_MODEL, event: eventId, units: response.usage.input_tokens + response.usage.output_tokens, unit: "tokens", usd});
        if (response.stop_reason === "refusal") return {script, smoothed: false, problems: ["refused"], usd, cached: false};
        const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
        const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
        const raw = JSON.parse(json) as {setup: string; tension: string; moment: string; lesson?: string | null};
        const lines = {setup: String(raw.setup ?? ""), tension: String(raw.tension ?? ""), moment: String(raw.moment ?? ""), lesson: script.power ? String(raw.lesson ?? "") : null};
        mkdirSync(ARK_STORY_WORDS_CACHE, {recursive: true});
        writeFileSync(file, JSON.stringify({template: cacheKey(script), model: ARK_STORY_WORDS_MODEL, lines}, null, 2));
        return apply(lines, usd, false);
    } catch (error) {
        log(`words: the wording pass failed (${error instanceof Error ? error.message.slice(0, 200) : error}): the template's lines`);
        return {script, smoothed: false, problems: ["failed"], usd: 0, cached: false};
    }
}
