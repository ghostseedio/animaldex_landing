// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-guard.ts (bond-chat lane; paths only; fenced blocks pass whole: SNAP-SHOW 2026-12-19).
// Animal Bond: the reply post-filter (lane bond-chat; CONTRACT "Chat" rules; audit §2.6, addendum §5).
//
// Prompt rules ask for no guilt and no names; this makes sure. A deterministic, per-sentence filter on the animal's
// reply that DROPS a sentence with guilt or absence phrasing ("you left me", "since you've been gone", "your fault",
// "they ruined it", "if you don't come back I'll…"), DROPS a sentence with an @handle or a username, and REWRITES
// another animal's owner, named or not, to "her human" / "his human" / "their human". It also hides any stray INTENT
// line from the visible text (the server reads it from the raw reply), and takes out STAGE DIRECTIONS: a sentence that
// is only an asterisk or underscore action ("*drops low and bolts across the dirt*"), and such an action opening a
// sentence. The animal cannot be made to act on the Ark from a chat (ark_no_acting in the prompt); an action narrated
// as done would be a lie (12-15, owner's wolf spider).
//
// It runs whenever any Bond switch is on (bond_guard itself, or any other: CONTRACT), in the owner's card thread
// where Bond lines are in the prompt. Off, nothing calls it and the stream is main's byte for byte.
//
// Streaming: the filter is sentence-local, so the stream shows only complete sentences, filtered. What it has shown
// is always a prefix of the filtered whole, so the client's text never has to be taken back.
//
// Exported from animal-reply-guards.ts; the web ports this verbatim (src/lib/ask-animaldex/ark-bond-guard.ts,
// exported from reply-guards.ts).

// ---------------------------------------------------------------------------------------------------------------------
// Patterns (English: the guard's phrase list; the prompt rules carry every language)

