/** The models of a live voice call (pure: the stream route's call turn and its tests read it). */
export const DEFAULT_CLAUDE_CALL_ANSWER_MODEL = "claude-haiku-5-5";
export const DEFAULT_GEMINI_CALL_MODEL = "gemini-3.5-flash";

/**
 * VOICE-CONTROL (2026-12-22; the apps' `callAnswerModel`, VOICE-LIVE a5bf09299, owner 2026-12-22: "very weak and restrictive", "mumbo
 * jumbo"): the model a call's ANSWER is written by. On Gemini (LLM_PROVIDER, the default) that is Gemini 3.5 Flash with minimal
 * thinking (ANIMAL_CALL_GEMINI_MODEL): Flash-Lite, which Haiku maps to on the bridge, gave thin and sometimes wrong answers. The apps
 * moved on 12-22; the web's calls were still answering on Flash-Lite. CLAUDE_ANIMAL_CALL_MODEL still overrides it.
 */
export function callAnswerModel(env: Record<string, string | undefined> = process.env): string {
    const set = env.CLAUDE_ANIMAL_CALL_MODEL?.trim();
    if (set) return set;
    const provider = env.LLM_PROVIDER?.trim().toLowerCase();
    return provider === "anthropic" || provider === "claude" ? DEFAULT_CLAUDE_CALL_ANSWER_MODEL : env.ANIMAL_CALL_GEMINI_MODEL?.trim() || DEFAULT_GEMINI_CALL_MODEL;
}
