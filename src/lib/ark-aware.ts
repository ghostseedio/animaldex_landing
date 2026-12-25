/**
 * ARK-AWARE on the web (the apps' lane ARK-AWARE, owner-approved 2026-12-19; client contract ~/AnimalDex-work/ark-aware/SPEC.md; web = iOS 1:1).
 *
 * The person's own Ark animal notices its surroundings and speaks up when it matters. While the person is present with it (the Ark focused
 * on it, guide mode, a voice call, its chat open and foregrounded) the client asks the server's `ark-aware` function for a line every
 * 20-45 s (never faster than every 15 s); the server decides everything (what is worth saying, the daily caps, the words, the chips). This
 * file is the contract's pure side, nothing else: what is sent, what comes back and is kept, when to ask next, which chips do what, and the
 * `done.aware` chips under a chat reply (the animals the person points at, a counter-offer). No UI, no network, no React.
 */

/** The look's presence modes (SPEC section 1). */
export type AwareMode = "viewing" | "guiding" | "voice" | "chatting";

/** Which of the places the person can be present with their own animal are true now. */
export type AwareSources = {
    /** The Ark scene is on screen, focused on (or following) their own animal. */
    viewing: boolean;
    /** Guide mode on that animal. */
    guiding: boolean;
    /** A voice call or voice/dictation mode in that animal's own chat. */
    voice: boolean;
    /** That animal's own chat is open and foregrounded. */
    chatting: boolean;
};

/** The mode told to the server: the most specific place first (guiding, then a call, then the chat, then the scene). Null: not present. */
export function awareModeOf(sources: AwareSources): AwareMode | null {
    if (sources.guiding) return "guiding";
    if (sources.voice) return "voice";
    if (sources.chatting) return "chatting";
    if (sources.viewing) return "viewing";
    return null;
}

/** The first look is at once when presence starts; after that the server's `next_s`, held to this range (SPEC: 20-45 s, never under 15). */
export const AWARE_MIN_GAP_S = 15;
export const AWARE_MAX_GAP_S = 60;
export const AWARE_DEFAULT_GAP_S = 30;

/** Milliseconds to the next look. */
export function awareNextDelayMs(nextS: unknown): number {
    const value = typeof nextS === "number" && Number.isFinite(nextS) ? nextS : AWARE_DEFAULT_GAP_S;
    return Math.round(Math.min(AWARE_MAX_GAP_S, Math.max(AWARE_MIN_GAP_S, value)) * 1000);
}

/**
 * Whether a look may go now: present, the page showing, and not sooner than the minimum gap after the last one. `lastAt` null: none yet
 * (a look right when presence starts).
 */
export function awareMayLook(input: {mode: AwareMode | null; visible: boolean; lastAt: number | null; now: number; stopped: boolean}): boolean {
    if (!input.mode || !input.visible || input.stopped) return false;
    return input.lastAt === null || input.now - input.lastAt >= AWARE_MIN_GAP_S * 1000;
}

// ---------------------------------------------------------------------------------------------------------------- the request

export type AwareGuide = {
    mode?: "live" | "practice" | "escape";
    moving?: "still" | "walk" | "run";
    toward?: {animal_id: string};
    terrain?: "deep_water" | "out_of_habitat";
    young_dist_m?: number;
    lesson?: boolean;
    since_s?: number;
};

export type AwarePresence = {mode: AwareMode; typing: boolean; speaking: boolean; since_input_s: number};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isAwareId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** `{"action":"look",...}`: the guide object only while guiding and only with fields the scene could read. */
export function awareLookBody(input: {captureId: string; presence: AwarePresence; guide?: AwareGuide | null}): Record<string, unknown> {
    const guide = input.guide && input.presence.mode === "guiding" ? cleanGuide(input.guide) : null;
    return {
        action: "look",
        capture_id: input.captureId,
        presence: {
            mode: input.presence.mode,
            typing: input.presence.typing,
            speaking: input.presence.speaking,
            since_input_s: Math.max(0, Math.round(input.presence.since_input_s))
        },
        ...(guide ? {guide} : {})
    };
}

