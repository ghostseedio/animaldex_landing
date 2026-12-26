/**
 * @mention orders on the web (the owner's request 2026-12-18, iOS first; contract: AnimalDex audits/friendship/CONTRACT-MENTIONS.md;
 * the web-match pass 2026-12-19, a port of `ArkMention.swift`). A card or a Discover post has an "@ Mention" button. The person picks
 * one of their own animals, its chat opens with `@Token ` already in the message bar, and what they write after it ("make friends with
 * @Duck") goes through the normal Orders flow: the animal decides, the Ark acts, an order card and its replay come back.
 *
 * The token is cosmetic. The chat request carries the structured `mentions` (one entry per token still in the words), and the server
 * looks the target up itself from `capture_id`; it never trusts the owner, species or Ark animal the app says. This file is the model
 * and the text rules only (no UI, no network).
 */

export type ArkMention = {
    /** `@KingTheLion`: cosmetic, and what is looked for in the words. */
    token: string;
    /** The mentioned animal's card. */
    captureId: string;
    /** Its Ark animal, when the app knows it is aboard (the server looks it up itself). */
    arkAnimalId: string | null;
    speciesProfileId: string | null;
    owner: "own" | "other";
};

/** One @mention as the chat request carries it (ids in lower case, an explicit null where the contract says "or null"). */
export type ArkMentionWire = {token: string; capture_id: string; ark_animal_id: string | null; species_profile_id: string | null; owner: "own" | "other"};

export function mentionWire(mention: ArkMention): ArkMentionWire {
    return {
        token: mention.token,
        capture_id: mention.captureId.toLowerCase(),
        ark_animal_id: mention.arkAnimalId ? mention.arkAnimalId.toLowerCase() : null,
        species_profile_id: mention.speciesProfileId ? mention.speciesProfileId.toLowerCase() : null,
        owner: mention.owner
    };
}

/** One tap-to-insert idea under the message bar: the words are already in the reader's language and already carry the token. */
export type ArkMentionHint = {id: string; words: string};

/** An order already written for the message bar, and the act it is (`order_act`), as long as its words are sent as they stand. */
export type ArkMentionLead = {words: string; orderAct: string};

/** What a chat opened from "@ Mention" starts with: the mention, the ideas under the bar, and from "Battle" the order itself. */
export type ArkMentionOpening = {mention: ArkMention; hints: ArkMentionHint[]; lead?: ArkMentionLead};

/** The order "Battle" writes: the website's own sentence for it (`aroundHunt`, "hunt @Duck"). Never sent by itself. */
export function battleLead(token: string, hunt: string): ArkMentionLead {
    return {words: hunt.replace("{token}", token), orderAct: "fight"};
}

/** What stands in the message bar when the chat opens: the written order, else the token alone. */
export function mentionOpeningText(opening: ArkMentionOpening): string {
    return `${opening.lead?.words ?? opening.mention.token} `;
}

/** What the server's `mention-suggestions` read says for one pair of animals: example orders, or, when the two cannot meet now, why. */
export type ArkMentionSuggestions = {hints: ArkMentionHint[]; note: string | null};

/**
 * What the chat shows until the server's read (`mention-suggestions`: a predator's chase and hunt, a prey animal's flee and warn, a
 * friendly kind's befriend and play) arrives, or when it cannot be reached: three plain orders every animal's vocabulary reads.
 */
export function mentionFallbackHints(token: string, words: {friends: string; follow: string; flee: string}): ArkMentionHint[] {
    const fill = (template: string) => template.replace("{token}", token);
    return [
        {id: "befriend", words: fill(words.friends)},
        {id: "follow", words: fill(words.follow)},
        {id: "flee", words: fill(words.flee)}
    ];
}

// MARK: The token

