// Web twin of AnimalDex supabase/functions/_shared/animal-order-words.ts (app commit 532b078b5). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; DESIGN.md §2.1, §8.5): the deterministic pre-parser. A short imperative in the
// chat ("spin 10 times", "go to the river", "watch out there's a lion", "come here", "fight that bear") is read by its
// words alone, with no model call, into the same closed shape the turn read's `order` field fills (parse.ts RawOrder).
//
// Two uses:
//  - `confident`: a plain imperative of one safe act and nothing else. The turn read is then not asked at all (the
//    reply starts at once) and the order goes to the judge as it stands.
//  - otherwise the hit is only a fallback: used when the turn read was skipped or gave nothing. When the read answers,
//    the read decides (the model sees what a word list cannot: "can you swim?" is a question).
//
// English first (animal-order-lexicon-en.ts), then the shipped languages (one lexicon file each). Everything here is a
// word list read by code: no sentence is ever produced from it (no hardcoded replies).
//
// Pure (no Deno, no fetch): the web chat carries the same file.

import type { PlaceId, Zone } from "@/ark-scene/will/types";
import { type LexAct, type Lexicon, lexiconCodeOf, lexicons } from "@/lib/ask-animaldex/animal-order-lexicon";
import type { OrderVocabulary } from "@/lib/ask-animaldex/ark-orders/acts";
import { ORDER_COUNT_MOST, type RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";

// ---------------------------------------------------------------------------------------------------------------------
// Normalising and phrases

/// Lower case, apostrophes dropped (there's -> theres), punctuation to spaces, digits split from letters ("10x" -> "10 x").
export function normalizeOrderText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, " ")
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

type Piece = { w: string; stem: boolean };
type Compiled = { pieces: Piece[]; text: string };

function compilePhrase(phrase: string, spaceless: boolean): Compiled | null {
  if (spaceless) {
    const text = normalizeOrderText(phrase).replace(/\s+/g, "");
    return text ? { pieces: [{ w: text, stem: false }], text } : null;
  }
  const pieces: Piece[] = [];
  for (const raw of phrase.trim().split(/\s+/)) {
    const stem = raw.endsWith("*");
    for (const w of normalizeOrderText(raw.replace(/\*/g, "")).split(" ").filter(Boolean)) pieces.push({ w, stem });
  }
  return pieces.length > 0 ? { pieces, text: pieces.map((piece) => piece.w).join(" ") } : null;
}

type Hit = { start: number; end: number };
type Doc = { spaceless: boolean; tokens: string[]; text: string };

function docOf(message: string, spaceless: boolean): Doc {
  const text = normalizeOrderText(message);
  return spaceless ? { spaceless, tokens: [], text: text.replace(/\s+/g, "") } : { spaceless, tokens: text ? text.split(" ") : [], text };
}

function findPhrase(doc: Doc, phrase: Compiled, from = 0): Hit | null {
  if (doc.spaceless) {
    const at = doc.text.indexOf(phrase.text, from);
    return at < 0 ? null : { start: at, end: at + phrase.text.length };
  }
  const n = phrase.pieces.length;
  for (let i = from; i + n <= doc.tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < n; j++) {
      const piece = phrase.pieces[j];
      const token = doc.tokens[i + j];
      if (piece.stem ? !token.startsWith(piece.w) : token !== piece.w) {
        ok = false;
        break;
      }
    }
    if (ok) return { start: i, end: i + n };
  }
  return null;
}

type PhraseHit = Hit & { phrase: Compiled };

/// The earliest hit of any phrase; of two at the same place, the longer.
function bestHit(doc: Doc, phrases: Compiled[], from = 0): PhraseHit | null {
  let best: PhraseHit | null = null;
  for (const phrase of phrases) {
    const hit = findPhrase(doc, phrase, from);
    if (!hit) continue;
    if (!best || hit.start < best.start || (hit.start === best.start && hit.end - hit.start > best.end - best.start)) {
      best = { ...hit, phrase };
    }
  }
  return best;
}

