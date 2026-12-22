// Web twin of AnimalDex supabase/functions/_shared/ark-aware/seen.ts (app commit b1187afa5). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// ARK-AWARE: "Do you see that deer in the distance? Chase it." (owner, 2026-12-19 about 23:20). The client sends, with each chat turn (and
// voice turn), the animals on the person's screen; the server
//   1. re-reads each by its Ark animal id (voyage_visible_targets_v1: nothing the client says about them is trusted but the id; the
//      screen position and what it is doing are only words for the turn read to match "the one on the left", "the big one drinking");
//   2. lets the turn read (the same one call that reads the order) say WHICH one the person means ("seen": "s2"), or several when it
//      cannot tell, or none; a tap on an animal (`tapped_animal_id`) decides outright;
//   3. checks its own animal can perceive it (its senses and vantage, from the same data the engine's capacities use, on the real
//      distance between their homes): if not, "I can't see it from here: lead me closer?";
//   4. hands the one animal to the normal aimed-order path (mentions.ts bindMention: judge, real reach, the species' abilities).
// Pure apart from the `admin.rpc` it is handed: the web carries the same file.

import type { Atlas, Home } from "@/ark-scene/positions/positions";
import { homeOf } from "@/ark-scene/positions/positions";
import { BASE, mediumOf, searchKindOf, type SearchKind } from "@/ark-scene/senses";
import { speciesRow } from "@/ark-scene/will/species";
import type { OrdersAdmin } from "@/lib/ask-animaldex/ark-orders/gate";
import { type MentionRead, type MentionTarget, parseMentionRead, reachEnds } from "@/lib/ask-animaldex/ark-orders/mentions";
import type { MentionReach } from "@/lib/ask-animaldex/ark-orders/reach";

export const SEEN_MOST = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One animal on the person's screen, as the client saw it (position 0..1 across / down the view, metres from the camera's animal). */
export type SeenInput = { id: string; token: string; x: number | null; y: number | null; distM: number | null; doing: string | null };

const unit = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
const meters = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(100_000, v) : null);
const doingOf = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\p{Cc}<>{}\[\]"`@#*_]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30);
  return t && !/https?:|\d{3,}/i.test(t) ? t.toLowerCase() : null;
};

/** The request's `visible_animals` (≤ 12, distinct ids), each given a token s1..sN in screen order (left to right). */
export function seenFromRequest(raw: unknown): SeenInput[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Array<Omit<SeenInput, "token">> = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim().toLowerCase() : "";
    if (!UUID.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, x: unit(r.x), y: unit(r.y), distM: meters(r.dist_m ?? r.distance), doing: doingOf(r.doing ?? r.activity) });
    if (out.length >= SEEN_MOST) break;
  }
  return out.sort((a, b) => (a.x ?? 0.5) - (b.x ?? 0.5)).map((s, i) => ({ ...s, token: `s${i + 1}` }));
}

export function tappedFrom(raw: unknown): string | null {
  return typeof raw === "string" && UUID.test(raw.trim()) ? raw.trim().toLowerCase() : null;
}

/** The database's reading of the seen animals, as a mention read (so bindMention and the reach measure work unchanged). */
export async function loadSeenTargets(admin: OrdersAdmin, p: { userId: string; actorCaptureId: string; seen: SeenInput[] }): Promise<MentionRead | null> {
  if (p.seen.length === 0) return null;
  try {
    const { data, error } = await admin.rpc("voyage_visible_targets_v1", { p_user: p.userId, p_actor_capture: p.actorCaptureId, p_ids: p.seen.map((s) => s.id) });
    if (error) return null;
    // (voyage_visible_targets_v1 answers by `id`; the mention parser keys on capture_id: the same rows, renamed.)
    const row = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    if (!row) return null;
    const targets = Array.isArray(row.targets)
      ? row.targets.map((t) => (t && typeof t === "object" ? { ...(t as Record<string, unknown>), capture_id: (t as Record<string, unknown>).id, animal_id: (t as Record<string, unknown>).id } : t))
      : [];
    return parseMentionRead({ ...row, targets }, p.seen.map((s) => ({ token: s.token, captureId: s.id })));
  } catch {
    return null;
  }
}

