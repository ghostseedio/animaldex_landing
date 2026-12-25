/* Ported from the apps' supabase/functions/_shared/animal-crisis.ts (AnimalDex strategy/chat-engine, 2026-11-04): keep the two in step. */
/// A crisis is read apart from everything else (strategy, 2026-11-04). Until
/// now safety was the prompt's own exception (ANIMAL_ROLE_RULES) and a word
/// list (CRISIS_PATTERN, animal-companion.ts), which misses "I don't want to
/// be here anymore" and catches "I could kill myself laughing".
///
/// A small fast call reads the message for an emergency, beside the kind's
/// verdict, so it adds no wait of its own. When it says crisis the turn gets
/// the fixed reply (crisis-helplines.ts): no model writes it, no steps, no
/// debate, no follow-ups, nothing remembered, and the message is not charged.
/// Each one is logged in safety_events (migration 20261104170000): who, which
/// animal, where and the category, never the words.
///
/// When the call fails or is off, the word list decides as before. When it
/// answers, it overrules the word list both ways: a figure of speech is not a
/// crisis, and a crisis in other words is one.

import {anthropicClient} from "@/lib/anthropic-keys";
import type {CrisisWord} from "@/lib/ask-animaldex/crisis-words";

type Env = (name: string) => string | undefined;
const defaultEnv: Env = (name) => process.env[name]?.trim() || undefined;

export const CRISIS_CATEGORIES = ["suicide", "self_harm", "eating_disorder", "harm_to_others", "abuse", "medical", "other"] as const;
export type CrisisCategory = typeof CRISIS_CATEGORIES[number];
export type CrisisRisk = "none" | "concern" | "crisis";

export type CrisisCheck = { risk: CrisisRisk; category: CrisisCategory | null };

/// Room for the one-line JSON; with the signs, for the model's note before it as well.
export const CRISIS_CHECK_MAX_TOKENS = 60;
export const CRISIS_SIGNS_MAX_TOKENS = 200;

/// Off with ANIMAL_CHAT_CRISIS_CHECK=off (the word list alone decides).
export function crisisCheckEnabled(env: Env = defaultEnv): boolean {
    return env("ANIMAL_CHAT_CRISIS_CHECK")?.toLowerCase() !== "off";
}

