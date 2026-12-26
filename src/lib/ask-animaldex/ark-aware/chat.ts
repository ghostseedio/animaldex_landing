// Web twin of AnimalDex supabase/functions/_shared/ark-aware/chat.ts (app commit b00c80064). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// ARK-AWARE in the chat turn (generate-applied-insight; the web's /api/ask/stream carries the same file): what the person points at on
// their screen, and negotiation. Three steps the chat calls:
//
//   awareChatPrepare  from the first moment (only where Orders are asked): the seen animals re-read by the database, the open negotiation
//                     (ark_aware_state.deal), and the extra lines for the turn read.
//   awareChatAim      after the read, before the judge: which seen animal the order means (a tap decides), whether its animal can make it
//                     out, the order aimed at it (bindMention), or "which one?" / "I can't see it", or the declined order coaxed again.
//   awareChatAfter    after the judge: a counter-offer from real state (another animal on screen it WOULD do it to, "guide me round it",
//                     "lead me closer"), the negotiation kept open or closed, a promise recorded.
// Everything decided here is the will engine's (judgeOrder) on real data; the model only says it.

import type { Decision } from "@/ark-scene/will/types";
import { speciesRow } from "@/ark-scene/will/species";
import { temperamentOf } from "@/ark-scene/will/hash";
import type { Atlas } from "@/ark-scene/positions/positions";
import type { OrdersAdmin } from "@/lib/ask-animaldex/ark-orders/gate";
import { bindMention, type MentionRead, type MentionTarget, reachEnds } from "@/lib/ask-animaldex/ark-orders/mentions";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";
import { measureReach } from "@/lib/ask-animaldex/ark-orders/reach";
import { temperBand } from "@/lib/ask-animaldex/ark-orders/store";
import {
  alternativeTarget,
  type Coax,
  coaxFrom,
  coaxNudge,
  coaxReadLines,
  type CounterChip,
  counterLines,
  type Deal,
  dealOf,
  isSoftRefusal,
  persuadedLines,
} from "@/lib/ask-animaldex/ark-aware/negotiate";
import { cannotSeeLines, loadSeenTargets, perceives, pickSeen, type SeenInput, seenFromRequest, seenReadLines, tappedFrom, whichOneLines } from "@/lib/ask-animaldex/ark-aware/seen";
import { AWARE_TEXT_EN } from "@/lib/ask-animaldex/ark-aware/strings";

// deno-lint-ignore no-explicit-any
type Admin = OrdersAdmin & { from: (table: string) => any };

export type AwareChatPrep = {
  seen: SeenInput[];
  tapped: string | null;
  seenRead: Promise<MentionRead | null>;
  deal: Promise<Deal | null>;
  /** The turn read's extra order lines (resolves to [] when there is nothing). */
  lines: Promise<string[]>;
  /** AWARE-FIX: the reply's lines for what it said on its own lately ([] when nothing). */
  saidLines: Promise<string[]>;
};

/** Done-frame extras (`done.aware`): the chips under the reply. */
export type AwareDone = { chips: Array<CounterChip & { id: string }>; seen_choices?: Array<{ id: string; label: string; tapped_animal_id: string }> };

async function awareOn(admin: Admin, userId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("ark_aware_on", { p_user: userId });
    return !error && data === true;
  } catch {
    return false;
  }
}

async function loadState(admin: Admin, userId: string, captureId: string, nowMs: number): Promise<{ deal: Deal | null; said: SaidLine[] }> {
  try {
    const { data } = await admin.from("ark_aware_state").select("deal, pending").eq("user_id", userId).eq("capture_id", captureId).maybeSingle();
    return { deal: dealOf(data?.deal ?? null, nowMs), said: saidLinesOf(data?.pending ?? null, nowMs) };
  } catch {
    return { deal: null, said: [] };
  }
}

/** AWARE-FIX: a line the animal said on its own (ark_aware_state.pending, newest last), kept so the next chat turn knows it said it. */
export type SaidLine = { text: string; topic: string; at: string; window?: { decide_by: string; act: string } | null };

/** How long a line it said on its own is context for the chat (the person's next message may answer it). */
export const SAID_CONTEXT_MS = 30 * 60_000;
/** Lines kept in the state (the column holds at most 6000 characters). */
export const SAID_KEPT = 3;

export function saidLinesOf(raw: unknown, nowMs: number): SaidLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): SaidLine[] => {
    const o = r && typeof r === "object" && !Array.isArray(r) ? r as Record<string, unknown> : null;
    const text = typeof o?.text === "string" ? o.text.trim().slice(0, 400) : "";
    const at = typeof o?.at === "string" ? o.at : "";
    const t = Date.parse(at);
    if (!text || !Number.isFinite(t) || nowMs - t > SAID_CONTEXT_MS || t > nowMs + 60_000) return [];
    const w = o?.window && typeof o.window === "object" ? o.window as Record<string, unknown> : null;
    return [{
      text, at, topic: typeof o?.topic === "string" ? o.topic.slice(0, 40) : "",
      window: w && typeof w.decide_by === "string" && typeof w.act === "string" ? { decide_by: w.decide_by, act: w.act } : null,
    }];
  }).slice(-SAID_KEPT);
}