function cleanGuide(guide: AwareGuide): AwareGuide | null {
    const out: AwareGuide = {};
    if (guide.mode === "live" || guide.mode === "practice" || guide.mode === "escape") out.mode = guide.mode;
    if (guide.moving === "still" || guide.moving === "walk" || guide.moving === "run") out.moving = guide.moving;
    if (guide.toward && isAwareId(guide.toward.animal_id)) out.toward = {animal_id: guide.toward.animal_id.toLowerCase()};
    if (guide.terrain === "deep_water" || guide.terrain === "out_of_habitat") out.terrain = guide.terrain;
    if (typeof guide.young_dist_m === "number" && Number.isFinite(guide.young_dist_m) && guide.young_dist_m >= 0) out.young_dist_m = Math.round(guide.young_dist_m);
    if (guide.lesson === true) out.lesson = true;
    if (typeof guide.since_s === "number" && Number.isFinite(guide.since_s) && guide.since_s >= 0) out.since_s = Math.round(guide.since_s);
    return Object.keys(out).length > 0 ? out : null;
}

// ---------------------------------------------------------------------------------------------------------------- the line

/** One chip, as the server sent it (the words are already in the person's language). */
export type AwareChip =
    // (AWARE-FIX: `orderAct`, a send chip that is an order: its act goes with the words as `order_act`, so the chat takes the order path.)
    | {id: string; label: string; kind: "send"; send: string; tappedAnimalId?: string; orderAct?: string}
    | {id: string; label: string; kind: "client"; action: "slow" | "turn_back" | "guide_to"; tappedAnimalId?: string}
    // (AWARE-FIX: "You've got this" on an open peril: `ark_peril_support_v1(capture, perilK)`.)
    | {id: string; label: string; kind: "support"; perilK: number}
    | {id: string; label: string; kind: "insist"; about: string}
    | {id: string; label: string; kind: "lesson"; lesson: "warmup" | "step" | "trial"; speciesProfileId?: string; stepId?: string}
    | {id: string; label: string; kind: "skip"};

export type AwareLessonKind = "warmup" | "step" | "trial";

/** The words a Warmup by voice says around the questions (`quiz_words`; `{1}` = XP). */
export type AwareQuizWords = {right: string; wrong: string; done: string; again: string};

export type AwareLine = {
    id: string;
    topic: string;
    kind: "need" | "danger" | "injury" | "event" | "guide" | "lesson";
    text: string;
    /** A bigger moment: a gentle haptic on phones, nothing else. */
    big: boolean;
    /** Speak it in the animal's own voice (when in voice mode / a call). */
    speak: boolean;
    insist?: string;
    chips: AwareChip[];
    lesson?: {kind: AwareLessonKind; speciesProfileId?: string; stepId?: string};
    quizWords?: AwareQuizWords;
    /** AWARE-FIX: an open peril's decision window: the countdown, then its own choice (`after`, said when nobody answered). */
    window?: AwareWindow;
};

/** AWARE-FIX: `line.window`. `decideBy` in ms. */
export type AwareWindow = {decideBy: number; act: string; label: string; after: string | null; perilK: number | null};

export function decodeAwareWindow(raw: unknown): AwareWindow | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const decideBy = typeof r.decide_by === "string" ? Date.parse(r.decide_by) : NaN;
    const act = str(r.act, 20);
    if (!Number.isFinite(decideBy) || !act) return null;
    const after = str(r.after, 300);
    const perilK = typeof r.peril_k === "number" && Number.isInteger(r.peril_k) ? r.peril_k : null;
    return {decideBy, act, label: str(r.label, 60) || act, after: after || null, perilK};
}

/** "5:42" left in the window, or null once it has passed. */
export function awareWindowLeft(window: Pick<AwareWindow, "decideBy">, now: number): string | null {
    const left = Math.ceil((window.decideBy - now) / 1000);
    if (left <= 0) return null;
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

export type AwareLook =
    | {ok: true; nextS: number; quiet?: string; line: AwareLine | null}
    | {ok: false; reason?: string};

const str = (value: unknown, max = 400): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** A chip the person can tap: unknown kinds, empty labels and chips missing what their action needs are dropped (never the line). */
export function decodeAwareChip(raw: unknown): AwareChip | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const id = str(r.id, 60);
    const label = str(r.label, 120);
    if (!id || !label) return null;
    const tapped = isAwareId(r.tapped_animal_id) ? {tappedAnimalId: (r.tapped_animal_id as string).toLowerCase()} : {};
    switch (r.kind) {
        case "send": {
            const send = str(r.send, 300);
            const orderAct = str(r.order_act, 60);
            return send ? {id, label, kind: "send", send, ...tapped, ...(orderAct ? {orderAct} : {})} : null;
        }
        case "support":
            return typeof r.peril_k === "number" && Number.isInteger(r.peril_k) ? {id, label, kind: "support", perilK: r.peril_k} : null;
        case "client": {
            const action = r.action === "slow" || r.action === "turn_back" || r.action === "guide_to" ? r.action : null;
            if (!action) return null;
            // (A guide_to with no animal named guides the person's own animal: AWARE-FIX's "Guide it live".)
            return {id, label, kind: "client", action, ...tapped};
        }
        case "insist": {
            const about = str(r.about, 40);
            return about ? {id, label, kind: "insist", about} : null;
        }
        case "lesson": {
            const lesson = r.lesson === "warmup" || r.lesson === "step" || r.lesson === "trial" ? r.lesson : null;
            if (!lesson) return null;
            const speciesProfileId = isAwareId(r.species_profile_id) ? (r.species_profile_id as string).toLowerCase() : undefined;
            const stepId = isAwareId(r.step_id) ? (r.step_id as string).toLowerCase() : undefined;
            if (lesson === "warmup" && !speciesProfileId) return null;
            if (lesson === "step" && !stepId) return null;
            return {id, label, kind: "lesson", lesson, ...(speciesProfileId ? {speciesProfileId} : {}), ...(stepId ? {stepId} : {})};
        }
        case "skip":
            return {id, label, kind: "skip"};
        default:
            return null;
    }
}

