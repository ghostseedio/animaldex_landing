// Web stand-in for AnimalDex supabase/functions/_shared/ark-ecology/types.ts (95 KB, the whole engine's types). Written by
// scripts/sync-orders-from-app.sh: temperament.ts (copied byte for byte apart from its `.ts` specifier) only reads these two
// shapes, and the web only calls temperamentOf(id). Not pinned: it is not a copy.
export interface Animal {
  id: string;
}
export interface World {
  config: { temperament?: { flee: number; persist: number; roam: number; mate: number } | null };
}