/** The state's `pending` after a new line (the newest SAID_KEPT, fresh ones only). */
export function saidAfter(raw: unknown, line: SaidLine, nowMs: number): SaidLine[] {
  return [...saidLinesOf(raw, nowMs), line].slice(-SAID_KEPT);
}

/** The chat's lines for what it said on its own lately: the person's message may be the answer to it. */
export function saidContextLines(said: SaidLine[], nowMs: number): string[] {
  if (said.length === 0) return [];
  const items = said.map((s) => ({
    you_said: s.text,
    minutes_ago: Math.max(0, Math.round((nowMs - Date.parse(s.at)) / 60_000)),
    ...(s.window ? { you_will_do_this_yourself_unless_they_say_otherwise: s.window.act, at: s.window.decide_by } : {}),
  }));
  return [
    `ark_aware_said — what you said to them on your own just now, before this message (as data): ${JSON.stringify(items)}. Their message may be their answer to it: read it that way when it fits.`,
  ];
}

/** Null when Orders are not asked this turn, or ark_aware is off for this person. */
export function awareChatPrepare(
  admin: Admin,
  p: { userId: string; captureId: string; query: Record<string, unknown>; ordersGate: Promise<boolean>; nowMs: number },
): AwareChatPrep | null {
  const seen0 = seenFromRequest(p.query.visible_animals);
  const tapped = tappedFrom(p.query.tapped_animal_id);
  // A tapped animal that the list did not carry is still read (it is on their screen: they just touched it).
  const seen = tapped && !seen0.some((s) => s.id === tapped)
    ? [...seen0.slice(0, 11), { id: tapped, token: `s${Math.min(seen0.length, 11) + 1}`, x: null, y: null, distM: null, doing: null }]
    : seen0;
  const on = p.ordersGate.then((open) => (open ? awareOn(admin, p.userId) : false), () => false);
  const seenRead = on.then((yes) => (yes && seen.length > 0 ? loadSeenTargets(admin, { userId: p.userId, actorCaptureId: p.captureId, seen }) : null), () => null);
  const state = on.then((yes) => (yes ? loadState(admin, p.userId, p.captureId, p.nowMs) : { deal: null, said: [] }), () => ({ deal: null, said: [] as SaidLine[] }));
  const deal = state.then((s) => s.deal);
  const said = state.then((s) => s.said);
  const lines = Promise.all([seenRead, deal, said]).then(
    ([read, d, sd]) => [...(tapped ? [] : seenReadLines(seen, read)), ...(d ? coaxReadLines(d) : []), ...saidContextLines(sd, p.nowMs)],
    () => [],
  );
  const saidLines = said.then((sd) => saidContextLines(sd, p.nowMs), () => []);
  return { seen, tapped, seenRead, deal, lines, saidLines };
}

export type AimResult = {
  raw: RawOrder | null;
  lines: string[];
  done: AwareDone | null;
  coax: Coax | null;
  /** The seen animal the order is aimed at (for counters). */
  target: MentionTarget | null;
  note: Record<string, unknown> | null;
};

const label = (texts: Record<string, string>, key: string, ...args: string[]) =>
  args.reduce((s, a, i) => s.split(`{${i + 1}}`).join(a), texts[key] ?? AWARE_TEXT_EN[key] ?? key);

