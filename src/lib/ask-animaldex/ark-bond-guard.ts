// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-guard.ts (bond-chat lane; paths only).
// Animal Bond: the reply post-filter (lane bond-chat; CONTRACT "Chat" rules; audit §2.6, addendum §5).
//
// Prompt rules ask for no guilt and no names; this makes sure. A deterministic, per-sentence filter on the animal's
// reply that DROPS a sentence with guilt or absence phrasing ("you left me", "since you've been gone", "your fault",
// "they ruined it", "if you don't come back I'll…"), DROPS a sentence with an @handle or a username, and REWRITES
// another animal's owner, named or not, to "her human" / "his human" / "their human". It also hides any stray INTENT
// line from the visible text (the server reads it from the raw reply).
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

export type BondGuardOptions = {
  /// Names the server knows must never be said (another person's name, when one is known). Matched as whole words,
  /// case-insensitively; a sentence holding one is dropped.
  blockNames?: readonly string[];
};

export type BondGuardHit = "guilt" | "handle" | "username" | "name" | "intent";

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameMatchers(names: readonly string[] | undefined): RegExp[] {
  return (names ?? [])
    .map((name) => name.replace(/\s+/g, " ").trim())
    .filter((name) => name.length >= 2)
    .map((name) => new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escape(name)}(?:$|[^\\p{L}\\p{N}_])`, "iu"));
}

/// Why one sentence would be dropped, or null when it may stay (after the owner rewrite).
export function bondSentenceHit(sentence: string, options: BondGuardOptions = {}): BondGuardHit | null {
  const text = sentence.replace(/[’]/g, "'");
  if (INTENT.test(sentence.trim())) return "intent";
  if (BOND_GUILT_PATTERNS.some((pattern) => pattern.test(text))) return "guilt";
  if (HANDLE.test(sentence)) return "handle";
  if (USERNAME.test(sentence) || UUID.test(sentence)) return "username";
  if (nameMatchers(options.blockNames).some((pattern) => pattern.test(sentence))) return "name";
  return null;
}

/// The owner rewrite: another animal's owner is only ever "her/his/their human", never named, never "owner".
export function bondRewriteOwners(sentence: string): string {
  return sentence.replace(OWNER_NAMED, "$1 human").replace(OWNER_WORD, "$1 human");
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

/// Filters complete text, sentence by sentence. A dropped sentence keeps only its line breaks (so paragraphs stay).
export function bondGuardText(text: string, options: BondGuardOptions = {}): { text: string; hits: BondGuardHit[] } {
  const hits: BondGuardHit[] = [];
  const ends = [...bondSentenceEnds(text), text.length];
  let out = "";
  let from = 0;
  for (const end of ends) {
    if (end <= from) continue;
    const piece = text.slice(from, end);
    from = end;
    const hit = bondSentenceHit(piece, options);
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
    const last = ends.length > 0 ? ends[ends.length - 1] : 0;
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