/// Marks every token any of these phrases covers.
function markTokens(doc: Doc, phrases: Compiled[]): boolean[] {
  const mask = doc.tokens.map(() => false);
  if (doc.spaceless) return mask;
  for (const phrase of phrases) {
    let from = 0;
    for (;;) {
      const hit = findPhrase(doc, phrase, from);
      if (!hit) break;
      for (let i = hit.start; i < hit.end; i++) mask[i] = true;
      from = hit.start + 1;
    }
  }
  return mask;
}

type Prepared = {
  lexicon: Lexicon;
  acts: Array<[LexAct, Compiled[]]>;
  moveVerbs: Compiled[];
  times: Set<string>;
  places: Array<[PlaceId, Compiled[]]>;
  biomes: Array<[Zone, Compiled[]]>;
  biomeWords: Compiled[];
  danger: Compiled[];
  fillers: Compiled[];
  clauseBreaks: Set<string>;
  notTargets: Compiled[];
  targetFillers: Set<string>;
  catalog: Array<[string, Compiled[]]>;
  befriend: Compiled[];
};

const PREPARED = new WeakMap<Lexicon, Prepared>();

function compileAll(list: readonly string[] | undefined, spaceless: boolean): Compiled[] {
  return (list ?? []).flatMap((phrase) => {
    const compiled = compilePhrase(phrase, spaceless);
    return compiled ? [compiled] : [];
  });
}

function prepare(lexicon: Lexicon): Prepared {
  const hit = PREPARED.get(lexicon);
  if (hit) return hit;
  const sl = lexicon.spaceless === true;
  const words = (list: readonly string[]) => new Set(list.map((word) => normalizeOrderText(word)));
  const prepared: Prepared = {
    lexicon,
    acts: Object.entries(lexicon.acts).map(([act, phrases]) => [act as LexAct, compileAll(phrases, sl)]),
    moveVerbs: compileAll(lexicon.moveVerbs, sl),
    times: words(lexicon.times),
    places: Object.entries(lexicon.places).map(([id, phrases]) => [id as PlaceId, compileAll(phrases, sl)]),
    biomes: Object.entries(lexicon.biomes).map(([zone, phrases]) => [zone as Zone, compileAll(phrases, sl)]),
    biomeWords: compileAll(lexicon.biomeWords, sl),
    danger: compileAll(lexicon.danger, sl),
    fillers: compileAll(lexicon.fillers, sl),
    clauseBreaks: words(lexicon.clauseBreaks),
    notTargets: compileAll(lexicon.notTargets, sl),
    targetFillers: words(lexicon.targetFillers),
    catalog: Object.entries(lexicon.catalog ?? {}).map(([id, phrases]) => [id, compileAll(phrases, sl)]),
    befriend: compileAll(lexicon.befriend, sl),
  };
  PREPARED.set(lexicon, prepared);
  return prepared;
}

// ---------------------------------------------------------------------------------------------------------------------
// The parse

/// Acts a plain imperative may skip the turn read for (a harmless order needs no second opinion). Never a fight, a
/// travel to another habitat, a hunt or anything about mating: the read also gives the tone, and those decide on it.
const CONFIDENT_ACTS: ReadonlySet<string> = new Set([
  "spin", "jump", "roll", "circle", "rest", "sleep", "hide", "flee", "eat", "drink", "groom", "call", "look_out", "stay", "come",
  "follow_group", "join_group", "stay_apart", "welcome", "explore", "wander_off", "warn_group", "build_nest", "go_to", "play",
]);

/// First-person and question markers in languages written without spaces (Chinese, Japanese): talk, never a plain order.
const SPACELESS_TALK = /^(?:[我咱俺僕私]|わたし|ぼく|おれ|昨日|昨天|刚才|剛才)|(?:[吗嗎呢]|か)[?？]?$/u;

/// The most words a confident imperative has.
const CONFIDENT_WORDS_MOST = 9;
/// A confident imperative in a language written without spaces: this many characters at most.
const CONFIDENT_CHARS_MOST = 24;

export type PreParse = {
  order: RawOrder;
  /// Plain enough that the turn read need not be asked.
  confident: boolean;
  /// The lexicon that read it.
  lexicon: string;
};