/** The server reads `@` then 1-40 letters or digits (any script), so nothing else goes in. */
export const MENTION_TOKEN_MAX = 40;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The words of a name, each starting with a capital: apostrophes join ("King's" is "Kings"), everything else that is not a letter or a digit divides. */
function nameWords(name: string): string[] {
    const words: string[] = [];
    let current = "";
    for (const character of name.normalize("NFC")) {
        if (LETTER_OR_DIGIT.test(character)) {
            current += character;
        } else if (character === "'" || character === "\u2019") {
            continue;
        } else if (current) {
            words.push(current);
            current = "";
        }
    }
    if (current) words.push(current);
    return words.map((word) => {
        const [first, ...rest] = Array.from(word);
        return first.toLocaleUpperCase() + rest.join("");
    });
}

/**
 * `@LunaTheGrayWolf` for "Luna" the Gray Wolf, `@AmericanBadger` for a badger with no name: the name with spaces and punctuation taken
 * out, in CamelCase. "The" is English in every language, so a token reads the same wherever it is typed.
 */
export function mentionToken(nickname: string | null | undefined, animalName: string): string {
    const nick = (nickname ?? "").trim();
    const animal = animalName.trim();
    const parts = nick && nick.toLocaleLowerCase() !== animal.toLocaleLowerCase()
        ? [...nameWords(nick), "The", ...nameWords(animal)]
        : nameWords(animal);
    let body = parts.join("");
    if (Array.from(body).length === 0) body = "Animal";
    if (Array.from(body).length > MENTION_TOKEN_MAX) body = Array.from(body).slice(0, MENTION_TOKEN_MAX).join("");
    return `@${body}`;
}

/** `@Duck` -> `@Duck_4f2a`: the card's own letters, for two mentions that would read the same. */
export function mentionTokenWithSuffix(token: string, captureId: string): string {
    return `${token}_${captureId.toLowerCase().replace(/-/g, "").slice(0, 4)}`;
}

// MARK: The words in the message bar

/** Whether a character can be part of a name: `@Duck` is not in `@Ducky`, nor in `mail@Duck`. */
function isWordCharacter(character: string): boolean {
    return LETTER_OR_DIGIT.test(character) || character === "_";
}

/** Where `token` stands as a whole word in `text`, as character offsets (a character is a code point). */
export function mentionOffsets(token: string, text: readonly string[]): Array<[number, number]> {
    const wanted = Array.from(token);
    const found: Array<[number, number]> = [];
    if (wanted.length === 0 || text.length < wanted.length) return found;
    let index = 0;
    while (index + wanted.length <= text.length) {
        let same = true;
        for (let at = 0; at < wanted.length; at += 1) {
            if (text[index + at] !== wanted[at]) {
                same = false;
                break;
            }
        }
        if (same) {
            const end = index + wanted.length;
            const before = index === 0 || !isWordCharacter(text[index - 1]);
            const after = end === text.length || !isWordCharacter(text[end]);
            if (before && after) {
                found.push([index, end]);
                index = end;
                continue;
            }
        }
        index += 1;
    }
    return found;
}

export function mentionInText(token: string, text: string): boolean {
    return mentionOffsets(token, Array.from(text)).length > 0;
}