function decodeQuizWords(raw: unknown): AwareQuizWords | undefined {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
    const r = raw as Record<string, unknown>;
    const words = {right: str(r.right, 120), wrong: str(r.wrong, 120), done: str(r.done, 120), again: str(r.again, 160)};
    return words.right && words.wrong && words.done && words.again ? words : undefined;
}

const LINE_KINDS = ["need", "danger", "injury", "event", "guide", "lesson"] as const;

/** `ark-aware` `look`'s answer. `{ok:false}` on anything unreadable: the screen then draws nothing new. */
export function decodeAwareLook(payload: unknown): AwareLook {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {ok: false};
    const r = payload as Record<string, unknown>;
    if (r.ok !== true) return {ok: false, ...(typeof r.reason === "string" ? {reason: r.reason.slice(0, 40)} : {})};
    const nextS = typeof r.next_s === "number" && Number.isFinite(r.next_s) ? r.next_s : AWARE_DEFAULT_GAP_S;
    const quiet = typeof r.quiet === "string" ? r.quiet.slice(0, 40) : undefined;
    const line = decodeAwareLine(r.line);
    return {ok: true, nextS, ...(quiet ? {quiet} : {}), line};
}

export function decodeAwareLine(raw: unknown): AwareLine | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const id = str(r.id, 80);
    const text = str(r.text, 600);
    const kind = LINE_KINDS.find((k) => k === r.kind);
    if (!id || !text || !kind) return null;
    const chips = (Array.isArray(r.chips) ? r.chips : []).map(decodeAwareChip).filter((chip): chip is AwareChip => chip !== null).slice(0, 6);
    const lessonRaw = r.lesson && typeof r.lesson === "object" && !Array.isArray(r.lesson) ? r.lesson as Record<string, unknown> : null;
    const lessonKind = lessonRaw && (lessonRaw.kind === "warmup" || lessonRaw.kind === "step" || lessonRaw.kind === "trial") ? lessonRaw.kind : null;
    const quizWords = decodeQuizWords(r.quiz_words);
    const insist = str(r.insist, 40);
    const window = decodeAwareWindow(r.window);
    return {
        ...(window ? {window} : {}),
        id,
        topic: str(r.topic, 80),
        kind,
        text,
        big: r.big === true,
        speak: r.speak === true,
        ...(insist ? {insist} : {}),
        chips,
        ...(lessonKind
            ? {
                lesson: {
                    kind: lessonKind,
                    ...(isAwareId(lessonRaw?.species_profile_id) ? {speciesProfileId: (lessonRaw?.species_profile_id as string).toLowerCase()} : {}),
                    ...(isAwareId(lessonRaw?.step_id) ? {stepId: (lessonRaw?.step_id as string).toLowerCase()} : {})
                }
            }
            : {}),
        ...(quizWords ? {quizWords} : {})
    };
}

/** What a chip does, in words the tests can read (the host and the chat each carry it out their own way). */
export type AwareChipAction =
    | {type: "send"; text: string; tappedAnimalId?: string; orderAct?: string}
    | {type: "support"; perilK: number}
    | {type: "slow"}
    | {type: "turn_back"}
    | {type: "guide_to"; animalId: string}
    | {type: "insist"; about: string}
    | {type: "warmup"; speciesProfileId: string}
    | {type: "step"; stepId: string}
    | {type: "skip"};