export type PreParseOptions = {
  /// The chat's language name ("Spanish"): that lexicon is tried first.
  language?: string | null;
  /// The animal's own names in the chat (a nickname, its kind): not part of the order.
  names?: Array<string | null | undefined>;
  /// Whether a name is an animal kind (resolves a target or a danger's name); absent: any short noun is kept as written.
  knownKind?: ((name: string) => boolean) | null;
  /// The kind's own acts: a fixed act is turned into the kind's id for it, and its own catalog words are read.
  vocabulary?: OrderVocabulary | null;
  /// The chat offers `befriend` (lane F-BEFRIEND; ark-orders/befriend.ts: app flag ark_befriend with ties on): the lexicon's
  /// befriend phrases are read, and win over `approach`'s greetings. Absent or false: not read at all, the parse is what it was.
  befriend?: boolean;
};

/// A count in the clause: digits, or number words ("ten", "twenty five"); 1..50.
function countIn(p: Prepared, doc: Doc, to: number): number | undefined {
  if (doc.spaceless) {
    const digits = /\d{1,3}/.exec(doc.text);
    if (digits) return clampCount(Number(digits[0]));
    for (const [word, value] of Object.entries(p.lexicon.numbers).sort((a, b) => b[0].length - a[0].length)) {
      if (doc.text.includes(word)) return clampCount(value);
    }
    return undefined;
  }
  for (let i = 0; i < to; i++) {
    const token = doc.tokens[i];
    if (/^\d{1,3}$/.test(token)) return clampCount(Number(token));
    const value = p.lexicon.numbers[token];
    if (value === undefined) continue;
    // A tens word or ten, then a ones word, adds ("twenty five", "dix sept", "vinte e cinco", "on iki").
    if (value >= 10 && value % 10 === 0) {
      let j = i + 1;
      // (A joiner may also be the language's "and": the clause break after the ten; the count still reads on.)
      if (j < doc.tokens.length && NUMBER_JOINERS.has(doc.tokens[j])) j++;
      const next = j < doc.tokens.length ? p.lexicon.numbers[doc.tokens[j]] : undefined;
      if (next !== undefined && next >= 1 && next < 10) return clampCount(value + next);
    }
    return clampCount(value);
  }
  return undefined;
}

/// Words between a tens word and its ones word in some languages ("vinte e cinco", "veinte y cinco", "vingt et un").
const NUMBER_JOINERS: ReadonlySet<string> = new Set(["e", "y", "et", "und", "en", "i"]);

/// Words that join a bare verb of going to what is really ordered ("go and hide", "ve y descansa", "geh und trink").
const ORDER_JOINERS: ReadonlySet<string> = new Set(["and", "then", "e", "y", "et", "und", "en", "dan", "lalu", "ve"]);

function clampCount(n: number): number | undefined {
  return Number.isFinite(n) && n >= 1 ? Math.min(ORDER_COUNT_MOST, Math.round(n)) : undefined;
}

type Found = { act: string; start: number; end: number };

