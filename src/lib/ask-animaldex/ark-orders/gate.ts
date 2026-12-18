// Web twin of AnimalDex supabase/functions/_shared/ark-orders/gate.ts (app commit ed31c83a9). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders (lane orders-chat, 2026-12-18; DESIGN.md §13): who is let in. One rule, in the database: public.ark_orders_allowed(p_user)
// = app flag `ark_orders` on AND (`ark_orders_testers_only` off OR the account is on the tester list, ark_talk_testers).
// Off = nobody. The chat asks it once a minute per account per worker (like the Bond switches), never on a hello, a call
// or any thread that is not the owner's own card; any failure is "no".
//
// Pure apart from the `admin.rpc` it is handed: the web chat carries the same file.

export type OrdersAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

const TTL_MS = 60_000;
const MOST = 500;
const cache = new Map<string, { at: number; value: Promise<boolean> }>();

/// Whether Orders are on for this account. Cached a minute; false for anything unreadable.
export function ordersAllowed(admin: OrdersAdmin, userId: string | null | undefined, nowMs = Date.now()): Promise<boolean> {
  if (!userId) return Promise.resolve(false);
  const hit = cache.get(userId);
  if (hit && nowMs - hit.at < TTL_MS) return hit.value;
  if (cache.size >= MOST) {
    for (const [key, entry] of cache) {
      if (nowMs - entry.at >= TTL_MS) cache.delete(key);
    }
    if (cache.size >= MOST) cache.clear();
  }
  const value = Promise.resolve(admin.rpc("ark_orders_allowed", { p_user: userId })).then(
    (result) => !result.error && result.data === true,
    () => false,
  );
  cache.set(userId, { at: nowMs, value });
  return value;
}

/// Orders only in the OWNER's own card thread (lane will-tune): the gate's word AND the card is theirs. A visitor in someone
/// else's card thread is never asked the order question in the turn read (about 350 tokens a turn saved; the read is
/// main's byte for byte) and never has its read skipped for a quick order. Any failure is "no".
export function ownerOrdersGate(
  allowed: PromiseLike<boolean>,
  cardOwner: PromiseLike<string | null | undefined>,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return Promise.resolve(false);
  return Promise.all([
    Promise.resolve(allowed).then((on) => on === true, () => false),
    Promise.resolve(cardOwner).then((owner) => owner ?? null, () => null),
  ]).then(([on, owner]) => on && owner === userId);
}

/// For tests: forget the cached answers.
export function resetOrdersGateCache(): void {
  cache.clear();
}