export function awareChipAction(chip: AwareChip): AwareChipAction | null {
    switch (chip.kind) {
        case "send":
            return {type: "send", text: chip.send, ...(chip.tappedAnimalId ? {tappedAnimalId: chip.tappedAnimalId} : {}), ...(chip.orderAct ? {orderAct: chip.orderAct} : {})};
        case "support":
            return {type: "support", perilK: chip.perilK};
        case "client":
            if (chip.action === "slow") return {type: "slow"};
            if (chip.action === "turn_back") return {type: "turn_back"};
            // (No animal named: guide the person's own animal; the page's guideTo knows which.)
            return {type: "guide_to", animalId: chip.tappedAnimalId ?? ""};
        case "insist":
            return {type: "insist", about: chip.about};
        case "lesson":
            if (chip.lesson === "warmup" && chip.speciesProfileId) return {type: "warmup", speciesProfileId: chip.speciesProfileId};
            if (chip.lesson === "step" && chip.stepId) return {type: "step", stepId: chip.stepId};
            return null;
        case "skip":
            return {type: "skip"};
        default:
            return null;
    }
}

/** The chips the guide's own controls carry out when they are there (slow / turn back need a live steered animal on this page). */
export const AWARE_GUIDE_ONLY_ACTIONS = ["slow", "turn_back"] as const;

/** `{"action":"skip"|"insist"|"hear", ...}` bodies. */
export const awareSkipBody = (captureId: string, topic: string) => ({action: "skip", capture_id: captureId, topic});
export const awareInsistBody = (captureId: string, about: string) => ({action: "insist", capture_id: captureId, about});
export const awareHearBody = (captureId: string, said: string, choices: readonly string[], question: string) => ({
    action: "hear",
    capture_id: captureId,
    said: said.slice(0, 300),
    choices: choices.slice(0, 6).map((choice) => choice.slice(0, 200)),
    question: question.slice(0, 400)
});

/** A line the page took itself (a question answered aloud), kept with the chat: its id stays the same when it is sent again. */
export type AwareKeepLine = {id: string; who: "animal" | "person"; text: string; at?: string};
/** At most this many lines in one request. */
export const AWARE_KEEP_MAX = 8;

export const awareKeepBody = (captureId: string, lines: readonly AwareKeepLine[]) => ({
    action: "keep",
    capture_id: captureId,
    keeps_call: true,
    surface: "web",
    lines: keepLines(lines)
});

/** The lines that may be kept: a uuid, who, words; each id once, at most eight. */
function keepLines(raw: unknown): AwareKeepLine[] {
    const seen = new Set<string>();
    return (Array.isArray(raw) ? raw : []).flatMap((item): AwareKeepLine[] => {
        const line = item && typeof item === "object" ? item as Record<string, unknown> : {};
        const id = typeof line.id === "string" ? line.id.trim().toLowerCase() : "";
        const words = typeof line.text === "string" ? line.text.trim().slice(0, 2000) : "";
        if (!UUID.test(id) || seen.has(id) || (line.who !== "animal" && line.who !== "person") || !words) return [];
        seen.add(id);
        return [{id, who: line.who, text: words, ...(typeof line.at === "string" && Number.isFinite(Date.parse(line.at)) ? {at: line.at} : {})}];
    }).slice(0, AWARE_KEEP_MAX);
}

/** `insist`'s answer: the animal's line ("Okay… if you say so."), or null. */
export function decodeAwareInsist(payload: unknown): string | null {
    if (!payload || typeof payload !== "object") return null;
    const r = payload as Record<string, unknown>;
    return r.ok === true && typeof r.text === "string" && r.text.trim() ? r.text.trim().slice(0, 300) : null;
}

/** `hear`'s answer: the choice's index, or null (not an answer: the animal asks again). */
export function decodeAwareHear(payload: unknown, choices: number): number | null {
    if (!payload || typeof payload !== "object") return null;
    const r = payload as Record<string, unknown>;
    if (r.ok !== true || typeof r.pick !== "number" || !Number.isInteger(r.pick)) return null;
    return r.pick >= 0 && r.pick < choices ? r.pick : null;
}

/** "That's my lesson! +{1} XP" with the XP the pass paid. */
export function awareQuizDone(words: AwareQuizWords, xp: number): string {
    return words.done.split("{1}").join(String(Math.max(0, Math.round(xp))));
}

// ---------------------------------------------------------------------------------------------------------------- done.aware

/** The chips under a chat reply (`done.aware`): a counter-offer, "lead me closer", or "which one?" over the animals on screen. */
export type AwareDone = {
    chips: AwareChip[];
    seenChoices: Array<{id: string; label: string; tappedAnimalId: string}>;
};