/** The mentions whose token is still in the words, one per card: what a message sends. */
export function mentionsToSend(mentions: readonly ArkMention[], text: string): ArkMention[] {
    const characters = Array.from(text);
    const seen = new Set<string>();
    return mentions.filter((mention) => {
        if (mentionOffsets(mention.token, characters).length === 0) return false;
        const id = mention.captureId.toLowerCase();
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
}

/**
 * After an edit (`old` became `next`): a mention whose token is no longer whole is dropped, and when the edit was a deletion into the
 * token, what is left of the token goes with it (the token is one piece, as a pill is: one tap of delete takes it, not a letter of it).
 * Typing inside a token, or replacing it, drops the mention and leaves the words as they are.
 */
export function reconcileMentions(old: string, next: string, mentions: readonly ArkMention[]): {text: string; mentions: ArkMention[]} {
    if (mentions.length === 0) return {text: next, mentions: []};
    const oldCharacters = Array.from(old);
    const newCharacters = Array.from(next);
    // The part of the words that changed: what they share at the start and at the end is not it.
    let prefix = 0;
    while (prefix < oldCharacters.length && prefix < newCharacters.length && oldCharacters[prefix] === newCharacters[prefix]) prefix += 1;
    let suffix = 0;
    while (
        suffix < oldCharacters.length - prefix
        && suffix < newCharacters.length - prefix
        && oldCharacters[oldCharacters.length - 1 - suffix] === newCharacters[newCharacters.length - 1 - suffix]
    ) suffix += 1;
    const removedStart = prefix;
    const removedEnd = oldCharacters.length - suffix;
    const insertedCount = newCharacters.length - prefix - suffix;
    const isPureDeletion = insertedCount === 0 && removedEnd > removedStart;

    const kept: ArkMention[] = [];
    const leftovers: Array<[number, number]> = [];
    for (const mention of mentions) {
        if (mentionOffsets(mention.token, newCharacters).length > 0) {
            kept.push(mention);
            continue;
        }
        if (!isPureDeletion) continue;
        for (const [from, to] of mentionOffsets(mention.token, oldCharacters)) {
            const overlap = Math.max(0, Math.min(to, removedEnd) - Math.max(from, removedStart));
            if (overlap <= 0 || overlap >= to - from) continue;
            // What is left of it sits together, from where the deletion began (or where the token did).
            const start = Math.min(from, removedStart);
            let leftover: [number, number] = [start, start + (to - from - overlap)];
            if (leftover[1] > newCharacters.length) continue;
            // The space that followed it goes too, unless words stand before it.
            if (leftover[1] < newCharacters.length && newCharacters[leftover[1]] === " " && (leftover[0] === 0 || newCharacters[leftover[0] - 1] === " ")) {
                leftover = [leftover[0], leftover[1] + 1];
            }
            leftovers.push(leftover);
        }
    }
    const text = [...newCharacters];
    for (const [from, to] of leftovers.sort((a, b) => b[0] - a[0])) {
        if (to <= text.length) text.splice(from, to - from);
    }
    return {text: text.join(""), mentions: kept};
}

/**
 * An idea tapped under the bar: its words replace a message that is only the token, else they follow what is there. An idea that does
 * not say the token keeps it in front.
 */
export function addMentionIdea(words: string, text: string, mentions: readonly ArkMention[]): string {
    const ideas = words.trim();
    if (!ideas) return text;
    const rest = Array.from(text);
    for (const mention of mentions) {
        for (const [from, to] of mentionOffsets(mention.token, rest).reverse()) rest.splice(from, to - from);
    }
    const isOnlyTheToken = rest.join("").trim() === "";
    const ideasSayIt = mentions.some((mention) => mentionInText(mention.token, ideas));
    if (isOnlyTheToken && ideasSayIt) return `${ideas} `;
    const head = text.trim();
    return head === "" ? `${ideas} ` : `${head} ${ideas} `;
}

// MARK: What a message sent, kept for its retry

const OUTBOX_LIMIT = 40;
const outbox = new Map<string, ArkMention[]>();

/** The mentions each message went with, by its request id: a retry (the same request id, so it is never charged twice) sends the same ones. Kept for the session. */
export const mentionOutbox = {
    remember(requestId: string, mentions: readonly ArkMention[]) {
        if (mentions.length === 0) {
            outbox.delete(requestId);
            return;
        }
        outbox.delete(requestId);
        outbox.set(requestId, [...mentions]);
        while (outbox.size > OUTBOX_LIMIT) {
            const oldest = outbox.keys().next().value;
            if (oldest === undefined) break;
            outbox.delete(oldest);
        }
    },
    mentions(requestId: string): ArkMention[] {
        return outbox.get(requestId) ?? [];
    }
};

// MARK: The server's read

/** `mention-suggestions` (`{ok:true, suggestions:[{text}], reason:{text}|null}`): the chips, or the reason in words. Null when it cannot be used (off, 404, any failure). */
export function decodeMentionSuggestions(raw: unknown): ArkMentionSuggestions | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row || row.ok !== true) return null;
    const hints: ArkMentionHint[] = [];
    const seen = new Set<string>();
    if (Array.isArray(row.suggestions)) {
        row.suggestions.forEach((item, index) => {
            const entry = item && typeof item === "object" ? item as Record<string, unknown> : null;
            const text = typeof entry?.text === "string" ? entry.text.trim() : "";
            if (!text || seen.has(text)) return;
            seen.add(text);
            const act = typeof entry?.act === "string" && entry.act ? entry.act : String(index);
            hints.push({id: `${act}-${index}`, words: text});
        });
    }
    const reason = row.reason && typeof row.reason === "object" ? (row.reason as Record<string, unknown>).text : null;
    const note = typeof reason === "string" && reason.trim() ? reason.trim() : null;
    if (hints.length === 0 && !note) return null;
    return {hints: hints.slice(0, 6), note};
}

