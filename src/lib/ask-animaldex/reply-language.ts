// Which language an animal answers in.
//
// 2026-12-19: one Arabic thread got Hebrew replies. The person's app was in English (so the client sends no
// language_name, and the prompt then carries no language rule at all), their messages were short Arabic commands
// ("انبح", "اجلس"), and the animal had been met at Mount Tabor: the model followed the place, not the person.
//
// The order, once, for every chat turn:
//   1. The person's app language (the client's language_name), when it is not English. Always wins.
//   2. The language of their latest message, when that message settles it (see `languageOfText`).
//   3. The language of an earlier message of the same thread, when the latest says nothing (one "ok", an emoji, a
//      number). Walking back stops at a clear message of another script (a Latin sentence): the person has changed language.
//   4. Nothing settled: the prompt then only says which script they write in, never a named language it cannot know.
//
// Never settled from the place the animal lives in or was met in, and never from one token that fits several
// languages: "سلام" is Arabic, Persian and Urdu alike, so it names none of them.
//
// Only right-to-left scripts are read here (Hebrew; Arabic, Persian, Urdu, Pashto, Kurdish): they are the ones the
// model confuses with a neighbour. A Latin or other script keeps what it had: the model follows the message.

export type ReplyLanguage = {
  /** The language to answer in ("Arabic"), or null when none is settled. */
  name: string | null;
  /** Where the name came from. */
  source: "locale" | "message" | "thread" | "none";
  /** The script the person writes in when its language is not settled ("Arabic script"); null otherwise. */
  script: string | null;
};

export type ReplyHistoryTurn = { role?: string | null; content?: string | null };

type TextRead =
  | { kind: "language"; name: string }
  | { kind: "script"; script: string }
  /** Two or more words in another script (Latin, Cyrillic, Thai…): a message of its own, the model reads it. */
  | { kind: "other" }
  | { kind: "empty" };

const HEBREW = /\p{Script=Hebrew}/gu;
const ARABIC_SCRIPT = /\p{Script=Arabic}/gu;
const LATIN = /\p{Script=Latin}/gu;
/** Letters only Arabic writes: yeh ي, kaf ك, alef maksura ى, teh marbuta ة, hamza alefs أ إ ٱ, and the vowel marks. */
const ARABIC_ONLY = /[\u064A\u0643\u0649\u0629\u0623\u0625\u0671\u064B-\u0652]/gu;
/** Letters Persian and Urdu write (پ چ ژ گ and the Persian kaf and yeh): never Arabic's own. */
const PERSIAN_FAMILY = /[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/gu;
/** Letters only Urdu writes: ٹ ڈ ڑ ں ے ہ ۂ ھ ۓ. */
const URDU_ONLY = /[\u0679\u0688\u0691\u06BA\u06D2\u06C1\u06C2\u06BE\u06D3]/gu;
/** Letters only Pashto writes: ټ ډ ړ ږ ښ ڼ ۍ ې ګ څ ځ. */
const PASHTO_ONLY = /[\u067C\u0689\u0693\u0696\u069A\u06BC\u06CD\u06D0\u06AB\u0685\u0681]/gu;
/** Letters only (Sorani) Kurdish writes: ڕ ڵ ۆ ێ ە. */
const KURDISH_ONLY = /[\u0695\u06B5\u06C6\u06CE\u06D5]/gu;

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

/** What one message says about its language (a pure read of its letters; links, numbers and emoji are not letters). */
export function languageOfText(raw: string | null | undefined): TextRead {
  const text = (raw ?? "").replace(/https?:\/\/\S+/gi, " ");
  const hebrew = count(text, HEBREW);
  const arabic = count(text, ARABIC_SCRIPT);
  const latin = count(text, LATIN);
  const letters = count(text, /\p{L}/gu);
  const rtl = hebrew + arabic;
  // Mostly right-to-left letters (a Latin sentence with one quoted Arabic word is still a Latin sentence).
  if (rtl > 0 && rtl >= latin) {
    if (hebrew > arabic) return { kind: "language", name: "Hebrew" };
    if (arabic > hebrew) return arabicScriptLanguage(text);
    return { kind: "script", script: "Hebrew and Arabic script" };
  }
  // Two or more words in any other script are a sentence of their own, whatever came before.
  const words = text.split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 0);
  if (letters > rtl && words.length >= 2) return { kind: "other" };
  // Nothing, or one token ("ok", "lol", "shalom", "👍"): says nothing about the person's language.
  return { kind: "empty" };
}