const sideOf = (x: number | null) => (x === null ? null : x < 0.38 ? "left" : x > 0.62 ? "right" : "middle");
const farOf = (d: number | null) => (d === null ? null : d < 40 ? "near" : d > 150 ? "far away" : "a little way off");

/** The turn read's extra lines: the seen animals as words, and how to answer. Empty when none are here. */
export function seenReadLines(seen: SeenInput[], read: MentionRead | null): string[] {
  if (!read) return [];
  const me = read.actor.slug ? speciesRow(read.actor.slug) : null;
  const items = seen.flatMap((s) => {
    const t = read.targets.find((x) => x.token === s.token);
    if (!t || t.state === "self" || t.state === "unknown") return [];
    const row = t.slug ? speciesRow(t.slug) : null;
    const size = me && row && me.massKg > 0 && row.massKg > 0 ? (row.massKg > me.massKg * 2 ? "bigger than you" : row.massKg < me.massKg / 2 ? "smaller than you" : null) : null;
    const words = [sideOf(s.x), farOf(s.distM), s.doing, size].filter(Boolean).join(", ");
    return [`${s.token} ${t.kindName ?? t.name ?? "animal"}${words ? ` (${words})` : ""}`];
  });
  if (items.length === 0) return [];
  return [
    `SEEN (animals on the person's screen right now): ${items.join("; ")}.`,
    "If their order points at one of these (\"that deer\", \"the one on the left\", \"the big one drinking\"), put its token in the order as",
    "\"seen\": \"s2\"; if more than one fits equally, \"seen\": [\"s1\", \"s3\"]; if it points at an animal on screen but none of these fits, \"seen\": \"none\".",
  ];
}

export type SeenPick = { kind: "one"; target: MentionTarget } | { kind: "several"; targets: MentionTarget[] } | { kind: "none" };

/** Which seen animal the turn means: a tap decides; else the read's `seen`. Only `here`-able targets count for "several". */
export function pickSeen(order: Record<string, unknown> | null, read: MentionRead | null, tappedId: string | null): SeenPick {
  if (!read) return { kind: "none" };
  if (tappedId) {
    const t = read.targets.find((x) => x.captureId === tappedId);
    return t && t.state !== "self" ? { kind: "one", target: t } : { kind: "none" };
  }
  const raw = order?.seen;
  const tokens = (Array.isArray(raw) ? raw : [raw]).filter((x): x is string => typeof x === "string").map((x) => x.trim().toLowerCase());
  const hits = read.targets.filter((t) => tokens.includes(t.token.toLowerCase()) && t.state !== "self");
  if (hits.length === 1) return { kind: "one", target: hits[0] };
  if (hits.length > 1) return { kind: "several", targets: hits.slice(0, 3) };
  return { kind: "none" };
}

// ---------------------------------------------------------------------------------------------------------------- perception
// How far it can make out an animal it is shown. The engine's watch range (ark-ecology/capacities.ts: best sense + half the second on the
// search table, x1.6 per level from the median, x its vantage) is how far it NOTICES danger without looking; asked to look at one animal,
// it can make it out LOOK_FACTOR times farther, a big animal farther than a small one (its drawn length). The same formulas as
// capacities.ts watchSense / vantageOf (copied: that module pulls in the whole engine), checked equal in seen.test.ts.

export const LOOK_FACTOR = 4;
export const LOOK_MIN_M = 25;
export const LOOK_MAX_M = 400;
const PER_LEVEL = 1.6;
const SCORE_REF = 3.5;

