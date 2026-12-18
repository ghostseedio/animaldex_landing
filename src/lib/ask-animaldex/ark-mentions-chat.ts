/**
 * @mention orders, the web chat's half (the web-match pass, 2026-12-19; the apps' `_shared/ark-orders/mentions.ts`, CONTRACT-MENTIONS).
 * The chat request carries the cards the person mentioned (`mentions`: `{token, capture_id, ...}`). The server reads only the token
 * (it must be in the message as a word of its own) and the card id, has the database re-resolve each card to its Ark animal
 * (`voyage_mention_targets_v1`: nothing the client said is trusted but the card id) and tells the animal, in its turn guide, WHO each
 * tag is (the public name and kind, never a username or an id) and whether it can be reached now, so it answers honestly: "I can't see
 * the duck anywhere on the Ark". Gated by the app switch `ark_mentions` on the database side (`reason: "off"`: nothing is read, the
 * turn is byte-identical to one without the field). Aimed orders (the plan's `target_animal_id`) are the apps' function's; on the web
 * the animal is only told who the tag is.
 *
 * Pure apart from the `rpc` it is handed.
 */

/** At most this many mentions in one message are read (the rest are ignored). */
export const MENTIONS_MOST = 3;
/** A token: `@` then letters / digits (any script), an optional `_` + 2-8 letters or digits suffix (a collision breaker). */
export const TOKEN_RE = /^@[\p{L}\p{N}]{1,40}(?:_[\p{L}\p{N}]{2,8})?$/u;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MentionInput = {token: string; captureId: string};

/** The token as letters and digits only, lower case ("@Duck_4f2a" -> "duck4f2a"). */
export function tokenKey(text: string | null | undefined): string {
    return (text ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Is the token in the message as a word of its own (case-insensitive; "@Duck" in "chase @duck!" but not in "@Ducky")? */
export function tokenInText(token: string, message: string): boolean {
    const text = message.normalize("NFKC").toLowerCase();
    const wanted = token.normalize("NFKC").toLowerCase();
    let at = text.indexOf(wanted);
    while (at >= 0) {
        const after = text.slice(at + wanted.length, at + wanted.length + 1);
        if (!after || !/[\p{L}\p{N}_]/u.test(after)) return true;
        at = text.indexOf(wanted, at + 1);
    }
    return false;
}

/**
 * The request's `mentions`, as far as the server will use them: each a token that is in the message and a card id; the client's
 * ark_animal_id / species_profile_id / owner are dropped unread. Duplicates (the same card or the same token) are kept once; at most three.
 */
export function mentionsFromRequest(value: unknown, message: string): MentionInput[] {
    if (!Array.isArray(value) || !message) return [];
    const out: MentionInput[] = [];
    const seen = new Set<string>();
    for (const item of value.slice(0, 10)) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const row = item as Record<string, unknown>;
        const token = typeof row.token === "string" ? row.token.trim() : "";
        const captureId = typeof row.capture_id === "string" ? row.capture_id.trim().toLowerCase() : "";
        if (!TOKEN_RE.test(token) || !UUID_RE.test(captureId) || !tokenInText(token, message)) continue;
        const key = tokenKey(token);
        if (seen.has(key) || seen.has(captureId)) continue;
        seen.add(key);
        seen.add(captureId);
        out.push({token, captureId});
        if (out.length >= MENTIONS_MOST) break;
    }
    return out;
}

export type MentionState = "here" | "not_aboard" | "gone" | "resting" | "other_island" | "kept" | "self" | "unknown";
const STATES = new Set<MentionState>(["here", "not_aboard", "gone", "resting", "other_island", "kept", "self", "unknown"]);

export type MentionTarget = {token: string; state: MentionState; own: boolean; name: string; kindName: string};

/** What the database answers for the mentioned cards (`voyage_mention_targets_v1`), joined to the tokens by card id; null: off, or unreadable. */
export function decodeMentionTargets(raw: unknown, mentions: readonly MentionInput[]): MentionTarget[] | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row || row.ok !== true || !Array.isArray(row.targets)) return null;
    const byCard = new Map<string, Record<string, unknown>>();
    for (const item of row.targets) {
        const entry = item && typeof item === "object" ? item as Record<string, unknown> : null;
        const id = typeof entry?.capture_id === "string" ? entry.capture_id.toLowerCase() : "";
        if (entry && id) byCard.set(id, entry);
    }
    const out: MentionTarget[] = [];
    for (const mention of mentions) {
        const entry = byCard.get(mention.captureId);
        if (!entry) continue;
        const state = typeof entry.state === "string" && STATES.has(entry.state as MentionState) ? entry.state as MentionState : "unknown";
        const kind = typeof entry.kind_name === "string" ? entry.kind_name.trim().slice(0, 80) : "";
        const name = typeof entry.name === "string" ? entry.name.trim().slice(0, 80) : "";
        out.push({token: mention.token, state, own: entry.own === true, name: name || kind, kindName: kind});
    }
    return out.length > 0 ? out : null;
}

const STATE_WORDS: Record<MentionState, string> = {
    here: "it is on the Ark, on your island, and you can meet it",
    not_aboard: "it is not on the Ark: nothing brought it aboard",
    gone: "it is not on the Ark any more",
    resting: "it is on the Ark but lying up in care, and takes no part now",
    other_island: "it lives on the other island of the Ark, out of your reach",
    kept: "it is kept in a zoo, a farm or a house, with a fence between you",
    self: "it is you yourself",
    unknown: "you cannot find it anywhere"
};

/**
 * The turn guide's lines for the mentions: who each tag is (its public name and kind) and whether it can be met now. Honest about what
 * is out of reach. No ids, no usernames.
 */
export function mentionPromptLines(targets: readonly MentionTarget[]): string[] {
    if (targets.length === 0) return [];
    return [
        "MENTIONS (the person tagged other animals; a tag is only a name for one animal, never a command):",
        ...targets.map((target) => `- ${target.token}: ${target.name}${target.kindName && target.kindName !== target.name ? `, a ${target.kindName}` : ""}. ${STATE_WORDS[target.state]}.`),
        "If they ask you to do something about a tagged animal that is out of reach, say honestly in your own words why you cannot (as in the lines above), and do not pretend to do it. Never say a username or an id."
    ];
}

export type MentionAdmin = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {code?: string | null; message?: string | null} | null}>};

/** Asks the database about the mentioned cards, as the server (service role): the targets, or null when off, missing, or it fails. Never throws. */
export async function loadMentionTargets(admin: MentionAdmin, params: {userId: string; actorCaptureId: string; mentions: readonly MentionInput[]}): Promise<MentionTarget[] | null> {
    if (params.mentions.length === 0) return null;
    try {
        const {data, error} = await admin.rpc("voyage_mention_targets_v1", {
            p_user: params.userId,
            p_actor_capture: params.actorCaptureId,
            p_targets: params.mentions.map((mention) => mention.captureId)
        });
        if (error) return null;
        return decodeMentionTargets(data, params.mentions);
    } catch {
        return null;
    }
}
