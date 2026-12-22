/* Ported from the apps' supabase/functions/_shared/animal-next-data.ts (AnimalDex 3.4 C34-TALK, 2026-12-09; SHOWCASE 2026-12-19, app e9e6e3546): keep the two in step. */
/// The reads and writes behind the one next chip (animal-next.ts) and the Ark
/// story a hello may pick up (3.4 C34-TALK). Each one never fails a turn: a
/// missing table or a failed read is "nothing".

import { type NextType, offersLetPass, seeTaste, showcaseCapped } from "./next";

type Admin = { from: (table: string) => any };

/// How far back an offer they let pass still counts.
export const NEXT_LET_PASS_DAYS = 14;

/// The offers this person let pass with this animal lately, newest first.
export async function loadNextLetPass(admin: Admin, userId: string, speciesProfileId: string, now = new Date()): Promise<NextType[]> {
  return (await loadNextTaste(admin, userId, speciesProfileId, now)).letPass;
}

/// The offers they let pass, and how they take the animal's picture offers (`seeTaste`). One read.
/// (SHOWCASE: `capped`, today's few feature offers are made: showcaseCapped.)
export async function loadNextTaste(
  admin: Admin,
  userId: string,
  speciesProfileId: string,
  now = new Date(),
): Promise<{ letPass: NextType[]; seeLikes: boolean; capped?: boolean }> {
  try {
    const since = new Date(now.getTime() - NEXT_LET_PASS_DAYS * 86_400_000).toISOString();
    const { data, error } = await admin.from("animal_chat_next_events")
      .select("type, event, created_at")
      .eq("user_id", userId)
      .eq("species_profile_id", speciesProfileId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error || !Array.isArray(data)) return { letPass: [], seeLikes: false };
    return { letPass: offersLetPass(data, now), seeLikes: seeTaste(data, now).likes, capped: showcaseCapped(data, now) };
  } catch {
    return { letPass: [], seeLikes: false };
  }
}

/// The table is not there yet (the migration is not applied): nothing to say.
function tableMissing(error: { code?: string; message?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "");
}

/// The chip the server sent under a reply. Best effort.
export async function recordNextShown(admin: Admin, input: {
  userId: string;
  speciesProfileId: string;
  captureId: string | null;
  type: NextType;
  surface: "app" | "web";
}): Promise<void> {
  try {
    const { error } = await admin.from("animal_chat_next_events").insert({
      user_id: input.userId,
      species_profile_id: input.speciesProfileId,
      capture_id: input.captureId,
      type: input.type,
      event: "shown",
      surface: input.surface,
    });
    if (error && !tableMissing(error)) console.warn("animal_chat_next_events write failed", error.message);
  } catch (error) {
    console.warn("animal_chat_next_events write failed", error instanceof Error ? error.message : String(error));
  }
}

/// The Warmup's standing from animal_chat_owner_progress, or null.
export function ownerWarmup(progress: Record<string, unknown> | null | undefined): { available: boolean; passed: boolean } | null {
  const raw = progress?.warmup;
  if (!raw || typeof raw !== "object") return null;
  const warmup = raw as Record<string, unknown>;
  return { available: warmup.available === true, passed: warmup.passed === true };
}

export type ArkStoryToday = { body: string; at: string };

/// How long a story stays "today's" for a hello.
export const ARK_STORY_FRESH_HOURS = 36;

/// The newest Ark story this capture's animal sent them, while it is fresh.
export async function loadArkStoryToday(admin: Admin, input: { userId: string; captureId: string; now?: Date }): Promise<ArkStoryToday | null> {
  try {
    const now = input.now ?? new Date();
    const since = new Date(now.getTime() - ARK_STORY_FRESH_HOURS * 3_600_000).toISOString();
    const { data, error } = await admin.from("animal_messages")
      .select("body, created_at")
      .eq("user_id", input.userId)
      .eq("capture_id", input.captureId)
      .eq("kind", "ark_story")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data || typeof data.body !== "string" || !data.body.trim()) return null;
    return { body: data.body.replace(/\s+/g, " ").trim().slice(0, 900), at: String(data.created_at ?? "") };
  } catch {
    return null;
  }
}

/// The story for the prompt: it was already sent as the animal's own message,
/// so a hello may pick it up in a line, never retell it or add to it.
export function arkStoryTodayLines(story: ArkStoryToday, options: { greeting: boolean }): string[] {
  return [
    `ark_story_today — what happened to you on the Ark lately, already sent to them as your own message: ${JSON.stringify(story.body)}.`,
    options.greeting
      ? "In this hello you may pick it up in a line, the way a friend would (how you are after it, or whether they saw it). Never retell it, and never add anything that is not in it."
      : "Only if they bring it up or it truly fits: speak of it as yours, from what it says. Never add anything that is not in it.",
  ];
}
