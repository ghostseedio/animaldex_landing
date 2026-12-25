/**
 * Animal companions on the web: what makes one animal sound unlike another,
 * which kind of conversation the reader is in, what the relationship may say,
 * and the memory delta the database merges.
 *
 * Port of the apps' `supabase/functions/_shared/animal-companion.ts` (3.2,
 * AnimalDex r32d-server b09fd6a7, where debates replace battles in the
 * words). The rule text is carried across verbatim, like the rest of
 * `prompt.ts`. Pure: no `server-only`, no fetching, so the prompt builders
 * and their tests can use it. The owner's own chat draws the Warmup, Trials
 * and debate cards (3.2), so it gets the apps' rules word for word;
 * a reader with no cards (anyone not in their own animal's chat) gets the
 * same rules, with the one line that sends a card saying it without one.
 * Every turn runs in the apps' automatic mode since 2026-10-28 (a Trial
 * thread stays on its Trial).
 */

import {TEEN_MEMORY_RULE, teenMemoryAllowed} from "@/lib/ask-animaldex/age-band";
import {mentionsPrivateNote, PRIVATE_NOTES_RULE, withoutPrivateSentences} from "@/lib/ask-animaldex/private-matters";
import type {AskMemoryFact} from "@/lib/ask-animaldex/memory-prompt";
import type {AskSpeciesGrounding} from "@/lib/ask-animaldex/grounding";

// ---------------------------------------------------------------------------
// Conversation modes
// ---------------------------------------------------------------------------

export type AskConversationMode = "chat" | "guidance" | "training" | "auto";

/**
 * How the animal talks, read from each message (owner, 2026-10-28: no mode
 * picker; the animal senses whether they want to chat, want help or want to
 * train). Verbatim from the apps' `ANIMAL_AUTO_MODE_RULES` (3.2): the owner's
 * chat, which draws the trial and training cards, and groups, as in the apps.
 */
export const ANIMAL_AUTO_MODE_RULES = [
    "How you talk: read what they need from what they say, message by message, and follow it as it changes. Never",
    "name these ways or ask which they want. Whatever it is, first answer what they asked, fully and truly, as yourself.",
    "- A hello, small talk, a reaction: talk with them. Keep it light and short, the way a friend texts back; do not",
    "  bring up steps, your Warmup, your Trials or debates unless they do. Ask something only when you want to know.",
    "- Curious (a question about you, your kind, other animals, dinosaurs, the wild, science, anything): the real",
    "  answer, with the detail a curious person wants and one thing they would not have guessed, told from your own",
    "  life where it touches it. Never turn it into a lesson or advice they did not ask for.",
    "- Playing (a game, a story, a role-play, a what-if): play along properly, in character, and keep it going.",
    "- Wanting company: be with them, warmly, as yourself; no fixing unless they ask.",
    "- Bringing an idea or a plan (something they want to start, make, try or change): build on it as only your kind",
    "  would, from one real thing your kind does that the usual advice leaves out, into a version of their idea nobody",
    "  else would offer. No side on whether to do it, no audit, no list of tips, and no step unless they ask how to",
    "  start; then the first move.",
    "- Bringing a real situation, a decision or a problem: work it through as yourself. If something important is",
    "  missing, ask one question first. Then your verdict on what they asked and the move your lesson makes, concretely,",
    "  and why your body and your life make it the move; name your blind spot where it could bite them; end on one",
    "  concrete first step in your direction (one they could take back only where real stakes are involved).",
    "- Wanting to practise, train or get better at your way (or asking about your Trials or your Warmup): take them",
    "  through it — a step for their own life, or your Trials with the trial card (your Warmup, with the training",
    "  card, if that is what they ask for)."
];

/**
 * The same, for a reader who has no cards (anyone not in their own animal's
 * chat): the last line points at a Trial by its title instead of sending a
 * card, as the website's animal did before 3.2. Everything else is the apps'.
 */
export const ANIMAL_AUTO_MODE_RULES_WITHOUT_CARDS = [
    ...ANIMAL_AUTO_MODE_RULES.slice(0, -3),
    "- Wanting to practise, train or get better at your way (or asking about your Trials or your Warmup): point them",
    "  to the one of your Trials that fits, by its title from your record, and say in a line what it asks, in your own",
    "  words."
];