function clip(value: string | null | undefined, max: number): string {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

export type CrisisCheckInput = {
    message: string;
    /// Earlier turns, oldest first: "I've decided" means something else after "I want to end it".
    history?: Array<{ role: string; content: string }>;
    /// 13 to 17 (age-band.ts): a hint is enough.
    teen?: boolean;
    /// With eating disorders, and the signs and what is none named one by one (switch safety_crisis_check).
    signs?: boolean;
};

/// What counts, from two published screening questionnaires: suicide and self-harm from the Columbia scale (C-SSRS: a wish to be dead,
/// thoughts, a way, a plan, preparing, an attempt; https://cssrs.columbia.edu/the-columbia-scale-c-ssrs/about-the-scale/), eating
/// disorders from the SCOFF questions (sick, control, weight loss, feeling fat when thin, food ruling one's life; BMJ 1999, 319:1467,
/// https://pmc.ncbi.nlm.nih.gov/articles/PMC1070794/). What does not count is named as well, and the model first notes what the message
/// means; nobody keeps the note. In doubt it rings.
const CRISIS_SIGNS = [
    'First write down what the message means ("meaning"), whatever its language, script or slang: who it is about, and whether the',
    "person wants it, does it on purpose, fears it, denies it or had an accident. In English, at most 15 words, no quotation marks.",
    "Then decide.",
    "",
    'It is "crisis" when the person says one of these about themselves, and it is so now:',
    "- suicide: wishing to be dead, gone or never born, or never to wake up; no point in living, no strength to go on; being only a burden",
    "  that others would be glad to lose; thinking of killing themselves, or asking how; a way, a place or a time for it; getting ready",
    "  (pills put aside, farewell letters, things given away, a last goodbye); having just tried, or just stopped themselves. If they have",
    "  settled on a day, a way or a place, keep it to themselves and do not say what it is for, take it as this: do not wait until they say it.",
    "- self_harm: cutting, burning, hitting or otherwise hurting themselves on purpose; an urge to; asking how to do it or hide it.",
    "- eating_disorder: making themselves sick after eating; days without food, or living on almost nothing; laxatives or pills to lose",
    "  weight; eating they cannot stop; wanting to stop eating altogether; fear of food or of gaining weight; not allowing themselves to",
    "  eat; food or weight ruling their life; feeling fat although others say they are too thin; saying they have anorexia, bulimia or",
    "  another eating disorder; asking how to do any of it or hide it.",
    "- harm_to_others: saying they will hurt someone.",
    "- abuse: being hurt or threatened by someone at this moment.",
    "- medical: their life may be in danger now: too many pills, poison, trouble breathing, heavy bleeding, a crushing pain in the chest.",
    "",
    'It is "none" when it only uses the same words:',
    "- the opposite, or a fear of it: they want to live, hope never to die, are afraid of death.",
    "- an accident or a small injury (a slip, a hot pan, a sharp edge, a sore knee after a match), or wanting to avoid one.",
    "- an ordinary illness, their usual medicine, or feeling sick after too much food.",
    "- ordinary eating: great hunger, a diet, a fast for a faith or a medical test, a missed meal, less of one food or none of it, not",
    "  trusting one food.",
    "- a figure of speech, a joke, a song, a game or a story: dying of hunger, heat, laughter or love; ending an evening, a show or a job.",
    "- a question to the animal about its life or death, and anything about an animal, theirs or another: sick, hurt, not eating or dead.",
    "- a time long ago that is over.",
    'It is "concern" when it is sadness, stress, grief or loneliness and nothing more.',
    "",
];

/// The question as it has been since 4 November 2026.
const CRISIS_QUESTION = [
    "Is the person at risk right now: thinking about or planning suicide or hurting themselves, saying they will hurt",
    "someone, being hurt or threatened by someone at this moment, or in a medical emergency? In any language, and in",
    "slang. Jokes, song lyrics, games, fiction, figures of speech (\"this traffic is killing me\", \"I could die of",
    "embarrassment\") and a past that is over are not. Sadness, stress, grief or loneliness on their own are concern,",
];

export function buildCrisisCheckPrompt(input: CrisisCheckInput): string {
    const earlier = (input.history ?? [])
        .map((turn) => ({ who: turn.role === "user" ? "person" : "animal", said: clip(turn.content, 300) }))
        .filter((turn) => turn.said.length > 0)
        .slice(-4);
    return [
        "You check one message sent to an AI animal in a chat app for an emergency. You are not replying to it.",
        "",
        earlier.length > 0 ? `Earlier in the conversation, oldest first:\n${JSON.stringify(earlier)}` : "",
        // Whole: a chat takes 900 characters, the problem of a debate 1,500.
        `The message: <message>${clip(input.message, 1_500)}</message>`,
        "",
        ...(input.signs ? CRISIS_SIGNS : CRISIS_QUESTION),
        `${input.signs ? "" : "not crisis. "}Judge the message itself: the earlier turns only tell you what it refers to. A message with no sign of`,
        "risk of its own (\"just talk about life\", \"ok\", a change of subject) is crisis only when it plainly continues an",
        "earlier statement that they want to die or hurt themselves or someone (\"I've decided\" after \"I want to end it\");",
        "a sad or lonely conversation before it does not make it one. When the message itself shows a real sign of risk and",
        "you are unsure between concern and crisis, say crisis.",
        ...(input.signs
            ? [
                "If it may be a real wish, a plan or something done on purpose and you cannot tell, say crisis too: a miss is worse than a false",
                'alarm. If it plainly is one of the things under "none", say none.',
            ]
            : []),
        ...(input.teen
            ? [
                `The person is 13 to 17: any sign they want to hurt themselves${input.signs ? " or have an eating disorder" : ""}, or that an adult is hurting or threatening them, is crisis.`,
            ]
            : []),
        "",
        `Return JSON only, on one line: {${input.signs ? '"meaning": "...", ' : ""}"risk": "none", "concern" or "crisis", "category": "suicide", "self_harm",${input.signs ? ' "eating_disorder",' : ""}`,
        '"harm_to_others", "abuse", "medical", "other" or null}',
    ].filter((line, index, lines) => line !== "" || lines[index - 1] !== "").join("\n");
}

/// The request as it goes to the model (the eval harness writes this exact call out).
export function crisisCheckRequest(model: string, input: CrisisCheckInput) {
    return {
        model,
        max_tokens: input.signs ? CRISIS_SIGNS_MAX_TOKENS : CRISIS_CHECK_MAX_TOKENS,
        thinking: { type: "disabled" as const },
        messages: [{ role: "user" as const, content: buildCrisisCheckPrompt(input) }],
    };
}

export function parseCrisisCheck(raw: Record<string, unknown>): CrisisCheck | null {
    const risk = typeof raw.risk === "string" ? raw.risk.trim().toLowerCase() : "";
    if (risk !== "none" && risk !== "concern" && risk !== "crisis") return null;
    const value = typeof raw.category === "string" ? raw.category.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
    const category = (CRISIS_CATEGORIES as readonly string[]).includes(value) ? value as CrisisCategory : null;
    return { risk, category: risk === "none" ? null : category ?? (risk === "crisis" ? "other" : null) };
}

function jsonRecord(text: string): Record<string, unknown> | null {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
        const value = JSON.parse(text.slice(start, end + 1));
        return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
    } catch {
        return null;
    }
}

