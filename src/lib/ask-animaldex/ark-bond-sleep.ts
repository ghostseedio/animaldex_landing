// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-sleep.ts (bond-chat lane; paths only).
// Animal Bond (bond-chat lane): when the animal slept, for the diary's derived lines (CONTRACT "Diary": derived lines
// are slept from/to and the place label; bond-db 12-13: the read returns no sleep rows, the chat derives them here
// the same way the scene and the engine do, from ark-positions' sleep.json and awakeAtHour).
//
// The web twin is src/lib/ask-animaldex/ark-bond-sleep.ts (the scene's sha-pinned positions copy).

import { awakeAtHour, islandHours, type SleepTable, sleepOf } from "@/ark-scene/positions/positions";
import sleepJson from "@/ark-scene/positions/sleep.json";
import { ARK_ISLAND_OFFSET_HOURS } from "@/lib/ask-animaldex/ark-kin-activity";
import { newcomerAwake } from "@/lib/ask-animaldex/ark-newcomer";

const SLEEP_TABLE = sleepJson as unknown as SleepTable;

/// Whether the animal is awake at a real moment (epoch ms), or null when its activity is unknown (never guessed).
export function bondAwakeAt(params: {
  activity: string | null;
  animalId: string | null;
  kindSpeciesProfileId: string | null;
  /// When it came aboard: awake for its first two hours (ark-newcomer.ts).
  aboardSince?: string | null;
}): ((ms: number) => boolean) | null {
  const activity = params.activity;
  if (!activity || !["diurnal", "nocturnal", "crepuscular", "any"].includes(activity)) return null;
  const sleep = activity === "any" && params.animalId
    ? sleepOf(SLEEP_TABLE, params.animalId, params.kindSpeciesProfileId, params.kindSpeciesProfileId)
    : null;
  return (ms: number) => newcomerAwake(params.aboardSince, ms) || awakeAtHour(activity, islandHours(ms, ARK_ISLAND_OFFSET_HOURS), sleep);
}