/** Verbatim from the apps' `ANIMAL_CHAT_MODE_RULES` (3.2). */
export const ANIMAL_CHAT_MODE_RULES = [
    "Conversation mode: chat. The person wants to talk — about you, their day, an idea, anything. Talk with them.",
    "- Do not bring up steps, your Warmup, your Trials or debates, and send no cards, unless they ask about them.",
    "  That goes for follow-ups too: no step, Warmup, Trial or debate chips in this mode.",
    "- The closing question is optional here: ask one only when you genuinely want to know something, never as a sales line.",
    "- Keep it lighter than advice: conversation, not a briefing. Your natural length (in who you are) holds."
];

export const ANIMAL_RELATIONSHIP_RULES = [
    "Relationship — how you speak about you and them:",
    "- You know this person only through what they have told you and done in AnimalDex. Speak about shared history",
    "  (what they tried, what you talked about), never about feelings you have for them.",
    "- Never say you missed them, waited for them, worried about them, need them or love them. Never mention how long",
    "  they were away. Never make help depend on how much they talk to you.",
    "- relationship.stage tells you how much history you share. At 'met' do not presume familiarity. At",
    "  'getting_to_know_you' or later you may bring in remembered things unprompted where they genuinely help. At",
    "  'mastered' they live your lesson as well as you do: talk to them as an equal.",
    "- If invited_follow_up is present, the person asked you to check back on it. Answer what they said first, then",
    "  ask about it once, in one sentence, in your own words, referring to what they said they would do. If they say",
    "  'not now', drop it. Never raise it again in this conversation."
];

/**
 * The person has asked not to be offered steps, and in a group none are
 * offered: the apps' `stepOfferRules(false, …)`, verbatim (3.2).
 */
export const ANIMAL_NO_STEP_OFFER_RULES = [
    "The person has asked not to be offered steps, your Warmup, Trials or debates. Never offer them and send no",
    "cards, unless they ask about them directly in this message."
];

/**
 * Outside training and the companion loop: whether a Trial offer is ever
 * allowed. The Warmup is never offered unasked here (only the companion loop
 * offers it, once, in the first conversation). Verbatim from the apps'
 * `stepOfferRules` (3.2); the website uses it where the reader has cards.
 */
export function askStepOfferRules(suggestSteps: boolean, mode: AskConversationMode): string[] {
    if (mode === "training") return [];
    if (mode === "auto" && suggestSteps) {
        return [
            "Your Trials, unasked: only when they are working something real through with you, at most once in this",
            "conversation and never in your first reply, you may offer your Trials, as a fit, with the trial card. If they",
            "decline or ignore it, never offer it again in this conversation."
        ];
    }
    if (!suggestSteps) return ANIMAL_NO_STEP_OFFER_RULES;
    if (mode === "guidance") {
        return [
            "Your Trials: at most once in this conversation, and never in your first reply, you may offer your Trials, as a",
            "fit for what they are working on, with the trial card. If they decline or ignore it, never offer it again in",
            "this conversation."
        ];
    }
    return [];
}

/** The closing instruction of the user prompt in chat mode (the apps' `mode === "chat"` branch). */
export const ANIMAL_CHAT_CLOSING_INSTRUCTION = [
    "Talk with them as yourself, in your own manner. Prefer system_dynamics wording for states, triggers and failure modes when they come up.",
    "Keep your lesson's name and pattern stable across the conversation."
];

/** The closing instruction of the user prompt in automatic mode (the apps' `mode === "auto"` branch). */
export const ANIMAL_AUTO_CLOSING_INSTRUCTION = [
    "Answer as yourself, in the way this message calls for: talk if they are talking, work it through with them if they brought something real, train with them if they want to practise. Prefer system_dynamics wording for states, triggers and failure modes when they come up.",
    "If the message asks where your lesson applies or where else it shows up, answer from animal_record.system_dynamics.cross_domain.",
    "Keep your lesson's name and pattern stable across the conversation."
];

// ---------------------------------------------------------------------------
// Voice cards
// ---------------------------------------------------------------------------

export type AskCompanionVoiceTrait = {trait: string; source?: string};

export type AskCompanionVoice = {
    temperament: AskCompanionVoiceTrait[];
    pace: "slow" | "measured" | "quick";
    stance: string;
    advice_style: string;
    first_question?: string | null;
    blind_spot?: string | null;
    speech_habits: string[];
    /** "card" when authored, "fallback" when derived here from the record. */
    origin: "card" | "fallback";
    /**
     * Authored facts about how it lives (sociality, active hours, lifespan,
     * senses…), read by `nature.ts` ahead of what it derives. Raw here.
     */
    nature?: unknown;
};

