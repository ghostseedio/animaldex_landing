// Web twin of AnimalDex supabase/functions/_shared/ark-orders/store.ts (app commit df2502311). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; orders-db's contract, DESIGN.md "Amendments"): what the chat reads and writes in the
// database, as small adapters over the service-role RPCs. Reads: voyage_animal_orders_state_v1 (trust, today's counts, the
// Ark day, the last orders). Writes: voyage_animal_order_put_v1 (every judged order, refusals included; idempotent on the
// request id), apply_animal_order_trust_v1 (the judge's own trust change, once). A verified danger claim is applied by the
// database at settle: the chat never does that.
//
// Pure apart from the `admin.rpc` it is handed: the web chat carries the same file.

import type { Decision, Order, RecentOrders, TrustState } from "@/ark-scene/will/types";
import type { OrdersAdmin } from "@/lib/ask-animaldex/ark-orders/gate";

export type OrdersState = {
  animalId: string;
  /// The Ark day (the draw key and the day trust's daily gain is counted in).
  arkDay: number;
  trust: TrustState;
  recent: RecentOrders;
  /// The last orders to this animal (48 h, newest first), for retelling outcomes without another call.
  orders: OrderRecord[];
};

export type OrderRecord = {
  act: string;
  decision: string;
  reasons: string[];
  outcome: string | null;
  settleReason: string | null;
  did: number | null;
  claimTrue: boolean | null;
  claimChecked: boolean | null;
  status: string;
  createdAt: string | null;
};

const obj = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const num = (value: unknown, fallback = 0): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const boolOrNull = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);

/// voyage_animal_orders_state_v1's answer, or null when it refused or is not the documented shape.
export function parseOrdersState(data: unknown): OrdersState | null {
  const row = obj(data);
  if (!row || row.ok !== true) return null;
  const animalId = str(row.animal_id);
  const trust = obj(row.trust);
  const recent = obj(row.recent);
  if (!animalId || !trust || !recent) return null;
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
  return {
    animalId,
    arkDay: Math.floor(num(row.ark_day)),
    trust: {
      trust: clamp01(num(trust.trust, 0.6)),
      false_alarms: Math.max(0, Math.floor(num(trust.false_alarms))),
      true_alarms: Math.max(0, Math.floor(num(trust.true_alarms))),
      harmful: Math.max(0, Math.floor(num(trust.harmful))),
      false_streak: Math.max(0, Math.floor(num(trust.false_streak))),
      gained_today: Math.max(0, num(trust.gained_today)),
      ...(typeof trust.gained_on === "number" ? { gained_on: Math.floor(trust.gained_on) } : {}),
    },
    recent: {
      orders_today: Math.max(0, Math.floor(num(recent.orders_today))),
      refusals_today: Math.max(0, Math.floor(num(recent.refusals_today))),
    },
    orders: (Array.isArray(row.orders) ? row.orders : []).flatMap((item): OrderRecord[] => {
      const o = obj(item);
      const act = str(o?.act);
      const decision = str(o?.decision);
      if (!o || !act || !decision) return [];
      return [{
        act,
        decision,
        reasons: (Array.isArray(o.reasons) ? o.reasons : []).filter((r): r is string => typeof r === "string").slice(0, 8),
        outcome: str(o.outcome),
        settleReason: str(o.settle_reason),
        did: typeof o.did === "number" ? Math.floor(o.did) : null,
        claimTrue: boolOrNull(o.claim_true),
        claimChecked: boolOrNull(o.claim_checked),
        status: str(o.status) ?? "pending",
        createdAt: str(o.created_at),
      }];
    }).slice(0, 10),
  };
}