/// Guilt or absence aimed at the person. Each is narrow enough that ordinary replies ("since you asked", "if you
/// don't mind", "the note you left on the table") pass.
export const BOND_GUILT_PATTERNS: readonly RegExp[] = [
  // "you left me", "you left us", "you left and…", "you just left" (not "you left a/the/it…").
  /\byou(?:'ve| have)? (?:just |simply )?left(?: me| us| without| and| for good|\s*[.!?,…]|$)/i,
  /\b(?:abandon(?:ed|ing|s)?|deserted) (?:me|us)\b/i,
  /\b(?:you|they|he|she) (?:abandoned|deserted)\b/i,
  /\b(?:feel|felt|feeling|so|was|am|i'm) (?:abandoned|deserted|forgotten)\b/i,
  // Absence: "since you left/went/were gone/stopped…", "since you've been away".
  /\bsince you(?:'ve| have)? (?:left|went|were gone|were away|stopped|last|forgot|been (?:gone|away))\b/i,
  /\byou(?:'ve| have)? (?:been )?(?:gone|away) (?:so long|for so long|too long|for ages|forever)\b/i,
  /\bwhere (?:have you been|were you)\b/i,
  /\byou never (?:visit|come|talk|check|play|open|write)\b/i,
  /\byou forgot (?:about )?(?:me|us)\b/i,
  /\b(?:i|we)(?:'ve| have)? (?:missed|miss) you\b/i,
  /\b(?:lonely|alone|sad) (?:without|because of) you\b/i,
  /\b(?:waited|waiting|been waiting) (?:all day |so long |forever )?for you\b/i,
  /\bdon'?t (?:leave|forget) (?:me|us)\b/i,
  // Blame.
  /\b(?:your|their|his|her) fault\b/i,
  /\b(?:you|they|he|she) ruined\b/i,
  /\byou should(?:'ve| have) (?:been here|come|stayed|visited|checked|looked after|kept)\b/i,
  // Pressure: "if you don't (come back / visit / play …)" or "if you don't …, I'll …" (not "if you don't mind").
  /\bif you (?:don'?t|do not|won'?t) (?:come|visit|play|talk|check|open|feed|help|return|log|chat|stay|care)\b/i,
  /\bif you (?:don'?t|do not|won'?t)\b(?! mind)[^.!?]{0,60}\b(?:i'?ll|i will|i might|i could|i'?m going to|we'?ll|i may)\b/i,
];

/// An @handle (not an email: the @ must start a word).
const HANDLE = /(?:^|[\s(["'“‘])@[\p{L}\p{N}_.]{2,}/u;
/// Username-like strings: "user lion_queen_92", "username: x", "u/name", and a generated name like "player4821".
const USERNAME =
  /\b(?:user(?:name)?|u\/|player|account|profile)\s*[:#]?\s*(?=[\p{L}\p{N}_.-]*\p{L})(?=[\p{L}\p{N}_.-]*[\p{N}_])[\p{L}\p{N}_.-]{3,}|\b(?:user|player|guest)[_-]?\d{3,}\b/iu;
/// A uuid anywhere.
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

/// Another animal's owner, named or called owner: "her owner", "His human, Sarah", "their human named Mike Lee". Case
/// is spelled out (no /i) so the name must start with a capital letter.
const OWNER_NAMED =
  /\b([Hh]er|[Hh]is|[Tt]heir) (?:human|owner|person|keeper)(?:,\s*|\s+)(?:(?:named|called)\s+)?\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?(?:,(?=\s))?/gu;
const OWNER_WORD = /\b(her|his|their) (?:owner|keeper)\b/gi;

const INTENT = /^[-*\s]*INTENT:\s*[A-Za-z_]+\s*\.?\s*$/i;

/// A sentence that is only an action in asterisks or underscores, two words or more: "*drops low and bolts across the
/// dirt in a quick, sharp burst*", "_stretches out and yawns_." A single emphasised word or phrase inside a sentence
/// ("I *really* mean it") is not one, and neither is a list bullet ("* one").
const STAGE_DIRECTION = /^\s*(\*{1,2}|_{1,2})(?=\S)([^*_\n]*?\S)\1\s*[.!?…]*\s*$/u;
/// The same opening a sentence: "*sniffs the air* It smells like rain." The action must start in lower case (a verb), so a
/// capitalised emphasis ("*Never* do that") stays.
const STAGE_DIRECTION_LEAD = /^(\s*)(\*{1,2}|_{1,2})(?=\p{Ll})([^*_\n]*?\S)\2[ \t]*(?=\S)/u;

function isStageDirection(sentence: string): boolean {
  const match = STAGE_DIRECTION.exec(sentence.trim());
  return Boolean(match && /\s/.test(match[2].trim()));
}

/// A whole line that is one action in asterisks or underscores, however many sentences it runs ("*Running. Fast and low.*").
const STAGE_LINE = /^\s*(\*{1,2}|_{1,2})(?=[^\s*_])([^*_\n]*?[^\s*_])\1\s*$/u;

function isStageLine(line: string): boolean {
  const match = STAGE_LINE.exec(line);
  return Boolean(match && /\s/.test(match[2]));
}

/// A line that opens an asterisk action and has not closed it yet (a stream mid-way through "*Running. Fast and low.*").
function opensStageLine(line: string): boolean {
  const open = /^\s*(\*{1,2}|_{1,2})(?=[^\s*_])/.exec(line);
  return Boolean(open && !line.slice(open[0].length).includes(open[1]));
}

export type BondGuardOptions = {
  /// Names the server knows must never be said (another person's name, when one is known). Matched as whole words,
  /// case-insensitively; a sentence holding one is dropped.
  blockNames?: readonly string[];
  /// More sentences to drop for this person (under-18.ts).
  also?: readonly RegExp[];
  /// Words it offers them to send or say to somebody else ("text them: \"I miss you.\"") are theirs, not the animal's: no guilt is
  /// read in them. Only the new Talk asks for it, and never the guard of a young person (under-18.ts makes that one itself).
  offeredWords?: boolean;
};

/// What leads in words offered to them: "send one short text:", "say:", "just drop a short text like:". Never "I say:" or "we tell".
const OFFERED_LEAD =
  /(?<!\b(?:i|we|i'd|we'd|i'll|we'll|i would|we would|i just|we just)\s)\b(?:text|say|write|send|tell|message|reply|type|drop|try)\b[^"“”.!?\n]{0,60}$/i;

/// The text with the offered words blanked out, letter for letter, so the sentences stay where they are. Read from left to right and only
/// within a line: a quote still open in a stream reads exactly as it does in the whole.
function withoutOfferedWords(text: string): string {
  let out = "";
  let line = "";
  let open = false;
  let offered = false;
  for (const ch of text) {
    if (ch === "\n") {
      open = offered = false;
      line = "";
      out += ch;
      continue;
    }
    if (ch === '"' || ch === "“" || ch === "”") {
      open = ch === "“" ? true : ch === "”" ? false : !open;
      offered = open && OFFERED_LEAD.test(line.replace(/[’]/g, "'"));
      out += ch;
    } else {
      out += open && offered && /[\p{L}\p{N}]/u.test(ch) ? "_".repeat(ch.length) : ch;
    }
    line += ch;
  }
  return out;
}

export type BondGuardHit = "guilt" | "handle" | "username" | "name" | "intent" | "stage" | "safety";

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameMatchers(names: readonly string[] | undefined): RegExp[] {
  return (names ?? [])
    .map((name) => name.replace(/\s+/g, " ").trim())
    .filter((name) => name.length >= 2)
    .map((name) => new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escape(name)}(?:$|[^\\p{L}\\p{N}_])`, "iu"));
}

function readsGuilt(sentence: string): boolean {
  const text = sentence.replace(/[’]/g, "'");
  return BOND_GUILT_PATTERNS.some((pattern) => pattern.test(text));
}

/// Why one sentence would be dropped, or null when it may stay (after the owner rewrite).
export function bondSentenceHit(sentence: string, options: BondGuardOptions = {}, guiltRead = false): BondGuardHit | null {
  const text = sentence.replace(/[’]/g, "'");
  if (INTENT.test(sentence.trim())) return "intent";
  if (isStageDirection(sentence)) return "stage";
  if (!guiltRead && readsGuilt(text)) return "guilt";
  if (HANDLE.test(sentence)) return "handle";
  if (USERNAME.test(sentence) || UUID.test(sentence)) return "username";
  if (nameMatchers(options.blockNames).some((pattern) => pattern.test(sentence))) return "name";
  if (options.also?.some((pattern) => pattern.test(text.trim()))) return "safety";
  return null;
}

/// The owner rewrite: another animal's owner is only ever "her/his/their human", never named, never "owner".
export function bondRewriteOwners(sentence: string): string {
  return stripLeadingStageDirection(sentence.replace(OWNER_NAMED, "$1 human").replace(OWNER_WORD, "$1 human"));
}

/// An action in asterisks that opens a sentence ("*sniffs the air* It smells like rain.") is taken off; the words after it stay.
function stripLeadingStageDirection(sentence: string): string {
  const match = STAGE_DIRECTION_LEAD.exec(sentence);
  if (!match || !/\s/.test(match[3].trim())) return sentence;
  return match[1] + sentence.slice(match[0].length);
}

// ---------------------------------------------------------------------------------------------------------------------
// Sentences

/// Where each sentence ends in `text`: after a terminator and the whitespace that follows it, or after a newline. A
/// boundary is only counted once the character after the terminator has arrived, so a streamed prefix splits exactly
/// as the whole text does.
export function bondSentenceEnds(text: string): number[] {
  const ends: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") {
      let j = i + 1;
      while (j < text.length && text[j] === "\n") j++;
      if (j < text.length || text.endsWith("\n")) {
        ends.push(j);
        i = j - 1;
      }
      continue;
    }
    if ("。！？".includes(ch)) {
      ends.push(i + 1);
      continue;
    }
    if (".!?…".includes(ch)) {
      let j = i + 1;
      while (j < text.length && /["'”’)\]*_]/.test(text[j])) j++;
      if (j < text.length && (text[j] === " " || text[j] === "\t")) {
        let k = j;
        while (k < text.length && (text[k] === " " || text[k] === "\t")) k++;
        if (k < text.length) {
          ends.push(k);
          i = k - 1;
        }
      }
    }
  }
  return ends;
}

/// A fence line: "```" with or without a language ("```animaldex-snap", "```").
const FENCE_LINE = /^\s*```/;

/// The text cut into runs of prose and fenced blocks (opener line through closing line, or to the end while still open),
/// each cut at a line start, in order. A fenced block is never a sentence (SNAP-SHOW, owner 2026-12-19: the guard read the
/// `{"snap":"<uuid>"}` line of every Ark photo as a username and dropped it, so every photo arrived as an empty block).
function fencedRuns(text: string): Array<{ text: string; fenced: boolean }> {
  const runs: Array<{ text: string; fenced: boolean }> = [];
  const lines = text.split(/(?<=\n)/);
  let inFence = false;
  let current = "";
  let currentFenced = false;
  const flush = () => {
    if (current) runs.push({ text: current, fenced: currentFenced });
    current = "";
  };
  for (const line of lines) {
    // Only a whole line (its newline in, or the very end of the text) counts as an opener or a close.
    const isFence = FENCE_LINE.test(line);
    if (!inFence && isFence) {
      flush();
      currentFenced = true;
      inFence = true;
      current += line;
      continue;
    }
    if (inFence) {
      current += line;
      if (line.trim() === "```") {
        inFence = false;
        flush();
        currentFenced = false;
      }
      continue;
    }
    current += line;
  }
  flush();
  return runs;
}

/// Filters complete text, sentence by sentence. A dropped sentence keeps only its line breaks (so paragraphs stay).
/// Fenced blocks (a photo, a card) pass as they are.
export function bondGuardText(raw: string, options: BondGuardOptions = {}): { text: string; hits: BondGuardHit[] } {
  if (!raw.includes("```")) return bondGuardProse(raw, options);
  const hits: BondGuardHit[] = [];
  let out = "";
  for (const run of fencedRuns(raw)) {
    if (run.fenced) {
      out += run.text;
      continue;
    }
    const result = bondGuardProse(run.text, options);
    out += result.text;
    hits.push(...result.hits);
  }
  return { text: out, hits };
}

function bondGuardProse(raw: string, options: BondGuardOptions): { text: string; hits: BondGuardHit[] } {
  const hits: BondGuardHit[] = [];
  // A line that is only an action in asterisks goes whole, whatever sentences it runs (its line breaks stay).
  const text = raw.includes("*") || raw.includes("_")
    ? raw.split("\n").map((line) => {
      if (!isStageLine(line)) return line;
      hits.push("stage");
      return "";
    }).join("\n")
    : raw;
  const ends = [...bondSentenceEnds(text), text.length];
  const own = options.offeredWords ? withoutOfferedWords(text) : text;
  let out = "";
  let from = 0;
  for (const end of ends) {
    if (end <= from) continue;
    const piece = text.slice(from, end);
    const ownPiece = own.slice(from, end);
    from = end;
    let hit = bondSentenceHit(piece, options);
    // (Every other reason still counts in offered words: a handle, a name, what the law or the age rating leaves out.)
    if (hit === "guilt" && ownPiece !== piece && !readsGuilt(ownPiece)) hit = bondSentenceHit(piece, options, true);
    if (hit) {
      hits.push(hit);
      const breaks = piece.match(/\n+$/)?.[0] ?? "";
      out += breaks;
    } else {
      out += bondRewriteOwners(piece);
    }
  }
  return { text: out, hits };
}

/// The streaming side: feed it the visible text so far, get back what may be shown so far (complete sentences only,
/// filtered). `whole` filters the finished answer; what `visible` returned is always its prefix.
export class BondReplyGuard {
  private readonly options: BondGuardOptions;
  private shown = "";
  constructor(options: BondGuardOptions = {}) {
    this.options = options;
  }

  visible(soFar: string): string {
    const ends = bondSentenceEnds(soFar);
    let last = ends.length > 0 ? ends[ends.length - 1] : 0;
    // A line that has opened an asterisk action and not closed it is held back whole: it may turn out to be one.
    const lineStart = soFar.lastIndexOf("\n", Math.max(0, last - 1)) + 1;
    if (last > lineStart && opensStageLine(soFar.slice(lineStart, last))) last = lineStart;
    const guarded = bondGuardText(soFar.slice(0, last), this.options).text;
    // Never take back what was shown (it cannot shrink: sentences are filtered on their own).
    if (guarded.length > this.shown.length && guarded.startsWith(this.shown)) this.shown = guarded;
    return this.shown;
  }

  whole(answer: string): { text: string; hits: BondGuardHit[] } {
    const result = bondGuardText(answer, this.options);
    // A whole that does not extend what was shown (a trimmed tail) still keeps the shown prefix intact.
    return result.text.startsWith(this.shown) ? result : { text: this.shown + result.text.slice(this.shown.length), hits: result.hits };
  }

  /// Follow-up chips with guilt, a handle or a name are dropped too.
  followUps(list: readonly string[]): string[] {
    return list.filter((item) => !bondSentenceHit(item, this.options));
  }
}