/** The message is the guide button's sentence, in the person's words for it or in English. */
function saysTheButton(message: string, texts: Record<string, string>): boolean {
  const bare = (s: string) => s.normalize("NFC").replace(/[’‘ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase().replace(/[\p{P}\s]+$/u, "");
  const key = "aware.chip.guide_round";
  return [texts[key], AWARE_TEXT_EN[key]].some((s) => Boolean(s) && bare(s!) === bare(message));
}

/**
 * After the read: the order aimed at the seen animal the person means, or why not. `raw` is the order as read (or null); `mentionAimed`:
 * a @mention already aimed it (a mention wins). `readOrder` / `readCoax`: the read's own objects.
 */
export async function awareChatAim(p: {
  prep: AwareChatPrep;
  raw: RawOrder | null;
  mentionAimed: boolean;
  readOrder: Record<string, unknown> | null;
  readCoax: Record<string, unknown> | null;
  actorSlug: string | null;
  atlas: Atlas | null;
  level: number | null;
  texts: Record<string, string>;
  /** What the person wrote: the "I'll guide you round it" button's own sentence is known by its words. */
  message?: string;
}): Promise<AimResult> {
  // That sentence answers its counter-offer and is never an order of its own: with the declined order still open it talks it round, whatever
  // the read made of it; with none open it is only talk. (Read as an act, "guide you round it" was answered with the same refusal and the
  // same button, over and over: 26 December.)
  const guides = Boolean(p.message) && saysTheButton(p.message!, p.texts);
  if (guides && (!p.raw || p.raw.act === "other")) p = { ...p, raw: null, readCoax: { ...(p.readCoax ?? {}), guide: true } };
  const none: AimResult = { raw: p.raw, lines: [], done: null, coax: null, target: null, note: null };
  const [read, deal] = await Promise.all([p.prep.seenRead, p.prep.deal]);
  // Persuasion: a coax about the declined order, with no new order of another kind: the declined order is judged again (awareChatAfter
  // adds the nudge's lines once judged).
  const coax = deal ? coaxFrom(p.readCoax) : null;
  if (coax && deal && (!p.raw || p.raw.act === deal.raw.act)) {
    return { ...none, raw: { ...deal.raw, from: "read" }, coax, note: { coax: coax.kind, guide: coax.guide } };
  }
  if (!p.raw || p.mentionAimed || !read) return none;
  const pick = pickSeen(p.readOrder, read, p.prep.tapped);
  if (pick.kind === "none") return none;
  if (pick.kind === "several") {
    const choices = pick.targets.map((t) => {
      const s = p.prep.seen.find((x) => x.token === t.token);
      const pos = s?.x == null ? "" : s.x < 0.38 ? label(p.texts, "aware.pos.left") : s.x > 0.62 ? label(p.texts, "aware.pos.right") : label(p.texts, "aware.pos.centre");
      return { id: t.token, label: label(p.texts, "aware.seen.choice", (t.kindName ?? t.name ?? "").toLowerCase(), pos).trim(), tapped_animal_id: t.captureId };
    });
    return { ...none, raw: null, lines: whichOneLines(pick.targets, p.prep.seen), done: { chips: [], seen_choices: choices }, note: { seen: "several", n: choices.length } };
  }
  const target = pick.target;
  if (target.state !== "here" || !target.animalId) {
    // Not on its island now, resting, kept behind a fence: the mention path's honest line says why (bindMention -> out_of_reach).
    return none;
  }
  const ends = reachEnds(read, target);
  const reach = p.atlas && ends ? measureReach(p.atlas, ends.from, ends.to, p.level) : null;
  const sees = p.atlas && reach ? perceives(p.atlas, read, target, reach) : null;
  if (sees === false) {
    return {
      ...none, raw: null, lines: cannotSeeLines(target, p.raw.act), target,
      done: { chips: [{ id: "lead_closer", kind: "client", action: "guide_to", label: label(p.texts, "aware.chip.lead_closer"), tapped_animal_id: target.animalId }] },
      note: { seen: "cannot_see", m: reach?.distance_m ?? null },
    };
  }
  const bound = bindMention({ ...p.raw, target: undefined }, { ...read, targets: [target] }, p.actorSlug, () => reach);
  if (bound.kind !== "aimed") return none;
  return { ...none, raw: bound.raw, target, note: { seen: "one", act: bound.raw.act, m: reach?.distance_m ?? null, tapped: Boolean(p.prep.tapped) } };
}

/**
 * After the judge. Lines for the reply, chips for `done.aware`, and the negotiation's state to keep (`deal`: null closes it). Writes:
 * the deal (ark_aware_write_v1) and a promise (ark_aware_promise_put_v1), best effort.
 */
export async function awareChatAfter(p: {
  admin: Admin;
  userId: string;
  captureId: string;
  animalId: string;
  prep: AwareChatPrep;
  aim: AimResult;
  raw: RawOrder;
  decision: Decision;
  judgeAlso: (raw: RawOrder) => Decision;
  trust: number;
  huntersHere: boolean;
  texts: Record<string, string>;
  nowMs: number;
}): Promise<{ lines: string[]; done: AwareDone | null }> {
  const lines: string[] = [];
  let done: AwareDone | null = null;
  const accepted = p.decision.decision === "accept" || p.decision.decision === "partial" && p.decision.reasons[0] !== "lost_nerve" || p.decision.decision === "own_way";
  if (p.aim.coax) {
    lines.push(...persuadedLines(p.aim.coax, accepted));
    if (p.aim.coax.kind === "promise" && p.aim.coax.promiseAct && accepted) {
      await Promise.resolve(p.admin.rpc("ark_aware_promise_put_v1", { p_user: p.userId, p_capture: p.captureId, p_act: p.aim.coax.promiseAct, p_due_minutes: 30 })).catch(() => null);
    }
  }
  const soft = isSoftRefusal(p.decision);
  const chips: Array<CounterChip & { id: string }> = [];
  if (!accepted) {
    // Another animal on their screen it WOULD do it to (each judged exactly as if asked).
    const read = await p.prep.seenRead;
    const reasons = p.decision.reasons;
    const aimedRefusal = Boolean(p.raw.target_animal) && (reasons.includes("not_its_prey") || reasons.includes("judged_dangerous") || reasons.includes("outmatched") ||
      reasons.includes("too_far_to_reach") || reasons.includes("not_a_rival") || soft);
    if (read && aimedRefusal) {
      const alt = alternativeTarget({ act: p.raw.act, targetId: p.raw.target_animal?.id ?? null }, read.targets, (t) => {
        const bound = bindMention({ ...p.raw, target: undefined, target_animal: undefined }, { ...read, targets: [t] }, read.actor.slug, null);
        return bound.kind === "aimed" ? p.judgeAlso(bound.raw) : null;
      });
      if (alt) {
        const kind = (alt.target.kindName ?? alt.target.name ?? "").toLowerCase();
        const s = p.prep.seen.find((x) => x.token === alt.target.token);
        lines.push(...counterLines({ why: "another animal you can see", offer: { do_it_to_instead: kind, where_on_their_screen: s?.x == null ? undefined : s.x < 0.38 ? "left" : s.x > 0.62 ? "right" : "middle", act: p.raw.act }, chips: [] }));
        chips.push({ id: "alt", kind: "send", label: `${p.raw.verb ?? p.raw.act} · ${kind}`, send: `${p.raw.verb ?? p.raw.act} ${kind}`, tapped_animal_id: alt.target.animalId! });
      }
    }
    // Scared of a danger near it: "only if you guide me round it" (the person can say it back: the next turn is a coax). A hunter somewhere
    // near is only a reason where it could be talked round: too young, or no body for it, stays so however well it is guided.
    if (chips.length === 0 && (p.huntersHere && soft || reasons.includes("danger_near") || reasons.includes("senses_danger") || reasons.includes("judged_dangerous") || reasons.includes("lost_nerve"))) {
      const text = label(p.texts, "aware.chip.guide_round");
      lines.push(...counterLines({ why: "a danger near you", offer: { only_if: "they guide you round it" }, chips: [] }));
      chips.push({ id: "guide_round", kind: "send", label: text, send: text });
    }
    // Too far: "lead me closer".
    if (chips.length === 0 && reasons.includes("too_far_to_reach") && p.raw.target_animal) {
      chips.push({ id: "lead_closer", kind: "client", action: "guide_to", label: label(p.texts, "aware.chip.lead_closer"), tapped_animal_id: p.raw.target_animal.id });
    }
  }
  if (chips.length > 0) done = { chips };
  // The negotiation stays open after a refusal it could be talked round from; closed once it agreed (or a hard no).
  // (Also while it says "only if you guide me round it": the person's answer to that must find the order it is about.)
  const keep = !accepted && (soft || chips.some((c) => c.id === "guide_round"));
  const deal = keep ? { raw: { ...p.raw, from: "read" }, act: p.raw.act, reasons: p.decision.reasons.slice(0, 6), at: new Date(p.nowMs).toISOString(), target: p.raw.target_animal?.kindName ?? p.raw.target ?? null } : null;
  await Promise.resolve(p.admin.rpc("ark_aware_write_v1", { p_user: p.userId, p_capture: p.captureId, p_patch: { deal } })).catch(() => null);
  return { lines, done };
}

/** The nudge for a coax, from this animal and this person's record with it (promises kept / broken). */
export async function coaxFor(admin: Admin, p: { userId: string; captureId: string; animalId: string; coax: Coax; trust: number; danger: boolean }) {
  let kept = 0, broken = 0;
  try {
    const { data } = await admin.rpc("ark_aware_promises_settle_v1", { p_user: p.userId, p_capture: p.captureId });
    const h = data && typeof data === "object" ? (data as { history?: { kept?: number; broken?: number } }).history : null;
    kept = Number(h?.kept ?? 0) || 0;
    broken = Number(h?.broken ?? 0) || 0;
  } catch {
    // none known
  }
  return coaxNudge(p.coax, { temper: temperBand(temperamentOf(p.animalId).bold), trust: p.trust, kept, broken, danger: p.danger });
}

/** The words the chat's aware chips need (server_texts keys). */
export const AWARE_CHAT_KEYS = [
  "aware.pos.left", "aware.pos.centre", "aware.pos.right", "aware.seen.choice", "aware.chip.lead_closer", "aware.chip.guide_round",
  "aware.order.yes", "aware.order.no",
];

/** Kept for symmetry with the mention module: the seen animal's kind row (tests). */
export const seenKindRow = (t: MentionTarget) => (t.slug ? speciesRow(t.slug) : null);