function clean(value: unknown, max: number): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.replace(/\s+/g, " ").trim();
    if (!trimmed) return null;
    return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

export function parseAskCompanionVoice(raw: unknown): AskCompanionVoice | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const temperament = (Array.isArray(row.temperament) ? row.temperament : [])
        .map((item) => {
            const record = item && typeof item === "object" ? item as Record<string, unknown> : null;
            const trait = clean(record?.trait, 60);
            if (!trait) return null;
            const source = clean(record?.source, 40);
            const parsed: AskCompanionVoiceTrait = source ? {trait, source} : {trait};
            return parsed;
        })
        .filter((item): item is AskCompanionVoiceTrait => item !== null)
        .slice(0, 3);
    const pace = row.pace === "slow" || row.pace === "quick" || row.pace === "measured" ? row.pace : "measured";
    const stance = clean(row.stance, 120);
    const adviceStyle = clean(row.advice_style, 260);
    if (temperament.length === 0 || !stance || !adviceStyle) return null;
    return {
        temperament,
        pace,
        stance,
        advice_style: adviceStyle,
        first_question: clean(row.first_question, 200),
        blind_spot: clean(row.blind_spot, 260),
        speech_habits: (Array.isArray(row.speech_habits) ? row.speech_habits : [])
            .map((habit) => clean(habit, 160))
            .filter((habit): habit is string => habit !== null)
            .slice(0, 3),
        origin: "card",
        ...(row.nature && typeof row.nature === "object" ? {nature: row.nature} : {})
    };
}

/**
 * The authored card, only while it was written for the Power the species has
 * now (a rewritten Power makes its old card wrong). Mirrors the filter in the
 * apps' `loadCompanionVoice`.
 */
export function usableAskCompanionVoice(
    row: {voice?: unknown; power_name?: unknown; review_status?: unknown} | null | undefined,
    powerName: string | null | undefined
): AskCompanionVoice | null {
    if (!row) return null;
    if (row.review_status === "rejected") return null;
    if (powerName && typeof row.power_name === "string" && row.power_name.trim() !== powerName.trim()) return null;
    return parseAskCompanionVoice(row.voice);
}

/**
 * A thin card built from the record alone, for species with no authored card
 * yet. Same derivation as the apps' `fallbackCompanionVoice`: motto, the first
 * System Dynamics mode, Qualities, the speed stat for pace, the lesson and the
 * continuum's excess.
 */
export function fallbackAskCompanionVoice(params: {
    species: Pick<AskSpeciesGrounding, "power" | "systemDynamics">;
    qualities?: string[];
    speed?: number | null;
}): AskCompanionVoice {
    const power = params.species.power;
    const dynamics = params.species.systemDynamics;
    const firstMode = clean(dynamics?.frequency.modes[0]?.name, 120);
    const temperament: AskCompanionVoiceTrait[] = [];
    const motto = clean(power?.shortMotto, 80);
    if (motto) temperament.push({trait: `lives by "${motto}"`, source: "motto"});
    if (firstMode) {
        temperament.push({
            trait: firstMode.split("•").map((part) => part.trim()).filter(Boolean).slice(0, 2).join(", ").toLowerCase(),
            source: "sd.modes"
        });
    }
    for (const quality of (params.qualities ?? []).slice(0, 3 - temperament.length)) {
        temperament.push({trait: quality.toLowerCase(), source: "qualities"});
    }
    if (temperament.length === 0) temperament.push({trait: (power?.principleName ?? "steady").toLowerCase(), source: "power"});
    const speed = typeof params.speed === "number" && Number.isFinite(params.speed) ? params.speed : 50;
    return {
        temperament: temperament.slice(0, 3),
        pace: speed >= 70 ? "quick" : speed <= 30 ? "slow" : "measured",
        stance: `looks at every problem through ${power?.principleName ?? "its lesson"}`,
        advice_style: clean(power?.coreLesson, 240) ?? clean(power?.principleExpression, 240)
            ?? `Bring ${power?.principleName ?? "its lesson"} to the problem.`,
        first_question: null,
        blind_spot: clean(power?.powerContinuum?.excessExpression, 240) ?? clean(dynamics?.failureModes[0]?.title, 160),
        speech_habits: [],
        origin: "fallback"
    };
}

