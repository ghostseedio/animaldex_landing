/**
 * VOICE-PARITY (owner 2026-12-22: "can i complete trials and do training in voice to voice mode?"): the Warmup taken by voice on a
 * call, as the apps' VoiceWarmup.swift / VoiceWarmup.kt. The server reads each question and its numbered choices aloud in the animal's
 * voice, matches the spoken answer to a choice and grades the whole set with the same quiz call the chat uses (submit_species_training).
 * The page keeps only the answers so far and sends them back with each call turn (`warmup_voice: {answers, picked?}`);
 * `done.warmup_voice` says where it stands. A tapped choice goes as `picked`. Nothing is graded in the browser.
 */

export type VoiceWarmupQuestion = {index: number; prompt: string; choices: string[]};

export type VoiceWarmupState =
    | {state: "asking"; index: number; total: number; question: VoiceWarmupQuestion; answers: number[]}
    | {state: "done"; total: number; answers: number[]; passed: boolean; correct: boolean[]; rewardXP: number}
    | {state: "stopped"};

const ints = (raw: unknown): number[] => (Array.isArray(raw) ? raw.filter((n): n is number => Number.isInteger(n)) : []);

/** `done.warmup_voice`, checked; null when absent or malformed. */
export function decodeVoiceWarmup(raw: unknown): VoiceWarmupState | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (r.state === "stopped") return {state: "stopped"};
    if (r.state === "done") {
        if (!Number.isInteger(r.total)) return null;
        return {
            state: "done",
            total: r.total as number,
            answers: ints(r.answers),
            passed: r.passed === true,
            correct: Array.isArray(r.correct) ? r.correct.map((c) => c === true) : [],
            rewardXP: typeof r.reward_xp === "number" ? r.reward_xp : 0
        };
    }
    if (r.state !== "asking" || !Number.isInteger(r.index) || !Number.isInteger(r.total)) return null;
    const q = r.question && typeof r.question === "object" ? r.question as Record<string, unknown> : null;
    const prompt = typeof q?.prompt === "string" ? q.prompt.trim() : "";
    const choices = Array.isArray(q?.choices) ? (q!.choices as unknown[]).filter((c): c is string => typeof c === "string") : [];
    if (!prompt || choices.length < 2) return null;
    return {
        state: "asking",
        index: r.index as number,
        total: r.total as number,
        question: {index: Number.isInteger(q?.index) ? q!.index as number : 0, prompt, choices},
        answers: ints(r.answers)
    };
}

/** The Warmup by voice for the call on screen (one call is open at a time). */
class VoiceWarmupSession {
    private current: VoiceWarmupState | null = null;
    private picked: number | null = null;
    private readonly listeners = new Set<() => void>();

    readonly subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    readonly snapshot = () => this.current;

    private set(next: VoiceWarmupState | null) {
        this.current = next;
        this.picked = null;
        for (const listener of Array.from(this.listeners)) listener();
    }

    /** A call turn's `done.warmup_voice`. */
    apply(next: VoiceWarmupState | null) {
        if (next) this.set(next);
    }

    /** A tap on a choice: it goes with the next turn (the call sends the choice's words as that turn). */
    pick(index: number) {
        this.picked = index;
    }

    /** The card was closed, or the call ended. */
    end() {
        if (this.current) this.set(null);
    }

    /** What the next call turn carries: only while a question is up. The pick is taken once. */
    requestField(call: boolean): {warmup_voice: {answers: number[]; picked?: number}} | Record<string, never> {
        const now = this.current;
        if (!call || now?.state !== "asking") return {};
        const picked = this.picked;
        this.picked = null;
        return {warmup_voice: {answers: now.answers, ...(picked !== null ? {picked} : {})}};
    }
}

export const voiceWarmup = new VoiceWarmupSession();
