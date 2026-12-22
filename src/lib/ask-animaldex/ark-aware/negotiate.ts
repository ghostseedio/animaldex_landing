// Web twin of AnimalDex supabase/functions/_shared/ark-aware/negotiate.ts (app commit b1187afa5). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// ARK-AWARE: negotiation (owner, 2026-12-19 about 23:25: "and there can be negotiations etc."). A refusal or a hesitation becomes a
// back-and-forth, decided by the same will engine (ark-will/judge.ts), never by a script:
//
//   counter-offers, from its REAL state, after a refusal it could be talked round from:
//     - another animal on the person's screen the judge WOULD accept for the same act ("Not the deer… but there's a rabbit by the log?");
//     - a danger near it: "only if you guide me round it" (a chip the person can say back);
//     - too far, or it cannot make it out: "lead me closer".
//     (Hunger and tiredness already have the order card's own deal, "let me eat / rest first, then…": ORDER-EXPERIENCE; not repeated.)
//   persuasion: the next turn's read says whether the person is coaxing (a reason, encouragement or a promise; an offer to guide it). The
//     same order is judged again with a bounded nudge (Order.coax): how much it moves this animal comes from its temperament (a shy one is
//     moved by encouragement, a bold one by a reason), its trust in this person, and whether this person kept their promises before. The
//     judge's hard limits (it cannot, it would be hurt, it is beyond its abilities) are decided before any of this and never move.
//   promises: "we'll rest after" is kept when a rest order is accepted soon after, broken when not; trust follows (ark_aware_promises_*).
// Pure apart from the `admin.rpc` it is handed.

import type { Decision, Order, OrderAct } from "@/ark-scene/will/types";
import type { RawOrder } from "@/lib/ask-animaldex/ark-orders/parse";
import type { MentionTarget } from "@/lib/ask-animaldex/ark-orders/mentions";

/** The pending negotiation (ark_aware_state.deal): the order it declined, as it was read, for a short while. */
export type Deal = { raw: RawOrder; act: string; reasons: string[]; at: string; target?: string | null };
export const DEAL_OPEN_MS = 10 * 60_000;

/** The refusals a person may talk it round from (not the hard ones: cannot, a real danger it judged, beyond its body or reach). */
const SOFT = new Set(["not_now", "not_interested", "doesnt_trust", "lost_nerve", "tired", "bored"]);
const HARD = new Set(["no_such_act", "body_cant", "no_contact", "too_young", "asleep_season", "steered", "not_its_prey", "too_far",
  "too_far_away", "too_far_to_reach", "no_such_danger", "not_a_rival", "not_again"]);

export function isSoftRefusal(d: Pick<Decision, "decision" | "reasons">): boolean {
  if (d.decision !== "refuse" && d.decision !== "partial") return false;
  const first = d.reasons[0];
  if (!first || HARD.has(first)) return false;
  // judged_dangerous with eats_me / outmatched is its body's own verdict: only a guide offer might change how it sees it (handled by coax).
  return SOFT.has(first) || first === "judged_dangerous";
}

export function dealOf(raw: unknown, nowMs: number): Deal | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const at = typeof d.at === "string" ? Date.parse(d.at) : NaN;
  if (!Number.isFinite(at) || nowMs - at > DEAL_OPEN_MS || !d.raw || typeof d.raw !== "object") return null;
  const r = d.raw as RawOrder;
  if (typeof r.act !== "string") return null;
  return {
    raw: r, act: typeof d.act === "string" ? d.act : r.act, at: d.at as string,
    reasons: Array.isArray(d.reasons) ? d.reasons.filter((x): x is string => typeof x === "string").slice(0, 6) : [],
    target: typeof d.target === "string" ? d.target : null,
  };
}

/** The read's `coax` (only asked while a deal is open). */
export type Coax = { kind: "reason" | "encouragement" | "promise"; promiseAct: string | null; guide: boolean; anyway: boolean };

export function coaxFrom(raw: unknown): Coax | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const kind = (["reason", "encouragement", "promise"] as const).find((k) => k === r.kind);
  const guide = r.guide === true;
  const anyway = r.anyway === true;
  if (!kind && !guide && !anyway) return null;
  const act = typeof r.promise_act === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(r.promise_act) ? r.promise_act : null;
  return { kind: kind ?? (guide ? "promise" : "encouragement"), promiseAct: act, guide, anyway };
}