/// The state for the judge: this account, this card. Null on any failure (the turn then judges nothing and the animal
/// answers as it did before Orders).
export async function loadOrdersState(admin: OrdersAdmin, params: { userId: string; captureId: string }): Promise<OrdersState | null> {
  try {
    const { data, error } = await admin.rpc("voyage_animal_orders_state_v1", { p_user: params.userId, p_capture: params.captureId });
    if (error) {
      console.warn("voyage_animal_orders_state_v1 failed", error.message);
      return null;
    }
    return parseOrdersState(data);
  } catch (error) {
    console.warn("orders state unavailable", error instanceof Error ? error.message : String(error));
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The put

/// A slug the put accepts (^[a-z0-9][a-z0-9_-]{0,59}$), from a name or a slug; undefined when nothing is left.
export function putSlug(text: string | null | undefined): string | undefined {
  const slug = (text ?? "").toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return /^[a-z0-9][a-z0-9_-]{0,59}$/.test(slug) ? slug : undefined;
}

/// The act id the put accepts (^[a-z][a-z0-9_]{0,39}$): a catalog id like defence.curl is written defence_curl (the plan
/// keeps the real id in plan.act).
export function putAct(act: string): string {
  const id = act.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return /^[a-z]/.test(id) ? id : "other";
}

/// The put's `p_params`: the order's closed keys only.
export function putParams(order: Order, rawVerb?: string): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  if (typeof order.count === "number" && order.count >= 1) params.count = Math.min(50, Math.floor(order.count));
  if (order.place) params.place = order.place;
  // The habitat they named (the diary says where they wanted it to go) and how they spoke (the scene and the diary read the tone).
  const biome = (order.biome ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^A-Za-z0-9 _'.-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (/^[A-Za-z0-9]/.test(biome)) params.biome = biome;
  params.tone = order.tone;
  const target = putSlug(order.target?.slug ?? order.target_kind);
  if (target) params.target_kind = target;
  if (order.claim) {
    const predator = putSlug(order.claim.predator);
    params.claim = { kind: "danger", ...(predator ? { predator } : {}) };
  }
  const verb = (rawVerb ?? order.raw_verb ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (verb) params.raw_verb = verb;
  return params;
}

export type PutResult =
  | { ok: true; replay: boolean; layer: "engine" | "scene"; engineOn: boolean; arkDay: number | null }
  | { ok: false; code: string; reason: string };

/// A request id the put takes (a uuid): the chat turn's own id, derived, so a retried turn is the same order.
export async function orderRequestId(turnRequestId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`animal-order|${turnRequestId}`)));
  const hex = [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  // (A version-4-shaped uuid: the bits are fixed, the rest is the hash.)
  const v = ((parseInt(hex.slice(12, 14), 16) & 0x0f) | 0x40).toString(16).padStart(2, "0");
  const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${v}${hex.slice(14, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/// Writes one judged order (any decision). Idempotent on `requestId`; never throws.
export async function putOrder(
  admin: OrdersAdmin,
  params: { userId: string; captureId: string; requestId: string; order: Order; decision: Decision; rawVerb?: string },
): Promise<PutResult> {
  const { order, decision } = params;
  try {
    const { data, error } = await admin.rpc("voyage_animal_order_put_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_request: params.requestId,
      p_act: putAct(order.act),
      p_params: putParams(order, params.rawVerb),
      p_decision: decision.decision,
      p_plan: decision.plan,
      p_reasons: decision.reasons.slice(0, 8),
      p_claim_true: order.claim ? decision.trust.pending_claim?.sensed ?? null : null,
    });
    if (error) {
      console.warn("voyage_animal_order_put_v1 failed", error.message);
      return { ok: false, code: "error", reason: "rpc" };
    }
    const row = obj(data);
    if (row?.ok === true) {
      return {
        ok: true,
        replay: row.replay === true,
        layer: row.layer === "engine" ? "engine" : "scene",
        engineOn: row.engine_on === true,
        arkDay: typeof row.effective_ark_day === "number" ? row.effective_ark_day : null,
      };
    }
    return { ok: false, code: str(row?.code) ?? "error", reason: str(row?.reason) ?? "unknown" };
  } catch (error) {
    console.warn("order put unavailable", error instanceof Error ? error.message : String(error));
    return { ok: false, code: "error", reason: "exception" };
  }
}

/// (lane ORDER-EXPERIENCE) What the animal was like and what was around it when it was asked: the judge's own read, kept beside the
/// order so its card can say "Right now: a lion is near · I'm tired today" and speak in its own temperament. No user id, no words.
export type OrderMoment = {
  temper: "bold" | "steady" | "shy";
  energy: "fresh" | "tired" | "spent";
  hungry: boolean;
  hunters_here: boolean;
  danger: string[];
  group_n: number;
};

/// The temperament band from the engine's boldness (ark-will/hash.ts temperamentOf, the scene's own): about one in five each way.
export function temperBand(bold: number): OrderMoment["temper"] {
  return bold > 0.33 ? "bold" : bold < -0.33 ? "shy" : "steady";
}

/// Writes the order's moment (ark_order_moment_put_v1; the database keeps it only while ark_order_story is on for this person and
/// answers `off` otherwise). Best effort: never throws, never blocks longer than `timeoutMs`.
/// True when the database kept it (the story switch is on for this person): the turn may then let the animal's temperament show.
export async function putOrderMoment(
  admin: OrdersAdmin,
  params: { userId: string; captureId: string; requestId: string; moment: OrderMoment },
  timeoutMs = 600,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(admin.rpc("ark_order_moment_put_v1", {
        p_user: params.userId,
        p_capture: params.captureId,
        p_request: params.requestId,
        p_moment: params.moment,
      })).then((answer) => {
        if (answer?.error) console.warn("ark_order_moment_put_v1 failed", answer.error.message);
        return (answer?.data as { ok?: unknown } | null)?.ok === true;
      }),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch (error) {
    console.warn("order moment unavailable", error instanceof Error ? error.message : String(error));
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/// The judge's own change to trust (followed harmless, harmful refused), once, after a put that was new. Never throws.
export async function applyJudgeTrust(
  admin: OrdersAdmin,
  params: { userId: string; captureId: string; decision: Decision; arkDay: number },
): Promise<boolean> {
  const { trust } = params.decision;
  // (lane orders-prelive) Its wits k (will's TrustUpdate.loss_scale) is stored on the trust row with every write, so the settle's
  // verified false alarm (the database's `alarm` key, applied by the outcome write-back) costs the same k. A warning the Ark will
  // check (a claim on an accepted or partial order, exactly the orders the write-back checks: delta 0 at judge time) is therefore
  // written too, carrying only the scale, so the row has it before the settle; nothing else is written for it.
  // (and its `sharp` flag beside it: only a sharp animal's first verified lie may take it below the belief threshold)
  const scale = typeof trust.loss_scale === "number" ? { loss_scale: trust.loss_scale, sharp: trust.sharp === true } : {};
  const kind = params.decision.decision;
  const settles = !!trust.pending_claim && (kind === "accept" || kind === "partial") && "loss_scale" in scale;
  if (trust.delta === 0 && trust.harmful_inc === 0 && !trust.false_claim && !settles) return true;
  try {
    const { error } = await admin.rpc("apply_animal_order_trust_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      // (lane will-data) A warning about a danger that cannot exist for this animal (`no_such_danger`) counts against the user NOW, as
      // half a verified false alarm (coordinator decision 12-18): will's judge already computed the cost in `delta` (it needs the
      // streak and the wits k), so the database is sent exactly that delta and the two counters, each ADDED (no `alarm` key: that is
      // the full §5 cost, applied at settle for verified claims). The refused order never reaches the engine, so nothing is counted twice.
      p_delta: trust.false_claim ? { trust: trust.delta, false_alarms: 1, false_streak: 1, ...scale } : {
        ...(trust.delta !== 0 || !settles ? { trust: trust.delta } : {}),
        ...(trust.harmful_inc > 0 ? { harmful: trust.harmful_inc } : {}),
        // A followed harmless order gains at most 0.06 an Ark day (the database holds the count too).
        ...(trust.delta > 0 ? { gain_cap: 0.06, ark_day: params.arkDay } : {}),
        ...scale,
      },
    });
    if (error) console.warn("apply_animal_order_trust_v1 failed", error.message);
    return !error;
  } catch (error) {
    console.warn("order trust unavailable", error instanceof Error ? error.message : String(error));
    return false;
  }
}
