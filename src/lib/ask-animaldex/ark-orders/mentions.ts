// Web twin of AnimalDex supabase/functions/_shared/ark-orders/mentions.ts (app commit f270bd226). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// @mention orders (lane SERVER-MENTIONS, 2026-12-18; ~/AnimalDex-work/audits/friendship/CONTRACT-MENTIONS.md): "make friends with @Duck",
// "chase @KingTheLion", "run away from @Rex". The app sends, beside the message, the cards the person mentioned (`mentions`); this module
// reads them, has the database re-resolve each card to its Ark animal (voyage_mention_targets_v1: nothing the client said is trusted
// but the card id), and aims the turn's order at THAT individual (Order.target_animal_id) instead of "the nearest of that kind".
//
//   request `mentions` ──mentionsFromRequest──▶ MentionInput[] (≤ 3, token in the text, uuid card ids)
//                      ──loadMentionTargets──▶ MentionRead (the asker's animal + each card's state, kind, public name, animal id)
//   RawOrder (read / words) ──bindMention──▶ the order aimed at one mention  |  out of reach (no order: an honest line)  |  no mention
//
// The token is cosmetic: it only says WHICH mention an order is aimed at. A target the person did not put in the text, or a card the
// database does not answer for, is never used. No user id, card id or username ever reaches a prompt or the engine: the prompt gets the
// animal's public name (the card's title only when it is the asker's own card or a public one) and its kind.
//
// Pure apart from the `admin.rpc` it is handed (the web chat can carry the same file).

import { eatsMe } from "@/ark-scene/will/judge";
import { speciesRow } from "@/ark-scene/will/species";
import type { OrdersAdmin } from "@/lib/ask-animaldex/ark-orders/gate";
import type { RawOrder, TargetAnimal } from "@/lib/ask-animaldex/ark-orders/parse";
import { resolveKind } from "@/lib/ask-animaldex/ark-orders/resolve";
import type { MentionReach, ReachEnd } from "@/lib/ask-animaldex/ark-orders/reach";
import { safeError } from "@/lib/ask-animaldex/safe-log";

/** At most this many mentions in one message are read (the rest are ignored). */
export const MENTIONS_MOST = 3;
/** A token: `@` then letters / digits (any script), an optional `_` + 2-8 letters or digits suffix (a collision breaker). */
export const TOKEN_RE = /^@[\p{L}\p{N}]{1,40}(?:_[\p{L}\p{N}]{2,8})?$/u;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MentionInput = { token: string; captureId: string };