/** The read's extra lines while a deal is open. */
export function coaxReadLines(deal: Deal): string[] {
  return [
    `NEGOTIATING: a moment ago the animal declined ${JSON.stringify({ act: deal.act, at: deal.target ?? undefined })}. If the person is now trying to talk it round to do that after all,`,
    "add \"coax\": {\"kind\": \"reason\" (they give a reason), \"encouragement\" (they cheer it on) or \"promise\" (they promise something), \"promise_act\": an id",
    "from ACTS when they promise something it would do after (rest, eat, play...), \"guide\": true if they offer to guide or protect it, \"anyway\": true if they just",
    "insist}. A new, different order is an \"order\" as usual, not a coax. Nothing to do with the declined thing: no \"coax\".",
  ];
}

export type CoaxContext = {
  temper: "bold" | "steady" | "shy";
  /** Its trust in this person, 0..1. */
  trust: number;
  /** This person's promises to it so far. */
  kept: number;
  broken: number;
  /** A danger is near (hunters here, or the declined order's reasons say so). */
  danger: boolean;
};

/** The bounded nudge a coax gives (Order.coax): 0..0.3 on its appeal, and whether being guided lowers how risky it SEES it. */
export function coaxNudge(c: Coax, x: CoaxContext): NonNullable<Order["coax"]> {
  const base = c.kind === "reason" ? 0.14 : c.kind === "promise" ? 0.16 : 0.12;
  const temper = c.kind === "encouragement" ? (x.temper === "shy" ? 1.3 : x.temper === "bold" ? 0.8 : 1)
    : c.kind === "reason" ? (x.temper === "bold" ? 1.2 : 1) : 1;
  // A person who keeps their word is believed; one who broke promises is not (a promise from them counts for little).
  const word = Math.min(1.5, Math.max(0.2, 1 + 0.15 * x.kept - 0.4 * x.broken));
  const promise = c.kind === "promise" || c.guide ? word : 1;
  const boost = Math.min(0.3, Math.max(0, base * temper * promise * (0.5 + Math.min(1, Math.max(0, x.trust)))));
  return { boost: Math.round(boost * 1000) / 1000, ...(c.guide && x.danger ? { guided: true } : {}), kind: c.kind };
}

export type CounterChip = { kind: "send" | "client"; label_key?: string; label?: string; send?: string; tapped_animal_id?: string; action?: "guide_to" };
export type Counter = { why: string; offer: Record<string, unknown>; chips: CounterChip[] };

/**
 * A counter-offer for a refused aimed order, from the other animals on screen: the first the judge accepts for the same act (`judge` is
 * judgeOrder bound to this animal's state; each candidate is judged exactly as if it had been asked). Null: none would do.
 */
export function alternativeTarget(
  asked: { act: OrderAct; targetId: string | null },
  candidates: MentionTarget[],
  judge: (t: MentionTarget) => Decision | null,
): { target: MentionTarget; decision: Decision } | null {
  for (const t of candidates) {
    if (t.state !== "here" || !t.animalId || t.animalId === asked.targetId) continue;
    const d = judge(t);
    if (d && (d.decision === "accept" || d.decision === "own_way" && d.plan.act === asked.act)) return { target: t, decision: d };
  }
  return null;
}

/** The prompt lines for a counter-offer (the model words it; the chip does it). */
export function counterLines(c: Counter): string[] {
  return [
    `ark_counter_offer — you declined what they asked, but there is something you WOULD do instead (${c.why}): ${JSON.stringify(c.offer)}. After saying why you won't, offer it in your own words in one short sentence (for example "Not the deer… but there's a rabbit by the log?" or "Only if you guide me round it."). It only happens if they say yes or tap it; never act it out.`,
  ];
}

/** The prompt line when they talked it round (or did not). */
export function persuadedLines(c: Coax, changed: boolean): string[] {
  return [
    `ark_persuaded — a moment ago you declined; now they ${c.kind === "promise" ? "made you a promise" : c.kind === "reason" ? "gave you a reason" : "encouraged you"}${c.guide ? " and offered to guide you" : ""}. ${
      changed
        ? "It changed your mind: say so in your own way (for example \"Okay… for you. Stay close.\"), then the decision below."
        : "It did not change your mind this time: say so kindly, in your own words, from how you feel; the decision below."
    }${c.kind === "promise" && changed ? " Hold them to their promise, lightly." : ""}`,
  ];
}
