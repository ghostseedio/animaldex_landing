// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-profile.ts (bond-chat lane; paths only).
// Animal Bond: the bond profile's tone (lane bond-chat; CONTRACT "Database" bond profile, audit §2.5).
//
// Behind bond_profile. The existing memory pass (Gemini first, after the answer has gone out) also returns a small
// tone delta for this person's animal: how this exchange nudges its manner with them (playful, calm, curious, bold,
// gentle). No new model call. apply_animal_bond_tone_delta (bond-db, service role) stores it per (user_id,
// capture_id), clamped to [-0.3, 0.3] and at most 0.05 a day; this side clamps the delta to ±0.05 too, so the drift is
// capped twice. One tone line goes into the uncached user turn: it colours how the animal speaks, never what it says
// happened, and the species' own nature always wins (rule 4).
//
// Pure apart from the two reads; the web ports it verbatim (src/lib/ask-animaldex/ark-bond-profile.ts).

export const BOND_TONE_KEYS = ["playful", "calm", "curious", "bold", "gentle"] as const;
export type BondToneKey = typeof BOND_TONE_KEYS[number];
export type BondTone = Partial<Record<BondToneKey, number>>;

/// CONTRACT: each dial within [-0.3, 0.3], drifting at most 0.05 a day.
export const BOND_TONE_LIMIT = 0.3;
export const BOND_TONE_DAILY_STEP = 0.05;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function clampMap(raw: unknown, limit: number): BondTone {
  const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const out: BondTone = {};
  for (const key of BOND_TONE_KEYS) {
    const value = typeof row[key] === "number" ? row[key] as number : typeof row[key] === "string" ? Number(row[key]) : NaN;
    if (!Number.isFinite(value)) continue;
    const clamped = round3(Math.max(-limit, Math.min(limit, value)));
    if (clamped !== 0) out[key] = clamped;
  }
  return out;
}

/// The memory pass's `bond_tone`, each dial clamped to ±0.05; null when it moves nothing.
export function parseBondToneDelta(raw: unknown): BondTone | null {
  const delta = clampMap(raw, BOND_TONE_DAILY_STEP);
  return Object.keys(delta).length > 0 ? delta : null;
}

/// A stored tone (animal_bond_profiles.tone), each dial clamped to ±0.3.
export function parseBondTone(raw: unknown): BondTone {
  return clampMap(raw, BOND_TONE_LIMIT);
}

/// The memory pass's extra rule, appended to its system prompt only while bond_profile is on.
export const BOND_TONE_RULE = [
  'Also return "bond_tone": {"playful":number,"calm":number,"curious":number,"bold":number,"gentle":number}, each',
  "between -0.05 and 0.05: how THIS exchange suggests the animal's manner with this person could drift (they joke and",
  "play: playful up; they want quiet: calm up; they ask a lot: curious up; they like a bit of swagger: bold up; they are",
  "going through something: gentle up). Use 0 for anything this exchange does not show; most exchanges are all zeros.",
  "Never because of how often or how rarely they come to talk.",
].join("\n");

/// The memory prompts with the tone rule, for a bond_profile turn. Off: the caller never calls this.
export function withBondToneRequest(prompts: { system: string; user: string }): { system: string; user: string } {
  return { system: `${prompts.system}\n${BOND_TONE_RULE}`, user: prompts.user };
}

const MORE: Record<BondToneKey, string> = {
  playful: "more playful",
  calm: "calmer",
  curious: "more curious",
  bold: "bolder",
  gentle: "gentler",
};
const LESS: Record<BondToneKey, string> = {
  playful: "less playful",
  calm: "livelier",
  curious: "less inquisitive",
  bold: "more reserved",
  gentle: "more matter-of-fact",
};

/// One tone line for the user turn, or [] when no dial has moved enough to show (under 0.05).
export function bondTonePromptLines(tone: BondTone | null): string[] {
  if (!tone) return [];
  const words: string[] = [];
  for (const key of BOND_TONE_KEYS) {
    const value = tone[key] ?? 0;
    if (Math.abs(value) < 0.05) continue;
    const size = Math.abs(value) >= 0.25 ? "much" : Math.abs(value) >= 0.15 ? "noticeably" : "a little";
    words.push(`${size} ${value > 0 ? MORE[key] : LESS[key]}`);
  }
  if (words.length === 0) return [];
  return [
    `bond_tone — over your time together your manner with them has drifted, always within your kind's own nature: ${
      words.join(", ")
    }. Let it colour only how you say things, never what you say happened, and never mention it.`,
  ];
}

export type BondProfileAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from?: (table: string) => unknown;
};

type ProfileQuery = {
  select: (columns: string) => {
    eq: (column: string, value: string) => {
      eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> };
    };
  };
};

/// The stored tone for this person's card (service role), or null when there is none or it cannot be read.
export async function loadBondTone(admin: BondProfileAdmin, params: { userId: string; captureId: string }): Promise<BondTone | null> {
  try {
    if (!admin.from) return null;
    const table = admin.from("animal_bond_profiles") as ProfileQuery;
    const { data, error } = await table.select("tone").eq("user_id", params.userId).eq("capture_id", params.captureId).maybeSingle();
    if (error || !data || typeof data !== "object") return null;
    const tone = parseBondTone((data as { tone?: unknown }).tone);
    return Object.keys(tone).length > 0 ? tone : null;
  } catch {
    return null;
  }
}

/// Stores a delta through apply_animal_bond_tone_delta (the database caps the daily drift). Never throws.
export async function applyBondToneDelta(
  admin: BondProfileAdmin,
  params: { userId: string; captureId: string; delta: BondTone },
): Promise<boolean> {
  try {
    const { error } = await admin.rpc("apply_animal_bond_tone_delta", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_delta: params.delta,
    });
    if (error) console.warn("apply_animal_bond_tone_delta failed", error.message);
    return !error;
  } catch (error) {
    console.warn("bond tone unavailable", error instanceof Error ? error.message : String(error));
    return false;
  }
}