export function decodeAwareDone(payload: unknown): AwareDone | null {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const r = payload as Record<string, unknown>;
    const chips = (Array.isArray(r.chips) ? r.chips : []).map(decodeAwareChip).filter((chip): chip is AwareChip => chip !== null).slice(0, 4);
    const seenChoices = (Array.isArray(r.seen_choices) ? r.seen_choices : []).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const c = item as Record<string, unknown>;
        const id = str(c.id, 40);
        const label = str(c.label, 120);
        return id && label && isAwareId(c.tapped_animal_id) ? [{id, label, tappedAnimalId: (c.tapped_animal_id as string).toLowerCase()}] : [];
    }).slice(0, 3);
    return chips.length > 0 || seenChoices.length > 0 ? {chips, seenChoices} : null;
}

/** A tap on a "which one?" choice sends the person's LAST message again, aimed. Null: nothing of theirs to send. */
export function awareResend(history: ReadonlyArray<{role: string; text: string}>): string | null {
    for (let i = history.length - 1; i >= 0; i -= 1) {
        if (history[i].role === "user" && history[i].text.trim()) return history[i].text.trim();
    }
    return null;
}

// ---------------------------------------------------------------------------------------------------------------- the tap

/** A tap on an animal in the scene counts for the next message only if it is this fresh. */
export const AWARE_TAP_FRESH_MS = 90_000;

export type AwareTap = {id: string; at: number};

/** The animal tapped lately (and not yet sent with a message), or null. */
export function awareTapOf(tap: AwareTap | null, now: number): string | null {
    return tap && isAwareId(tap.id) && now - tap.at <= AWARE_TAP_FRESH_MS ? tap.id.toLowerCase() : null;
}

/** The scene's short activity word, in plain words for the server's turn read ("toWater" -> "heading to water"). */
export function awareDoingWord(activity: string | null | undefined): string | undefined {
    if (!activity) return undefined;
    const known: Record<string, string> = {
        toWater: "heading to water",
        toMate: "looking for a mate",
        toFood: "looking for food",
        nest: "at its nest",
        eggs: "sitting on eggs",
        home: "at home",
        food: "eating",
        light: "resting in the light",
        flowers: "visiting flowers",
        about: "about"
    };
    const word = known[activity] ?? activity.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    return word.slice(0, 30);
}

// ---------------------------------------------------------------------------------------------------------------- the route's body

const ACTIONS = new Set(["look", "skip", "insist", "hear", "keep"]);
const MODES = new Set(["viewing", "guiding", "voice", "chatting"]);
const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** The body `/api/ark/aware` sends the edge function: only the contract's fields, each held to its size. Null: not a request to pass on. */
export function awareUpstreamBody(body: Record<string, unknown>): Record<string, unknown> | null {
    const action = typeof body.action === "string" ? body.action : "";
    const capture = typeof body.capture_id === "string" ? body.capture_id.trim().toLowerCase() : "";
    if (!ACTIONS.has(action) || !UUID.test(capture)) return null;
    if (action === "look") {
        const presence = body.presence && typeof body.presence === "object" && !Array.isArray(body.presence) ? body.presence as Record<string, unknown> : null;
        if (!presence || typeof presence.mode !== "string" || !MODES.has(presence.mode)) return null;
        const guide = body.guide && typeof body.guide === "object" && !Array.isArray(body.guide) ? body.guide : null;
        return {
            action,
            capture_id: capture,
            presence: {
                mode: presence.mode,
                typing: presence.typing === true,
                speaking: presence.speaking === true,
                since_input_s: Number.isFinite(Number(presence.since_input_s)) ? Math.max(0, Math.round(Number(presence.since_input_s))) : 0
            },
            ...(guide ? {guide} : {})
        };
    }
    if (action === "skip") return {action, capture_id: capture, topic: text(body.topic, 80)};
    if (action === "insist") return {action, capture_id: capture, about: text(body.about, 40)};
    if (action === "keep") {
        const lines = keepLines(body.lines);
        return lines.length > 0 ? {action, capture_id: capture, keeps_call: true, surface: text(body.surface, 20) || "web", lines} : null;
    }
    const choices = Array.isArray(body.choices) ? body.choices.map((choice) => text(choice, 200)).filter(Boolean).slice(0, 6) : [];
    if (choices.length < 2) return null;
    return {action, capture_id: capture, said: text(body.said, 300), choices, question: text(body.question, 400)};
}