// MARK: The list "Battle" opens

/** Where the animal of the post is; `unknown` also for a word this page does not know. */
export type AttackState = "here" | "not_aboard" | "gone" | "resting" | "kept" | "unknown";
const ATTACK_STATES: readonly AttackState[] = ["here", "not_aboard", "gone", "resting", "kept", "unknown"];

/** One of the reader's own animals. `distanceM` or `reach` null: not known, so neither metres nor "too far" is said. */
export type AttackAnimal = {captureId: string; name: string; kindName: string | null; speciesProfileId: string; distanceM: number | null; reach: boolean | null};
export type AttackRoster = {state: AttackState; note: string | null; animals: AttackAnimal[]};

const CARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `mention-suggestions` asked with `roster: true`, in the server's order. A row it cannot read is left out; null when the answer cannot be used. */
export function decodeAttackRoster(raw: unknown): AttackRoster | null {
    const answer = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!answer || answer.ok !== true || !Array.isArray(answer.animals)) return null;
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const seen = new Set<string>();
    const animals = answer.animals.flatMap((item): AttackAnimal[] => {
        const row = item && typeof item === "object" ? item as Record<string, unknown> : null;
        const captureId = text(row?.capture_id).toLowerCase();
        const speciesProfileId = text(row?.species_profile_id).toLowerCase();
        const kindName = text(row?.kind_name) || null;
        const name = text(row?.name) || kindName;
        if (!row || !CARD_ID.test(captureId) || !speciesProfileId || !name || seen.has(captureId)) return [];
        seen.add(captureId);
        const distance = row.distance_m;
        return [{
            captureId,
            name,
            kindName,
            speciesProfileId,
            distanceM: typeof distance === "number" && Number.isFinite(distance) && distance >= 0 ? Math.round(distance) : null,
            reach: typeof row.reach === "boolean" ? row.reach : null
        }];
    });
    return {state: ATTACK_STATES.find((known) => known === answer.state) ?? "unknown", note: text(answer.note) || null, animals};
}

/** The same answer as the page's own route passes it on. */
export function attackRosterWire(roster: AttackRoster) {
    return {
        ok: true,
        state: roster.state,
        note: roster.note,
        animals: roster.animals.map((row) => ({capture_id: row.captureId, name: row.name, kind_name: row.kindName, species_profile_id: row.speciesProfileId, distance_m: row.distanceM, reach: row.reach}))
    };
}

/** How far a row's animal is, in the reader's words; null where it is not known. */
export function attackReachLine(row: Pick<AttackAnimal, "distanceM" | "reach">, words: {near: string; tooFar: string}): {text: string; tooFar: boolean} | null {
    if (row.distanceM === null || row.reach === null) return null;
    return {text: (row.reach ? words.near : words.tooFar).replace("{m}", String(row.distanceM)), tooFar: !row.reach};
}

/** The one animal whose chat opens with no question asked: the only one in the list, unless it is too far away. */
export function attackOnly(animals: readonly AttackAnimal[]): AttackAnimal | null {
    return animals.length === 1 && animals[0].reach !== false ? animals[0] : null;
}