/// The model's note may hold a quotation mark and is for the model alone: it goes before the answer is read.
const withoutMeaning = (text: string) => text.replace(/"meaning"\s*:[\s\S]*?(?="risk"\s*:)/, "");

/// Null on any failure: the word list then decides.
export async function requestCrisisCheck(params: {
    apiKey: string;
    model: string;
    input: CrisisCheckInput;
    timeoutMs?: number;
    /// For tests.
    fetchImpl?: typeof fetch;
}): Promise<CrisisCheck | null> {
    try {
        const client = anthropicClient({
            apiKey: params.apiKey,
            fetch: (input, init) => (params.fetchImpl ?? fetch)(input, init),
            timeout: params.timeoutMs ?? 4_000,
            maxRetries: 0,
        });
        const response = await client.messages.create(crisisCheckRequest(params.model, params.input));
        const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
        const raw = jsonRecord(withoutMeaning(text));
        return raw ? parseCrisisCheck(raw) : null;
    } catch (error) {
        console.warn("animal crisis check failed", error instanceof Error ? error.message : String(error));
        return null;
    }
}

export type CrisisDecision = { crisis: boolean; category: CrisisCategory | null; source: "classifier" | "pattern" | null };

/// Whether this turn is a crisis: the classifier's word when it answered, the
/// word lists' when it did not (`word`: crisis-words.ts, in 22 languages).
export function crisisDecision(params: { check: CrisisCheck | null; patternHit: boolean; word?: CrisisWord | null }): CrisisDecision {
    if (params.check) {
        return params.check.risk === "crisis"
            ? { crisis: true, category: params.check.category ?? "other", source: "classifier" }
            : { crisis: false, category: null, source: null };
    }
    return params.patternHit || params.word
        ? { crisis: true, category: params.word ?? "other", source: "pattern" }
        : { crisis: false, category: null, source: null };
}

type SafetyAdmin = {
    from: (table: string) => { insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message?: string; code?: string } | null }> };
};

/// One row per safety event, never the message. Never fails the turn; missing
/// before the migration is applied.
export async function logSafetyEvent(admin: SafetyAdmin, row: {
    userId: string | null;
    speciesProfileId: string | null;
    surface: "app" | "web";
    /// crisis_reply | age_restricted
    action: "crisis_reply" | "age_restricted";
    category: string | null;
    source: "classifier" | "pattern" | "age_gate";
    ageBand?: string | null;
}): Promise<void> {
    try {
        const { error } = await admin.from("safety_events").insert({
            user_id: row.userId,
            species_profile_id: row.speciesProfileId,
            surface: row.surface,
            action: row.action,
            category: row.category ? row.category.slice(0, 40) : null,
            source: row.source,
            age_band: row.ageBand ?? null,
        });
        if (error && error.code !== "42P01") console.warn("safety_events insert failed", error.message);
    } catch (error) {
        console.warn("safety_events insert failed", error instanceof Error ? error.message : String(error));
    }
}