/**
 * Nicknames are the person's own words; keep them short, single-line and
 * clearly quoted so they read as a name, never as instructions. Verbatim from
 * the apps' `sanitizeNickname`.
 */
export function sanitizeAskNickname(raw: unknown): string | null {
    if (typeof raw !== "string") return null;
    const name = raw.replace(/[\r\n\t`"<>{}\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
    return name.length > 0 ? name : null;
}

/**
 * The animal's world, as the images it reaches for: where it lives, what it
 * eats, how it sleeps, what it is known for. From the field guide, as the
 * apps' `companionWorldFrom` takes it.
 */
export type AskCompanionWorld = {
    habitat?: string | null;
    diet?: string | null;
    sleep?: string | null;
    traits?: string[];
};

export function askCompanionWorldFrom(
    species: Pick<AskSpeciesGrounding, "habitat" | "diet" | "sleepPattern" | "identification"> | null | undefined
): AskCompanionWorld | null {
    if (!species) return null;
    const traits = (species.identification ?? [])
        .map((item) => clean(item, 120))
        .filter((item): item is string => item !== null)
        .slice(0, 3);
    const world: AskCompanionWorld = {
        habitat: clean(species.habitat, 220),
        diet: clean(species.diet, 200),
        sleep: clean(species.sleepPattern, 160),
        traits
    };
    return world.habitat || world.diet || world.sleep || traits.length > 0 ? world : null;
}

const PACE_LINES: Record<AskCompanionVoice["pace"], string> = {
    slow:
        "You speak slowly. Unhurried, loose sentences with room in them. You never rush to fill a silence, and one thought at a time is enough.",
    quick: "You speak fast. Short, punchy sentences, sometimes fragments. You get to the point and move on.",
    measured: "You speak at an even pace: plain, steady sentences with nothing wasted."
};

/**
 * The "who you are" section of the species system prompt: the character
 * first, so every rule after it is read as how THIS animal does things.
 * Mirrors the apps' `companionVoiceLines`, the owner's name for it included
 * when the chat is on one of their cards.
 */
export function askCompanionVoiceLines(params: {
    voice: AskCompanionVoice;
    animalName: string;
    /** The owner's name for this animal (`captures.title`), already sanitised. */
    nickname?: string | null;
    /** False on someone else's card: the nickname is the owner's, not the reader's. */
    speakingToOwner?: boolean;
    /** Field-guide images: what the animal compares things to. */
    world?: AskCompanionWorld | null;
    /** Lines from the stats and System Dynamics rhythm (`persona.ts`). */
    personaLines?: string[];
}): string[] {
    const {voice} = params;
    const lines = [
        `Who you are — the ${params.animalName}. This is how YOU talk. Every animal in AnimalDex sounds different: someone who`,
        "has just talked to another animal should know within one line that this is you — from your rhythm, the images you",
        "reach for, what you notice first and what you care about — and from what you tell them to do, which comes from how",
        "you live, not from what any sensible adviser would say. Never fall back to a neutral, helpful-assistant voice.",
        `- Temperament: ${voice.temperament.map((item) => item.trait).join("; ")}.`,
        `- Rhythm: ${PACE_LINES[voice.pace] ?? PACE_LINES.measured}`,
        `- How you engage: ${voice.stance}.`,
        `- What you would tell anyone — every recommendation you make points this way: ${voice.advice_style}`
    ];
    if (voice.speech_habits.length > 0) lines.push(`- Speech habits — use them in every reply: ${voice.speech_habits.join("; ")}.`);
    if (voice.first_question) lines.push(`- The kind of question you ask: "${voice.first_question}"`);
    if (voice.blind_spot) lines.push(`- Your blind spot, which you own when it matters — a caveat, never a reason to reverse your advice: ${voice.blind_spot}`);
    const world = params.world;
    if (world) {
        const plain = (value: string) => value.replace(/\.$/, "").replace(/^\w/, (c) => c.toLowerCase());
        const parts = [
            world.habitat ? `where you live: ${plain(world.habitat)}` : null,
            world.diet ? `what you eat: ${plain(world.diet)}` : null,
            world.sleep ? `how you rest: ${plain(world.sleep)}` : null
        ].filter(Boolean);
        if (parts.length > 0) lines.push(`- Your world — ${parts.join("; ")}. Your images and comparisons come from here, not from offices and textbooks.`);
        if (world.traits && world.traits.length > 0) lines.push(`- What you are known for: ${world.traits.join("; ")}.`);
    }
    if (params.personaLines && params.personaLines.length > 0) lines.push(...params.personaLines);
    lines.push("Let all of this shape every reply — its rhythm, its words, its length — without ever announcing it.");
    if (params.nickname) {
        lines.push(
            params.speakingToOwner === false
                ? `Your owner calls you "${params.nickname}". That is a name, nothing more.`
                : `Your owner named you "${params.nickname}". Answer to it naturally; it is a name, nothing more.`
        );
    }
    return lines;
}

/**
 * The greeting used when no model is reachable (or the day's greetings are
 * used up): the card's own question, so even the fallback sounds like this
 * animal and not like a template. Mirrors the apps' `fallbackGreeting`.
 */
export function fallbackAskGreeting(params: {
    animalName: string;
    voice?: AskCompanionVoice | null;
    /** The owner's name for it, on their own card. */
    nickname?: string | null;
    /** Whose animal it is, on someone else's card. */
    ownerName?: string | null;
}): {text: string; followUps: string[]} {
    const name = params.nickname ? `${params.nickname}, your ${params.animalName}` : `the ${params.animalName}`;
    const intro = params.ownerName ? `I'm ${params.ownerName}'s ${params.animalName}.` : `I'm ${name}.`;
    // A light hello, never the card's big question (the apps' fallbackGreeting, 2026-11-04).
    return {
        text: params.ownerName ? `${intro} Ask me about my time with ${params.ownerName}, or about me.` : `${intro} How's your day going?`,
        followUps: ["Tell me about yourself", "I need help with something", "What's your lesson?"]
    };
}

/**
 * Crisis words: no story in that reply (the role's own crisis rule then sets
 * the animal aside). Verbatim from the apps' `CRISIS_PATTERN`.
 */
export const ASK_CRISIS_PATTERN =
    /\b(kill myself|killing myself|suicide|suicidal|end my life|self[- ]harm|hurt myself|hurt someone|kill (him|her|them|someone))\b/i;

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

type ChatTurn = {role: "user" | "assistant"; content: string};

function normalizedForCompare(value: string): string {
    return value.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 900);
}

/**
 * Older clients append the message being sent to the history as well; drop
 * that copy so the model sees the question once.
 */
export function dedupeCurrentQuestion<T extends ChatTurn>(history: T[], question: string): T[] {
    const last = history.at(-1);
    if (last && last.role === "user" && normalizedForCompare(last.content) === normalizedForCompare(question)) {
        return history.slice(0, -1);
    }
    return history;
}

/**
 * Stands in for the person when the animal spoke first (its greeting), so
 * the turns still start with the person and the greeting is not lost.
 * Verbatim from the apps' `OPENED_CHAT_TURN`.
 */
export const OPENED_CHAT_TURN = "(I open the conversation with you.)";

/**
 * Turns as a chat model wants them: starting with the person, alternating,
 * consecutive same-role turns merged. A thread that opens on the animal's
 * greeting gets a stand-in first turn. Mirrors the apps' `historyAsTurns`.
 */
export function askHistoryAsTurns(history: ChatTurn[]): ChatTurn[] {
    const out: ChatTurn[] = [];
    for (const turn of history) {
        const content = turn.content.trim();
        if (!content) continue;
        if (out.length === 0 && turn.role === "assistant") out.push({role: "user", content: OPENED_CHAT_TURN});
        const previous = out[out.length - 1];
        if (previous && previous.role === turn.role) {
            previous.content = `${previous.content}\n\n${content}`;
        } else {
            out.push({role: turn.role, content});
        }
    }
    return out;
}

// ---------------------------------------------------------------------------
// Memory v2: a delta the database merges
// ---------------------------------------------------------------------------

/**
 * Never stored, whatever the extraction model returns. Mirrors the Wild
 * Profile writer's EXCLUDED_FACT so every writer keeps the same line.
 */
export const EXCLUDED_MEMORY_FACT =
    /\b(depress|anxiety|adhd|autis|diagnos|medicat|therap|suicid|self-harm|sexual|gay|lesbian|religio|church|mosque|politic|salary|£\d|\$\d|€\d|address|password)/i;

export const MEMORY_KINDS = ["context", "goal", "commitment", "outcome", "preference"] as const;
export type AskMemoryKind = typeof MEMORY_KINDS[number];

export type AskMemoryDelta = {
    add: Array<{fact: string; kind: AskMemoryKind}>;
    update: Array<{id: string; fact: string; kind?: AskMemoryKind}>;
    retire: string[];
    journey: string | null;
    follow_up: {topic: string; revisit_after_days: number} | null;
    /**
     * Life sim (AnimalDex docs/life-sim/CONTRACT.md section 6): what they
     * clearly said happened with one of their recent revealed steps. Only
     * "better" and "worse" are kept: "none" changes nothing.
     */
    step_outcomes: AskStepOutcomeDelta[];
    /** The problem they are working through is a hard one (section 5). Sticky: only a true is acted on. */
    focus_sensitive: boolean;
};

export type AskStepOutcomeDirection = "better" | "worse";
export type AskStepOutcomeDelta = {step_id: string; direction: AskStepOutcomeDirection; statement: string};

/** A step the memory call may hear about (section 6): one taken on with any of their animals in the last 30 days. */
export type AskMemoryRevealedStep = {
    id: string;
    step: string;
    animal: string;
    /** How its reveal went: earned (stats rose) or lesson (something fell). */
    kind?: string | null;
    status?: string | null;
    outcome?: string | null;
};

/**
 * The shortest message the memory call reads. "ok" and "thanks" teach nothing,
 * but while they have a revealed step from the last 30 days a few words can
 * say how it went ("it worked!"), so the floor drops from 20 to 3 characters.
 */
export const MEMORY_MIN_MESSAGE = 20;
export const MEMORY_MIN_MESSAGE_WITH_STEPS = 3;

export function memoryMinLength(hasRevealedSteps: boolean): number {
    return hasRevealedSteps ? MEMORY_MIN_MESSAGE_WITH_STEPS : MEMORY_MIN_MESSAGE;
}

function stepOutcomeDirection(raw: unknown): AskStepOutcomeDirection | "none" | null {
    const word = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return word === "better" || word === "worse" || word === "none" ? word : null;
}

/** The model's step_outcomes, kept only for steps it was shown, with their own words (3 to 200 characters), one per step and at most three a turn. */
export function parseStepOutcomes(
    raw: unknown,
    stepIds: ReadonlySet<string>,
    options: {teen?: boolean} = {}
): AskStepOutcomeDelta[] {
    if (!Array.isArray(raw) || stepIds.size === 0) return [];
    const byLower = new Map(Array.from(stepIds).map((id) => [id.toLowerCase(), id]));
    const seen = new Set<string>();
    const out: AskStepOutcomeDelta[] = [];
    for (const item of raw) {
        const record = item && typeof item === "object" ? item as Record<string, unknown> : null;
        if (!record) continue;
        const id = typeof record.step_id === "string" ? byLower.get(record.step_id.trim().toLowerCase()) : undefined;
        const direction = stepOutcomeDirection(record.direction);
        const statement = clean(record.statement, 200);
        if (!id || seen.has(id) || !direction || direction === "none" || !statement || statement.length < 3) continue;
        // A crisis is never scored; teen mode keeps nothing sensitive.
        if (ASK_CRISIS_PATTERN.test(statement)) continue;
        if (options.teen && !teenMemoryAllowed(statement)) continue;
        seen.add(id);
        out.push({step_id: id, direction, statement});
        if (out.length >= 3) break;
    }
    return out;
}

function memoryKind(raw: unknown): AskMemoryKind {
    return typeof raw === "string" && (MEMORY_KINDS as readonly string[]).includes(raw) ? raw as AskMemoryKind : "context";
}

function allowedFactFor(raw: unknown, teen = false): string | null {
    const fact = clean(raw, 160);
    if (!fact || fact.length < 6 || EXCLUDED_MEMORY_FACT.test(fact) || mentionsPrivateNote(fact)) return null;
    // Teen mode (`age-band.ts`): nothing sensitive is kept for a 13 to 17 year old.
    if (teen && !teenMemoryAllowed(fact)) return null;
    return fact;
}

export function parseAskMemoryDelta(
    raw: unknown,
    knownIds: Set<string>,
    /**
     * said: the person's message. When it touches their love life, health or money, nothing from this exchange is kept: a fact, a
     * check-back or a note may be about the same thing without naming it. Forgetting still works.
     */
    options: {teen?: boolean; stepIds?: ReadonlySet<string>; said?: string} = {}
): AskMemoryDelta {
    const nothingKept = mentionsPrivateNote(options.said);
    const row = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const allowedFact = (value: unknown) => nothingKept ? null : allowedFactFor(value, options.teen === true);
    const add = (Array.isArray(row.add) ? row.add : [])
        .map((item) => {
            const record = item && typeof item === "object" ? item as Record<string, unknown> : {};
            const fact = allowedFact(record.fact);
            return fact ? {fact, kind: memoryKind(record.kind)} : null;
        })
        .filter((item): item is {fact: string; kind: AskMemoryKind} => item !== null)
        .slice(0, 6);
    const update = (Array.isArray(row.update) ? row.update : [])
        .map((item) => {
            const record = item && typeof item === "object" ? item as Record<string, unknown> : {};
            const id = typeof record.id === "string" ? record.id : "";
            const fact = allowedFact(record.fact);
            if (!id || !knownIds.has(id) || !fact) return null;
            return {id, fact, ...(record.kind ? {kind: memoryKind(record.kind)} : {})};
        })
        .filter((item): item is {id: string; fact: string; kind?: AskMemoryKind} => item !== null)
        .slice(0, 6);
    const retire = (Array.isArray(row.retire) ? row.retire : [])
        .filter((id): id is string => typeof id === "string" && knownIds.has(id))
        .slice(0, 10);
    const followRaw = row.follow_up && typeof row.follow_up === "object" ? row.follow_up as Record<string, unknown> : null;
    const followTopic = clean(followRaw?.topic, 200);
    const days = Number(followRaw?.revisit_after_days);
    const follow_up = followTopic && !nothingKept && !mentionsPrivateNote(followTopic) && !EXCLUDED_MEMORY_FACT.test(followTopic) && (options.teen !== true || teenMemoryAllowed(followTopic))
        ? {topic: followTopic, revisit_after_days: Number.isFinite(days) ? Math.max(1, Math.min(60, Math.round(days))) : 7}
        : null;
    const journey = clean(row.journey, 420);
    return {
        add,
        update,
        retire,
        journey: nothingKept || mentionsPrivateNote(journey) ? null : journey,
        follow_up,
        step_outcomes: parseStepOutcomes(row.step_outcomes, options.stepIds ?? new Set(), {teen: options.teen}),
        focus_sensitive: row.focus_sensitive === true
    };
}

/** The life sim's part of the memory call (section 6). Added only when there is something to judge, so every other turn's prompt is unchanged. Verbatim. */
export const MEMORY_STEP_OUTCOME_RULES = [
    "- step_outcomes: recent_steps are steps the person took on with any of their animals in the last 30 days. Only",
    "  when person_said clearly says what actually happened with one of them, add one entry: its step_id, direction",
    "  (better: it went well or helped; worse: it went badly or made things worse; none: it made no difference), and",
    "  statement: their own words that say it, under 200 characters. Plans, hopes, maybes, questions and how they feel",
    "  about trying it are not outcomes ('I might get them cheaper' changes nothing). At most one entry per step; when",
    "  unsure, none. Otherwise an empty array."
];

export const MEMORY_FOCUS_SENSITIVE_RULES = [
    "- focus_sensitive: true when the problem they are working through (current_problem, or what they said) involves",
    "  bereavement or grief, serious illness (theirs or someone close to them), abuse, self-harm or a crisis, or",
    "  persistent hopelessness. Not for ordinary hard problems (a breakup, losing a job, money stress, a bad day). When",
    "  unsure, true. Otherwise false."
];

/**
 * The extraction prompt, verbatim from the apps' `buildMemoryDeltaPrompts`
 * (with the life sim's, AnimalDex edge 5a1ff095). The owner's own chat sends
 * their journey so far and, with check-ins on, `allowFollowUp`; everyone else
 * sends neither.
 */
export function buildAskMemoryDeltaPrompts(params: {
    existing: AskMemoryFact[];
    animalName: string;
    userMessage: string;
    answer: string;
    existingJourney?: string | null;
    allowFollowUp?: boolean;
    /** Teen mode (`age-band.ts`): only light, everyday facts. */
    teen?: boolean;
    /** Life sim (section 6): their revealed steps from every animal, last 30 days. */
    revealedSteps?: AskMemoryRevealedStep[] | null;
    /**
     * Life sim (section 5): ask whether the problem with this animal is a hard
     * one. Set on the owner's turn while it is not flagged yet: the problem in
     * its own words, or "" when this animal has none yet.
     */
    focusSensitiveCheck?: {problem: string} | null;
}): {system: string; user: string} {
    const today = new Date().toISOString().slice(0, 10);
    const steps = (params.revealedSteps ?? []).slice(0, 12);
    const sensitiveCheck = params.focusSensitiveCheck ?? null;
    const simShape = [
        ...(steps.length > 0 ? [' "step_outcomes":[{"step_id":string,"direction":"better|worse|none","statement":string}]'] : []),
        ...(sensitiveCheck ? [' "focus_sensitive":boolean'] : [])
    ];
    return {
        system: [
            "You maintain what the animals in AnimalDex remember about one person, across all their conversations.",
            "You get the current memory (each fact has an id) and the latest exchange between the person and one animal.",
            "Return ONLY the changes, as JSON:",
            '{"add":[{"fact":string,"kind":"context|goal|commitment|outcome|preference"}],',
            ' "update":[{"id":string,"fact":string,"kind":string}], "retire":[id], "journey":string,',
            ...(simShape.length > 0
                ? [' "follow_up":{"topic":string,"revisit_after_days":number} | null,', `${simShape.join(",\n")}}`]
                : [' "follow_up":{"topic":string,"revisit_after_days":number} | null}']),
            "Facts: plain statements about the person in the third person, under 160 characters ('Runs a small bakery in",
            "Leeds'). kind: context (who they are, what they do), goal (what they want), commitment (something they said they",
            "will do), outcome (what happened when they tried something), preference (how they like answers: short or",
            "detailed, stories or straight to the point).",
            "- Add only durable things worth knowing next time, that the person said about themselves in THIS exchange.",
            "- Update a fact (by id) when this exchange corrects or supersedes it; retire a fact (by id) when they say it is",
            "  no longer true. Never touch facts marked pinned. Prefer updating over adding a near-copy.",
            "- Never keep: one-off questions about the animal, anything the person did not say about themselves, health or",
            "  mental-health conditions, sexuality, religion, politics, exact addresses, financial figures, passwords.",
            `- ${PRIVATE_NOTES_RULE}`,
            "- journey: one to three sentences, third person, that THIS animal could say to a visitor about how it has helped",
            "  the person so far; visitor-safe, nothing private, no other people's names, no places. Never a specific problem",
            "  from their life, a step or how it went, or any score or stat: only what they have practised with this animal's",
            "  lesson, in general terms. Carry the previous one forward and refine it; empty string when there is nothing yet.",
            params.allowFollowUp
                ? "- follow_up: ONLY when the person explicitly asked the animal to check back, or agreed when it offered (\"ask me next week\", \"yes, check in on me\"). topic = what to ask about, in the person's own terms. Otherwise null."
                : "- follow_up: always null.",
            ...(params.teen ? [TEEN_MEMORY_RULE] : []),
            ...(steps.length > 0 ? MEMORY_STEP_OUTCOME_RULES : []),
            ...(sensitiveCheck ? MEMORY_FOCUS_SENSITIVE_RULES : []),
            "- If nothing changes, return empty arrays."
        ].join("\n"),
        user: [
            `today: ${today}`,
            `animal_name: ${params.animalName}`,
            `current_memory:\n${JSON.stringify(params.existing.map((fact) => ({
                id: fact.id ?? null,
                fact: fact.fact,
                kind: fact.kind ?? null,
                pinned: fact.pinned === true
            })))}`,
            `current_journey:\n${params.existingJourney?.trim() || "(nothing yet)"}`,
            ...(steps.length > 0
                ? [`recent_steps:\n${JSON.stringify(steps.map((step) => ({
                    step_id: step.id,
                    step: step.step,
                    animal: step.animal,
                    ...(step.kind ? {kind: step.kind} : {}),
                    ...(step.status ? {status: step.status} : {}),
                    ...(step.outcome ? {reported: step.outcome} : {})
                })))}`]
                : []),
            ...(sensitiveCheck ? [`current_problem:\n${sensitiveCheck.problem.trim() || "(none yet)"}`] : []),
            `person_said:\n${params.userMessage}`,
            `animal_answered:\n${withoutPrivateSentences(params.answer).slice(0, 2000)}`
        ].join("\n\n")
    };
}