export function watchScore(k: SearchKind | null, medium: "fly" | "swim" | "ground"): number {
  if (!k) return SCORE_REF;
  const water = medium === "swim";
  const v = [k.sight, k.hearing, k.smell, k.vibration, k.echo, water ? k.lateral : 0, water ? k.electro : 0];
  let a = 0, b = 0;
  for (const s of v) {
    if (s > a) {
      b = a;
      a = s;
    } else if (s > b) b = s;
  }
  return a + 0.5 * b;
}

export function vantageFactor(sheet: Home["sheet"]): number {
  if (sheet.flies) return 2;
  if (sheet.aquatic && !sheet.amphibious) return 1;
  if (sheet.move === "climb" || sheet.move === "perch" || sheet.move === "cling" || ((sheet.roost === "tree" || sheet.roost === "tree_hole" || sheet.roost === "bark") && sheet.move !== "slither")) return 1.5;
  if (sheet.len > 1) return Math.min(1.5, Math.sqrt(sheet.len));
  return 1;
}

/** How far (m) the asker can make out the target when shown it. */
export function lookRange(me: Home, kindId: string | null, target: Home | null): number {
  const medium = mediumOf(me.sheet);
  const raw = BASE[medium] + BASE.perLength * Math.max(0, me.sheet.len);
  const watch = raw * Math.pow(PER_LEVEL, watchScore(searchKindOf(kindId), medium) - SCORE_REF) * vantageFactor(me.sheet);
  const big = target ? Math.min(2, Math.max(0.6, Math.sqrt(Math.max(0.05, target.sheet.len)))) : 1;
  return Math.min(LOOK_MAX_M, Math.max(LOOK_MIN_M, watch * LOOK_FACTOR * big));
}

/** Can the asker make out this seen animal from where it is (true / false), or null when the homes are not on the atlas (then the normal
 *  path decides, as for a mention). */
export function perceives(atlas: Atlas, read: MentionRead, target: MentionTarget, reach: MentionReach | null): boolean | null {
  const ends = reachEnds(read, target);
  if (!ends || !reach) return null;
  const island = ends.from.island ?? "wild";
  const home = (e: typeof ends.from) =>
    e.slug && e.zone && e.slot !== null ? homeOf(atlas, { island, zone: e.zone, slug: e.slug, speciesId: e.speciesProfileId ?? "", slot: e.slot, rank: e.rank ?? 0 }) : null;
  const me = home(ends.from);
  if (!me) return null;
  return reach.distance_m <= lookRange(me, ends.from.kindId ?? ends.from.speciesProfileId, home(ends.to));
}

/** The prompt lines when it cannot see the one they mean: nothing is ordered; it says so and asks to be led closer. */
export function cannotSeeLines(target: MentionTarget, act: string): string[] {
  return [
    `ark_seen_cannot_see — they pointed at an animal on their screen (${JSON.stringify({ kind: target.kindName ?? target.name, they_asked: act })}) and asked you to do something with it, but from where you are you cannot make it out (too far for your eyes, ears and nose). Nothing happens on the Ark and no order is made. Say so honestly in your own words, in one sentence, and ask them to lead you closer (for example "I can't see it from here… lead me closer?"). Never pretend to see it, never act anything out.`,
  ];
}

/** The prompt lines when the person could mean more than one: it asks which, naming each the way the person would see it. */
export function whichOneLines(targets: MentionTarget[], seen: SeenInput[]): string[] {
  const list = targets.map((t) => {
    const s = seen.find((x) => x.token === t.token);
    return { kind: t.kindName ?? t.name, where: [sideOf(s?.x ?? null), farOf(s?.distM ?? null), s?.doing].filter(Boolean).join(", ") || undefined };
  });
  return [
    `ark_seen_which — they asked you to do something with an animal on their screen, but more than one fits: ${JSON.stringify(list)}. Nothing happens yet and no order is made. Ask them which one, in your own words, in one short sentence, naming each by where it is (for example "The one by the trees or the one at the water?"). They can also tap it.`,
  ];
}