function parseWith(p: Prepared, message: string, options: PreParseOptions): PreParse | null {
  const lexicon = p.lexicon;
  const sl = lexicon.spaceless === true;
  const doc = docOf(message, sl);
  const length = sl ? doc.text.length : doc.tokens.length;
  if (length === 0) return null;
  const question = /[?？]/.test(message);
  const vocabulary = options.vocabulary ?? null;

  // The kind's own acts by their words: play, hunt, court, challenge, and its own moves by the words of their ids.
  const own: Array<{ id: string; phrases: Compiled[] }> = [];
  if (vocabulary) {
    for (const [id, phrases] of p.catalog) {
      if (vocabulary.catalog.some((act) => act.id === id)) own.push({ id, phrases });
    }
    for (const act of vocabulary.catalog) {
      if (["play", "hunt", "court", "challenge"].includes(act.id) || vocabulary.stands[act.id]) continue;
      const parts = act.id.replace(/^defence\./, "").split("_").filter(Boolean);
      own.push({ id: act.id, phrases: compileAll([parts.join(" "), ...parts.filter((w) => w.length >= 5).map((w) => `${w}*`)], sl) });
    }
  }

  // The first act by its words: the earliest; of two at the same place, the longer.
  let first: Found | null = null;
  const consider = (act: string, hit: Hit | null) => {
    if (!hit) return;
    if (!first || hit.start < first.start || (hit.start === first.start && hit.end - hit.start > first.end - first.start)) {
      first = { act, start: hit.start, end: hit.end };
    }
  };
  // (befriend first: at the same place and length as an `approach` greeting, the first considered stays.)
  if (options.befriend === true && p.befriend.length > 0) consider("befriend", bestHit(doc, p.befriend));
  for (const [act, phrases] of p.acts) consider(act, bestHit(doc, phrases));
  for (const { id, phrases } of own) consider(id, bestHit(doc, phrases));
  const firstAct = first as Found | null;
  const danger = bestHit(doc, p.danger);
  const move = bestHit(doc, p.moveVerbs);

  // The first clause ends at the first break word after the order began.
  const begins = Math.min(...[firstAct?.start, danger?.start, move?.start].filter((n): n is number => n !== undefined), length);
  let clauseEnd = length;
  if (!sl) {
    for (let i = begins + 1; i < doc.tokens.length; i++) {
      if (p.clauseBreaks.has(doc.tokens[i])) {
        // VOICE-CONTROL (2026-12-22): "go and hide", "run then rest" said aloud are one order: a joining word straight after a
        // bare verb of going (nothing ordered yet, more words to come) does not end the clause.
        if (
          move && move.start === begins && move.end === i && ORDER_JOINERS.has(doc.tokens[i]) && i + 1 < doc.tokens.length &&
          !(firstAct && firstAct.start < i) && !(danger && danger.start < i)
        ) continue;
        clauseEnd = i;
        break;
      }
    }
  }
  const within = (hit: Hit | null) => hit !== null && hit.start < clauseEnd;

  // Places and habitats in the clause: the earliest, the longer of two at the same place.
  const earliest = <T extends string>(list: Array<[T, Compiled[]]>): { id: T; hit: Hit } | null => {
    let best: { id: T; hit: Hit } | null = null;
    for (const [id, phrases] of list) {
      const hit = bestHit(doc, phrases);
      if (!hit || hit.start >= clauseEnd) continue;
      if (!best || hit.start < best.hit.start || (hit.start === best.hit.start && hit.end - hit.start > best.hit.end - best.hit.start)) {
        best = { id, hit };
      }
    }
    return best;
  };
  const placeFound = earliest(p.places);
  const zoneFound = earliest(p.biomes);
  const place = placeFound?.id;
  const zone = zoneFound?.id;
  // A habitat word wins over a place word only when they say "biome"/"habitat", or name no place, or say it first.
  const wantsBiome = zone !== undefined &&
    (bestHit(doc, p.biomeWords) !== null || place === undefined || (zoneFound!.hit.start < placeFound!.hit.start));
  const count = countIn(p, doc, clauseEnd);

  let act: string | null = null;
  let verb = "";
  let target: string | undefined;
  let claim: RawOrder["claim"];
  let tone: RawOrder["tone"] = "neutral";
  let used: Hit = { start: 0, end: 0 };
  const said = (hit: Hit) => (sl ? doc.text.slice(hit.start, hit.end) : doc.tokens.slice(hit.start, hit.end).join(" "));

  const actHere = within(firstAct) ? firstAct : null;
  const aimed = actHere?.act === "fight" || actHere?.act === "approach" || actHere?.act === "befriend";

  if (within(danger) && !aimed) {
    // A warning: a danger is claimed, with the predator's name when one is said.
    act = "warn_group";
    verb = said(danger!);
    claim = { kind: "danger", ...predatorOf(p, doc, danger!, clauseEnd, options) };
    tone = "kind";
    used = danger!;
  } else if (actHere?.act === "warn_group") {
    act = "warn_group";
    verb = said(actHere);
    claim = { kind: "danger", ...predatorOf(p, doc, actHere, clauseEnd, options) };
    tone = "kind";
    used = actHere;
  } else if (
    within(move) && (place !== undefined || zone !== undefined) &&
    (!actHere || ["flee", "come", "explore", "wander_off", "stay"].includes(actHere.act)) && move!.start <= (actHere?.start ?? Infinity)
  ) {
    // Going somewhere: a place in its own surroundings, or a habitat.
    act = wantsBiome ? "go_to_biome" : "go_to";
    used = { start: move!.start, end: Math.max(move!.end, (wantsBiome ? zoneFound?.hit.end : placeFound?.hit.end) ?? 0) };
    verb = said(move!);
  } else if (actHere) {
    act = actHere.act;
    verb = said(actHere);
    used = actHere;
    if (act === "come" && place !== undefined && place !== "me") act = "go_to";
    if (act === "fight" || act === "approach" || act === "hunt" || act === "challenge" || act === "befriend") {
      const found = targetOf(p, doc, actHere.end, clauseEnd, options);
      // A fight, an approach or a hello needs a kind to go at: a person, a pronoun or nothing is not an order to the animal.
      if ((act === "fight" || act === "approach" || act === "befriend") && (found === "blocked" || found === null)) return null;
      if (found !== "blocked" && found !== null) target = found;
      if (act === "fight") tone = "harmful";
      if (act === "befriend") tone = "kind";
    }
  } else if (within(move) && (place !== undefined || zone !== undefined)) {
    act = wantsBiome ? "go_to_biome" : "go_to";
    verb = said(move!);
    used = { start: move!.start, end: Math.max(move!.end, (wantsBiome ? zoneFound?.hit.end : placeFound?.hit.end) ?? 0) };
  }
  if (!act) return null;

  // The kind's own id for a fixed act (groom -> groom_self).
  const fixedAct = act;
  if (vocabulary?.stands[act]) act = vocabulary.stands[act];

  // The read of the rest of the message.
  let leftover = 0;
  let later = false;
  if (!sl) {
    const names = new Set((options.names ?? []).flatMap((n) => normalizeOrderText(n ?? "").split(" ")).filter((w) => w.length >= 2));
    const filler = markTokens(doc, p.fillers);
    const moving = markTokens(doc, p.moveVerbs);
    const plain = (i: number) =>
      names.has(doc.tokens[i]) || filler[i] || moving[i] || p.targetFillers.has(doc.tokens[i]) || /^\d+$/.test(doc.tokens[i]) ||
      p.times.has(doc.tokens[i]) || p.lexicon.numbers[doc.tokens[i]] !== undefined;
    // An imperative begins with the order: nothing but filler (please, can you, the animal's name) before it. A warning
    // may come after what it warns of ("a lion! watch out").
    if (act !== "warn_group") {
      for (let i = 0; i < used.start; i++) if (!plain(i)) return null;
    }
    const targetWords = new Set([...(target?.split(" ") ?? []), ...(claim?.predator?.split(" ") ?? [])]);
    for (let i = 0; i < doc.tokens.length; i++) {
      if (i >= used.start && i < Math.max(used.end, used.start + 1)) {
        // (Between the going and the place only plain words belong to the order: "go on, tell me more" was a sure order to come over,
        // and nobody read it again, 26 December.)
        const between = (fixedAct === "go_to" || fixedAct === "go_to_biome") && move !== null && used.start === move.start && i >= move.end &&
          !(placeFound && i >= placeFound.hit.start && i < placeFound.hit.end) && !(zoneFound && i >= zoneFound.hit.start && i < zoneFound.hit.end);
        if (!between || plain(i)) continue;
        leftover++;
        continue;
      }
      if (placeFound && i >= placeFound.hit.start && i < placeFound.hit.end) continue;
      if (zoneFound && i >= zoneFound.hit.start && i < zoneFound.hit.end) continue;
      if (targetWords.has(doc.tokens[i]) || plain(i)) continue;
      leftover++;
    }
    // Another act after the first clause.
    for (const [other, phrases] of p.acts) {
      if (other === fixedAct) continue;
      const hit = bestHit(doc, phrases, clauseEnd);
      if (hit) later = true;
    }
  } else if ((act !== "warn_group" && used.start > 8) || SPACELESS_TALK.test(doc.text)) {
    // No word boundaries to check a lead by: an order begins the message, and a first person ("我先去睡觉了", "昨日川に
    // 行ってきた") or a question particle (吗, 呢, か) is talk, not an order.
    leftover = 3;
  }
  const words = sl ? doc.text.length : doc.tokens.length;
  const confident = !question && !later && clauseEnd === length && leftover === 0 &&
    words <= (sl ? CONFIDENT_CHARS_MOST : CONFIDENT_WORDS_MOST) &&
    (CONFIDENT_ACTS.has(fixedAct) || own.some((entry) => entry.id === act && entry.id === "play")) &&
    (fixedAct !== "go_to" || place !== undefined);

  const placeOut: PlaceId | undefined = act === "come" ? "me" : act === "go_to" || act === "join_group" || act === "follow_group" ? place : undefined;
  const order: RawOrder = {
    act,
    ...(verb ? { verb: verb.split(" ").slice(0, 4).join(" ") } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(placeOut ? { place: placeOut } : {}),
    ...(act === "go_to_biome" && zone ? { biome: zone } : {}),
    ...(target ? { target } : {}),
    ...(claim ? { claim } : {}),
    tone,
    from: "words",
  };
  return { order, confident, lexicon: lexicon.code };
}

/// What a fight, an approach or a hunt is aimed at: the words after the verb (minus "that", "the", "big" ...). Null when
/// there are none, "blocked" when it is a person or a pronoun (never read as an order to the animal).
function targetOf(p: Prepared, doc: Doc, from: number, to: number, options: PreParseOptions): string | null | "blocked" {
  if (doc.spaceless) {
    const rest = doc.text.slice(from, to).slice(0, 8);
    return rest || null;
  }
  const kept: string[] = [];
  for (let i = from; i < to; i++) {
    const token = doc.tokens[i];
    if (p.clauseBreaks.has(token)) break;
    if (p.targetFillers.has(token) || /^\d+$/.test(token) || p.times.has(token) || p.lexicon.numbers[token] !== undefined) continue;
    kept.push(token);
    if (kept.length >= 3) break;
  }
  if (kept.length === 0) return null;
  const barred = markTokens({ ...doc, tokens: kept }, p.notTargets);
  if (barred.some(Boolean)) return "blocked";
  // The longest tail that is a kind's name, else what was said.
  if (options.knownKind) {
    for (let k = 0; k < kept.length; k++) {
      const name = kept.slice(k).join(" ");
      if (options.knownKind(name)) return name;
    }
    const last = kept[kept.length - 1];
    if (options.knownKind(last)) return last;
  }
  return kept.join(" ");
}

/// The predator a warning names: "watch out there's a lion", "careful of the polar bear", "lion! watch out".
function predatorOf(p: Prepared, doc: Doc, hit: Hit, to: number, options: PreParseOptions): { predator?: string } {
  if (doc.spaceless) return {};
  const filler = markTokens(doc, p.fillers);
  const dangerWords = markTokens(doc, p.danger);
  const pool: string[] = [];
  const take = (from: number, end: number) => {
    for (let i = from; i < end; i++) {
      const token = doc.tokens[i];
      if (p.clauseBreaks.has(token)) break;
      if (p.targetFillers.has(token) || filler[i] || dangerWords[i] || /^\d+$/.test(token)) continue;
      pool.push(token);
    }
  };
  take(hit.end, to);
  if (pool.length === 0) take(0, hit.start);
  const near = pool.slice(-3);
  if (near.length === 0) return {};
  if (options.knownKind) {
    for (let k = 0; k < near.length; k++) {
      const name = near.slice(k).join(" ");
      if (options.knownKind(name)) return { predator: name };
    }
    return {};
  }
  return { predator: near[0] };
}

/// The order a short message gives, or null. The chat's own language is read first, then English: another Latin-script
/// language is never tried (its everyday words are English words too: Spanish "come" is "eat", "stop" is a word in many).
/// A message in a script English is not written in (Japanese, Chinese, Korean, Russian) is read by that script's languages.
export function preParseOrder(message: string, options: PreParseOptions = {}): PreParse | null {
  const text = (message ?? "").trim();
  if (!text || text.length > 200) return null;
  const first = lexiconCodeOf(options.language ?? null);
  for (const lexicon of lexiconsFor(text, first)) {
    const parsed = parseWith(prepare(lexicon), text, options);
    // English read in a chat that has its own language is a guess ("come stai?" is not an order): never plain enough to skip the read.
    if (parsed) return lexicon.code === "en" && first && first !== "en" ? { ...parsed, confident: false } : parsed;
  }
  return null;
}

/// The lexicons a message is read by, the chat's own language first (see preParseOrder).
function lexiconsFor(text: string, first: string | null): Lexicon[] {
  const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(text);
  const hasCyrillic = /[\u0400-\u04ff]/u.test(text);
  const latinOnly = !hasCjk && !hasCyrillic;
  return [...lexicons()]
    .filter((lexicon) => {
      const cyrillic = lexicon.code === "ru" || lexicon.code === "uk";
      if (latinOnly) return lexicon.code === first || lexicon.code === "en";
      // A script a language is not written in reads nothing of it.
      if (lexicon.code === "en") return false;
      if (lexicon.spaceless === true) return hasCjk;
      if (lexicon.code === "ko") return hasCjk;
      return cyrillic ? hasCyrillic : false;
    })
    .sort((a, b) => rank(a.code, first) - rank(b.code, first));
}

/// The most words a message that may be an order has (longer is talk).
const MAYBE_WORDS_MOST = 18;
const MAYBE_CHARS_MOST = 60;

/// VOICE-CONTROL (2026-12-22): whether a short message MAY be telling the animal to do something: any act, verb of going or
/// danger word of its language anywhere in it ("hey why don't you go hide", "I think you should rest", "do you like to
/// hide?"). Far looser than preParseOrder and never an order by itself: a live call uses it to decide whether a small model
/// reads the sentence (call-order-read.ts), since a call has no turn read. Words only, no model.
///
/// `long`: the text is something the ANIMAL said (it may be several sentences): only its last 400 characters are read, and no
/// length is too long. Used to tell whether a bare "yes" may be answering an offer to do something (saysOnlyYes).
export function mayBeOrder(message: string, options: { language?: string | null; long?: boolean } = {}): boolean {
  const whole = (message ?? "").trim();
  const text = options.long ? whole.slice(-400) : whole;
  if (!text || text.length > 400 || (!options.long && text.length > 200)) return false;
  for (const lexicon of lexiconsFor(text, lexiconCodeOf(options.language ?? null))) {
    const p = prepare(lexicon);
    const doc = docOf(text, lexicon.spaceless === true);
    if (!options.long && (doc.spaceless ? doc.text.length > MAYBE_CHARS_MOST : doc.tokens.length > MAYBE_WORDS_MOST)) continue;
    if (bestHit(doc, p.danger) || bestHit(doc, p.moveVerbs) || bestHit(doc, p.befriend)) return true;
    if (p.acts.some(([, phrases]) => bestHit(doc, phrases) !== null)) return true;
    if (p.catalog.some(([, phrases]) => bestHit(doc, phrases) !== null)) return true;
  }
  return false;
}

/// The most words a bare yes has ("yeah do that", "ok go on then", "yes please").
const YES_WORDS_MOST = 6;

/// VOICE-CONTROL (2026-12-22): whether a short message is nothing but its language's filler words ("yes please", "ok do that",
/// "sure, go on"): by itself it orders nothing, but said right after the animal offered to do something it is a yes to that. A
/// call asks its small read (call-order-read.ts, which is given the animal's last line) only then. A question ("really?", "why?")
/// or any word that carries meaning of its own is not one. Languages written without spaces are not read (no word boundaries).
export function saysOnlyYes(message: string, options: { language?: string | null; names?: Array<string | null | undefined> } = {}): boolean {
  const text = (message ?? "").trim();
  if (!text || text.length > 60 || /[?？]/.test(text)) return false;
  const names = new Set((options.names ?? []).flatMap((n) => normalizeOrderText(n ?? "").split(" ")).filter((w) => w.length >= 2));
  for (const lexicon of lexiconsFor(text, lexiconCodeOf(options.language ?? null))) {
    if (lexicon.spaceless === true) continue;
    const p = prepare(lexicon);
    const doc = docOf(text, false);
    if (doc.tokens.length === 0 || doc.tokens.length > YES_WORDS_MOST) continue;
    const filler = markTokens(doc, p.fillers);
    if (doc.tokens.every((token, i) => filler[i] || names.has(token))) return true;
  }
  return false;
}

function rank(code: string, first: string | null): number {
  return code === first ? 0 : code === "en" ? 1 : 2;
}