/** The token as letters and digits only, lower case ("@Duck_4f2a" -> "duck4f2a"): how a parse's target is matched to it. */
export function tokenKey(text: string | null | undefined): string {
  return (text ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Is the token in the message as a word of its own (case-insensitive; "@Duck" in "chase @duck!" but not in "@Ducky")? */
export function tokenInText(token: string, message: string): boolean {
  const text = message.normalize("NFKC").toLowerCase();
  const t = token.normalize("NFKC").toLowerCase();
  let at = text.indexOf(t);
  while (at >= 0) {
    const after = text.slice(at + t.length, at + t.length + 1);
    if (!after || !/[\p{L}\p{N}_]/u.test(after)) return true;
    at = text.indexOf(t, at + 1);
  }
  return false;
}

/**
 * The request's `mentions`, as far as the server will use them: each a token that is in the message and a card id; the client's
 * ark_animal_id / species_profile_id / owner are dropped unread (CONTRACT-MENTIONS: "the server re-checks everything"). Duplicates (the same
 * card or the same token) are kept once; at most MENTIONS_MOST.
 */
export function mentionsFromRequest(value: unknown, message: string): MentionInput[] {
  if (!Array.isArray(value) || !message) return [];
  const out: MentionInput[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, 10)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const token = typeof o.token === "string" ? o.token.trim() : "";
    const captureId = typeof o.capture_id === "string" ? o.capture_id.trim().toLowerCase() : "";
    if (!TOKEN_RE.test(token) || !UUID_RE.test(captureId) || !tokenInText(token, message)) continue;
    const key = tokenKey(token);
    if (seen.has(key) || seen.has(captureId)) continue;
    seen.add(key);
    seen.add(captureId);
    out.push({ token, captureId });
    if (out.length >= MENTIONS_MOST) break;
  }
  return out;
}

export type MentionState = "here" | "not_aboard" | "gone" | "resting" | "other_island" | "kept" | "self" | "unknown";
const STATES = new Set<MentionState>(["here", "not_aboard", "gone", "resting", "other_island", "kept", "self", "unknown"]);

export type MentionTarget = {
  token: string;
  captureId: string;
  state: MentionState;
  /** The asker's own card. */
  own: boolean;
  /** Its public name (the card's title when the asker may see it, else its kind's name); null when nothing is known. */
  name: string | null;
  kindName: string | null;
  speciesProfileId: string | null;
  /** The will engine's kind key (voyage_species.model_slug). */
  slug: string | null;
  /** Its Ark animal (state `here` only). */
  animalId: string | null;
  /** In the asker's own zone (state `here` only). */
  sameZone: boolean;
  /** (lane ORDER-DISTANCE, 20270227100000; `here` only, else null) its kind and where its home is on the atlas. */
  kindId?: string | null;
  slot?: number | null;
  rank?: number | null;
  zone?: string | null;
};

export type MentionRead = {
  actor: {
    animalId: string;
    island: string | null;
    zone: string | null;
    slug: string | null;
    /** (lane ORDER-DISTANCE, 20270227100000) its look, its kind and its home's slot; null from a read without them. */
    speciesProfileId?: string | null;
    kindId?: string | null;
    slot?: number | null;
    rank?: number | null;
  };
  targets: MentionTarget[];
};

const slotOf = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1e7 ? value : null);
const uuidOf = (value: unknown): string | null => (typeof value === "string" && UUID_RE.test(value) ? value.toLowerCase() : null);
const str = (value: unknown, max = 80): string | null =>
  typeof value === "string" && value.trim() ? value.replace(/[\p{Cc}<>{}\[\]"`]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : null;

/** voyage_mention_targets_v1's answer joined to the tokens, or null when it refused or is not the documented shape. */
export function parseMentionRead(data: unknown, inputs: MentionInput[]): MentionRead | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const row = data as Record<string, unknown>;
  if (row.ok !== true) return null;
  const actor = row.actor && typeof row.actor === "object" && !Array.isArray(row.actor) ? row.actor as Record<string, unknown> : null;
  const actorId = str(actor?.animal_id, 64);
  if (!actor || !actorId || !UUID_RE.test(actorId)) return null;
  const byCapture = new Map<string, Record<string, unknown>>();
  for (const t of Array.isArray(row.targets) ? row.targets : []) {
    if (!t || typeof t !== "object" || Array.isArray(t)) continue;
    const c = str((t as Record<string, unknown>).capture_id, 64)?.toLowerCase();
    if (c) byCapture.set(c, t as Record<string, unknown>);
  }
  const targets: MentionTarget[] = [];
  for (const input of inputs) {
    const t = byCapture.get(input.captureId);
    if (!t) continue;
    const state = typeof t.state === "string" && STATES.has(t.state as MentionState) ? t.state as MentionState : "unknown";
    const animalId = state === "here" ? str(t.animal_id, 64) : null;
    targets.push({
      token: input.token,
      captureId: input.captureId,
      // (A `here` with no animal id is not a target the engine could find: unknown.)
      state: state === "here" && !(animalId && UUID_RE.test(animalId)) ? "unknown" : state,
      own: t.own === true,
      name: str(t.name, 60),
      kindName: str(t.kind_name, 60),
      speciesProfileId: str(t.species_profile_id, 64),
      slug: str(t.slug, 60),
      animalId: animalId && UUID_RE.test(animalId) ? animalId : null,
      sameZone: state === "here" && t.same_zone === true,
      ...(state === "here"
        ? { kindId: uuidOf(t.kind_species_profile_id), slot: slotOf(t.slot), rank: slotOf(t.slot_rank), zone: str(t.zone, 24) }
        : {}),
    });
  }
  return {
    actor: {
      animalId: actorId, island: str(actor.island, 20), zone: str(actor.zone, 20), slug: str(actor.slug, 60),
      speciesProfileId: uuidOf(actor.species_profile_id), kindId: uuidOf(actor.kind_species_profile_id), slot: slotOf(actor.slot), rank: slotOf(actor.slot_rank),
    },
    targets,
  };
}

/** The asker's animal and each mentioned card's (the database's own reading). Null on any failure: the turn goes as with no mention. */
export async function loadMentionTargets(
  admin: OrdersAdmin,
  params: { userId: string; actorCaptureId: string; mentions: MentionInput[] },
): Promise<MentionRead | null> {
  if (params.mentions.length === 0) return null;
  try {
    const { data, error } = await admin.rpc("voyage_mention_targets_v1", {
      p_user: params.userId,
      p_actor_capture: params.actorCaptureId,
      p_targets: params.mentions.map((m) => m.captureId),
    });
    if (error) {
      console.warn("voyage_mention_targets_v1 failed", safeError(error));
      return null;
    }
    return parseMentionRead(data, params.mentions);
  } catch (error) {
    console.warn("mention targets unavailable", safeError(error));
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Aiming the order

/** The acts an order can aim at one animal (ark-will judge.ts TARGET_ACTS), and the ones a mention turns into them. */
const AIMED = new Set(["befriend", "approach", "follow", "play", "flee", "hunt", "warn_group", "fight", "challenge", "court", "seek_mate"]);
const MATING = new Set(["court", "seek_mate"]);
const FOLLOWING = new Set(["come", "follow_group"]);


export type MentionBinding =
  | { kind: "aimed"; raw: RawOrder; target: MentionTarget }
  /** Aimed at a mention the asker cannot reach now: no order is made, the animal says why. */
  | { kind: "out_of_reach"; target: MentionTarget; act: string }
  /** The order names no mention (or there is no order): as before. */
  | { kind: "none" };

function matchToken(text: string | null | undefined, targets: MentionTarget[]): MentionTarget | null {
  const key = tokenKey(text);
  if (key.length < 2) return null;
  for (const t of targets) if (tokenKey(t.token) === key) return t;
  // (The pre-parser splits "@Duck_4f2a" into "duck 4f2a" and may keep only the first word; a prefix of 3+ letters of one token only.)
  const hits = key.length >= 3 ? targets.filter((t) => tokenKey(t.token).startsWith(key)) : [];
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Aims a parsed order at a mention. The parse put a mention's token in `target` (or `danger`), or the message mentions exactly one
 * animal and the act is one that is aimed at an animal. Then:
 *   - out of reach (not aboard, gone, resting, the other island, a fence, itself, unknown) -> no order (`out_of_reach`);
 *   - "come" / "follow the group" with a mention -> `follow` (that animal);
 *   - "attack" / "fight" an animal its kind eats -> `hunt` (the predator's real hunt, the engine's odds); any other fight stays a
 *     fight (a threat display at most, D2);
 *   - a warning that names the mention as the danger ("watch out for @Rex") -> a warning about its kind (the claim), not aimed at it;
 *   - else the act aimed at it: RawOrder.target = its kind, target_animal = the individual.
 */
export function bindMention(
  raw: RawOrder | null,
  read: MentionRead | null,
  actorSlug: string | null,
  /** (lane ORDER-DISTANCE) The measured distance to a `here` target (reach.ts measureReach), or null: none known (the zone rule). */
  reachOf: ((target: MentionTarget) => MentionReach | null) | null = null,
): MentionBinding {
  if (!raw || !read || read.targets.length === 0) return { kind: "none" };
  const targets = read.targets;
  // A warning about the mentioned animal: the danger is its kind (a claim the Ark checks), not an order aimed at it.
  const asDanger = raw.claim?.predator ? matchToken(raw.claim.predator, targets) : null;
  if (asDanger) {
    if (asDanger.state !== "here") return { kind: "out_of_reach", target: asDanger, act: raw.act };
    const kind = asDanger.slug ?? asDanger.kindName;
    return kind ? { kind: "aimed", raw: { ...raw, claim: { kind: "danger", predator: kind } }, target: asDanger } : { kind: "none" };
  }
  let target = matchToken(raw.target, targets);
  if (!target && targets.length === 1 && !raw.target && (AIMED.has(raw.act) || FOLLOWING.has(raw.act))) target = targets[0];
  if (!target) return { kind: "none" };
  let act = FOLLOWING.has(raw.act) ? "follow" : raw.act;
  if (!AIMED.has(act)) return { kind: "none" };
  const me = actorSlug ? speciesRow(actorSlug) : null;
  const it = target.slug ? speciesRow(target.slug) : null;
  // (A mate is one of its own kind: "find a mate, not @Rex the fox" is the plain order, and the engine finds it one.)
  if (MATING.has(act) && (!me || !it || me.slug !== it.slug)) return { kind: "none" };
  if (target.state !== "here" || !target.animalId) return { kind: "out_of_reach", target, act };
  if ((act === "fight" || act === "challenge") && me && it && it.slug !== me.slug && eatsMe(me, it)) act = "hunt";
  const kind = target.slug ?? target.kindName ?? undefined;
  const { place: _place, ...rest } = raw;
  const reach = reachOf ? reachOf(target) : null;
  return {
    kind: "aimed",
    raw: {
      ...rest,
      act,
      ...(kind ? { target: kind } : {}),
      target_animal: {
        id: target.animalId,
        near: target.sameZone,
        slug: target.slug,
        name: target.name,
        kindName: target.kindName,
        own: target.own,
        ...(reach ? { reach } : {}),
      },
    },
    target,
  };
}

/** The kind row an aimed order's target is judged as: the mention's own kind, else its name read as a kind. */
export function targetRowOf(target: TargetAnimal, zone: Parameters<typeof resolveKind>[1]) {
  return (target.slug ? speciesRow(target.slug) : null) ?? (target.kindName ? resolveKind(target.kindName, zone) : null);
}

// ---------------------------------------------------------------------------------------------------------------------
// What the animal is told (data for its own words; no sentence is fixed)

const WHY_OUT: Readonly<Record<MentionState, string>> = {
  here: "",
  not_aboard: "it_is_not_on_the_ark",
  gone: "it_is_no_longer_on_the_ark",
  resting: "it_is_being_cared_for_and_resting",
  other_island: "it_lives_on_the_other_island",
  kept: "a_fence_is_between_you",
  self: "that_is_you",
  unknown: "you_cannot_find_it_anywhere_on_the_ark",
};

/** Who a mention is, as the prompt says it: its public name and kind (never a username, never an id). */
function whoOf(target: MentionTarget): { name: string | undefined; kind: string | undefined; theirs: boolean } {
  return { name: target.name ?? undefined, kind: target.kindName ?? undefined, theirs: target.own };
}

/**
 * The asked order is aimed at an animal the asker cannot reach now: nothing is acted out and no order is written. The animal says so
 * honestly, in its own words (it cannot see it / it is not on the Ark / the other island / a fence), never pretending it will go.
 */
export function mentionOutOfReachLines(target: MentionTarget, act: string): string[] {
  const data = { they_asked: act, about: whoOf(target), why_you_cannot: WHY_OUT[target.state] || WHY_OUT.unknown };
  return [
    `ark_mention_out_of_reach — they asked you to do something with another animal they mentioned, and you cannot do it now, so nothing happens on the Ark and no order is made. As data: ${
      JSON.stringify(data)
    }. Say honestly, in your own words and in one or two sentences, that you cannot, and why in your own terms (you cannot see it anywhere, it is not on the Ark, it is gone, it lives on the other island, a fence is between you): never pretend you will go, never act it out, no stage directions. Call it by its name only as given here; never mention a person, a username, an id, rules or codes.`,
  ];
}

/**
 * The message mentions animals but no order was aimed at one: who they are, so the animal knows what "@KingTheLion" means (a
 * question about it, a story). Nothing happens on the Ark because of a mention alone.
 */
export function mentionContextLines(read: MentionRead): string[] {
  const list = read.targets.map((t) => ({ token: t.token, ...whoOf(t), on_the_ark_near_you: t.state === "here", same_part_of_your_land: t.state === "here" ? t.sameZone : undefined }));
  if (list.length === 0) return [];
  return [
    `ark_mentions — the message mentions other animals by a tag (the @word). Who each one is, as data: ${
      JSON.stringify(list)
    }. Speak of each by its name as given (not the @tag), from your own nature toward its kind; never mention a person, a username or an id. A mention alone makes nothing happen on the Ark.`,
  ];
}

/** (lane ORDER-DISTANCE) The two ends of the measure from a mention read: the asker's animal and one `here` target (reach.ts measureReach). */
export function reachEnds(read: MentionRead, target: MentionTarget): { from: ReachEnd; to: ReachEnd } | null {
  if (target.state !== "here") return null;
  const a = read.actor;
  return {
    from: { island: a.island, zone: a.zone, slug: a.slug, speciesProfileId: a.speciesProfileId ?? null, kindId: a.kindId ?? null, slot: a.slot ?? null, rank: a.rank ?? null },
    to: {
      island: a.island, zone: target.zone ?? null, slug: target.slug, speciesProfileId: target.speciesProfileId, kindId: target.kindId ?? null,
      slot: target.slot ?? null, rank: target.rank ?? null,
    },
  };
}