function arabicScriptLanguage(text: string): TextRead {
  const words = text.split(/[^\p{L}\p{M}]+/u).filter((word) => /\p{Script=Arabic}/u.test(word));
  const kurdish = count(text, KURDISH_ONLY);
  const pashto = count(text, PASHTO_ONLY);
  const urdu = count(text, URDU_ONLY);
  const arabicOnly = count(text, ARABIC_ONLY);
  const persian = count(text, PERSIAN_FAMILY);
  // Each of these letters belongs to one language of the script, so even one word settles it.
  if (kurdish > 0 && urdu === 0 && arabicOnly === 0) return { kind: "language", name: "Kurdish" };
  if (pashto > 0 && urdu === 0 && arabicOnly === 0) return { kind: "language", name: "Pashto" };
  if (urdu > 0 && arabicOnly === 0) return { kind: "language", name: "Urdu" };
  if (arabicOnly > 0 && persian === 0) return { kind: "language", name: "Arabic" };
  if (arabicOnly > 0 && persian > 0) {
    // Gulf and Iraqi Arabic write پ چ گ among Arabic's own letters; Persian written with Arabic's yeh and kaf is rare.
    if (arabicOnly > persian) return { kind: "language", name: "Arabic" };
    if (persian > arabicOnly && words.length >= 2) return { kind: "language", name: "Persian" };
    return { kind: "script", script: "Arabic script" };
  }
  // Persian-family letters without Arabic's own: Persian, or Urdu without its marks. Two words or more settle it.
  if (persian > 0 && words.length >= 2) return { kind: "language", name: "Persian" };
  // Letters all three share ("سلام", "انبح"): the script is known, the language is not.
  return { kind: "script", script: "Arabic script" };
}

const isEnglish = (name: string | null | undefined): boolean => !name || /^english$/i.test(name.trim());

/**
 * The language of this turn: the app language, else the latest message, else the thread (see the top of the file).
 * `history` is the thread as the client sends it, oldest first; the current message may or may not be its last turn.
 */
export function resolveReplyLanguage(params: {
  /** The client's language_name: the app's language, null or "English" when English. */
  localeName?: string | null;
  /** The person's latest message. */
  message?: string | null;
  history?: ReplyHistoryTurn[] | null;
}): ReplyLanguage {
  const locale = params.localeName?.trim() ?? "";
  if (!isEnglish(locale)) return { name: locale, source: "locale", script: null };

  const now = languageOfText(params.message);
  if (now.kind === "language") return { name: now.name, source: "message", script: null };
  if (now.kind === "other") return { name: null, source: "none", script: null };

  // The latest message is a script whose language is not settled, or says nothing: the thread's earlier user
  // messages, newest first (the current one, repeated in the history, is skipped).
  let script = now.kind === "script" ? now.script : null;
  const turns = (params.history ?? []).filter((turn) => turn?.role === "user" && typeof turn.content === "string");
  const latest = (params.message ?? "").trim();
  let skipped = false;
  for (let index = turns.length - 1; index >= 0; index--) {
    const content = String(turns[index].content);
    if (!skipped && latest && content.trim() === latest) {
      skipped = true;
      continue;
    }
    const read = languageOfText(content);
    if (read.kind === "language") return { name: read.name, source: "thread", script: null };
    if (read.kind === "other") break;
    if (read.kind === "script" && !script) script = read.script;
  }
  return { name: null, source: "none", script };
}

/**
 * The prompt line for a script whose language is not settled: it keeps the model with the person's own words (a
 * model told nothing falls back on where the animal lives or was met).
 */
export function replyScriptNote(script: string | null | undefined): string | null {
  const s = script?.trim();
  if (!s) return null;
  return `The person writes in ${s}. Answer in the language of their latest message, in that script — never in another language because of where you live or were met.`;
}
