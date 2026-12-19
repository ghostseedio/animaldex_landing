// Web twin of AnimalDex supabase/functions/_shared/ark-guided.ts (GUIDE-MERGE, 2026-12-19): the same file, no change but this line.
// GUIDE-MERGE (owner 2026-12-19; ~/AnimalDex-work/guide-merge/SPEC.md): the person is guiding their own animal on the Ark right now
// (the one "Guide {name}" button on web, iOS and Android), and the animal knows it. A client in guide mode sends, with every message of
// that animal's OWN card chat:
//
//     "guided": {"mode": "live" | "practice" | "escape", "doing": "Running"}
//
// `mode`: live (its person steers it on the shared Ark, the player-control path), practice (a local practice run: nothing counts) or
// escape (live, away from a danger: the peril's guide). `doing` (optional): what it is doing now, in plain words. Old clients never send
// it, so nothing changes for them. The caller honours it only in the owner's own card thread with its animal alive aboard
// (generate-applied-insight: audience owner, arkSelfMode "self"); anywhere else it is ignored.
//
// Pure, no Deno and no fetch, so the web's chat (landing src/lib/ask-animaldex/ark-guided.ts) is the same file with no change.

export const GUIDED_MODES = ["live", "practice", "escape"] as const;
export type GuidedMode = (typeof GUIDED_MODES)[number];
export type Guided = { mode: GuidedMode; doing: string | null };

const DOING_MAX = 80;

/// What it is doing now, safe for a prompt: the first part of the scene's line ("Running · 2 min" -> "Running"), letters and light
/// punctuation only; never a handle, a link, an id or a number run. Null when nothing safe is left.
export function guidedDoing(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const first = raw.replace(/\p{Cc}/gu, " ").split(/[·•|]/u)[0].replace(/\s+/g, " ").trim();
  if (!first || first.length > DOING_MAX) return null;
  if (/@|https?:|www\.|\/\/|\d{3,}/i.test(first)) return null;
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s'’().,:!?-]*$/u.test(first)) return null;
  return first;
}

/// The request's `guided`, or null (absent, malformed, an unknown mode).
export function guidedFromRequest(raw: unknown): Guided | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const mode = GUIDED_MODES.find((m) => m === r.mode);
  if (!mode) return null;
  return { mode, doing: guidedDoing(r.doing) };
}

const GUIDED_MODE_LINES: Record<GuidedMode, string> = {
  live:
    "They lead and you follow: where you go and what you do is theirs right now, and you know it. Answer as an animal walking with someone it trusts: short and in the moment, and say you are following them when it fits, in your own way (for example \"I'm following you. Left it is.\"). An order they give now you do at once, then you go back to following them. Never say you can't do something because you are being steered, and never call it steering or control: it is your person guiding you.",
  practice:
    "It is only practice: nothing they guide counts on the shared Ark, and you both know it. You may say so lightly when it fits (for example \"We're just practising, right?\"), and you play along. Never say it changes anything on the Ark.",
  escape:
    "There is danger near and they are guiding you away from it. Be brief and urgent and trust them (for example \"Which way? I'm running where you lead.\"). Never graphic, never panic them, never blame anyone. An order they give now you do at once, then you follow them again.",
};

/// The user-turn block (never the cached system prompt): one line, only on a turn whose request said so.
export function guidedPromptLines(guided: Guided): string[] {
  const doing = guided.doing ? ` (what you are doing this moment: ${guided.doing})` : "";
  return [`ark_being_guided — right now your person is guiding you on the Ark themselves${doing}. ${GUIDED_MODE_LINES[guided.mode]}`];
}
