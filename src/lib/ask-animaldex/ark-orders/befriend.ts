// Web twin of AnimalDex supabase/functions/_shared/ark-orders/befriend.ts (app commit 5c0f83cf0). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
// Orders / friendship (lane F-BEFRIEND, 2026-12-18; friendship audit A1 gap 3): is the order act `befriend` on? Three things say yes
// together: the app flag `ark_befriend` (the chat offers "go say hello to / make friends with <kind>"), the engine switches
// voyage_config `ties` (the friendship store) and `befriend` (the engine settles it), so no animal ever says "I'll go and make
// friends" for an order the Ark would turn away as off. The chat asks once a minute per worker (the flag and the two keys are global,
// not per account; who may give ORDERS at all is still ark_orders' gate, gate.ts); any failure is "no".
//
// Pure apart from the `admin` it is handed (service role): the web chat carries the same file.

export type BefriendAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => { in: (column: string, values: readonly string[]) => PromiseLike<{ data: unknown; error: unknown }> };
  };
};

const TTL_MS = 60_000;
let cache: { at: number; value: Promise<boolean> } | null = null;

/// The voyage_config rows ({key, value}) as a yes: both `ties` and `befriend` are a JSON true (or "true").
export function engineBefriendOn(rows: unknown): boolean {
  const on = new Set<string>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const { key, value } = row as { key?: unknown; value?: unknown };
    if (typeof key === "string" && (value === true || value === "true")) on.add(key);
  }
  return on.has("ties") && on.has("befriend");
}

/// Whether the chat offers `befriend`. Cached a minute per worker; false for anything unreadable.
export function befriendOffered(admin: BefriendAdmin, nowMs = Date.now()): Promise<boolean> {
  if (cache && nowMs - cache.at < TTL_MS) return cache.value;
  const value = (async () => {
    const flag = await admin.rpc("app_feature_enabled", { p_key: "ark_befriend" });
    if (flag.error || flag.data !== true) return false;
    const rows = await admin.from("voyage_config").select("key, value").in("key", ["ties", "befriend"]);
    return !rows.error && engineBefriendOn(rows.data);
  })().catch(() => false);
  cache = { at: nowMs, value };
  return value;
}

/// For tests: forget the cached answer.
export function resetBefriendCache(): void {
  cache = null;
}
