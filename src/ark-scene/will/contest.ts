// CONTEST: who wins a stand-off (port of animaldex-roblox src/shared/Game/Contest.luau, brief-game-launch 4; golden
// vectors: golden-roblox.json "contest", produced by scripts/ark-will-golden.py running the Luau module itself).
//   strength = max(power, 1) · scale³ · (1 + BOLD/2 · clamp(bold, -1, 1))
//   P(a beats b) = a^k / (a^k + b^k), k = SHARPNESS 4
// Across kinds (DESIGN §4.2) the Will engine's crossStrength takes scale³ = mass^(1/3): the battle power already carries
// the kind's size (it is built from the 5 stats, size among them), so the body mass enters damped, not to the 4th power
// twice (with scale³ = mass a lion would beat a zebra 7% of the time; with mass^(1/3) about even, a bear over an
// orangutan 89%).
// Pure.

export const SHARPNESS = 4;
export const BOLD = 0.3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Contest.strength. */
export function strength(power: number, scale: number, bold: number): number {
  return Math.max(power, 1) * Math.max(scale, 0.05) ** 3 * (1 + (BOLD / 2) * clamp(bold, -1, 1));
}

/** Contest.chance: the chance that a (strength sa) beats b (strength sb). */
export function chance(sa: number, sb: number): number {
  const a = Math.max(sa, 1e-6) ** SHARPNESS;
  const b = Math.max(sb, 1e-6) ** SHARPNESS;
  return a / (a + b);
}

/** Contest.decide: "a" or "b" for a roll u in [0, 1). */
export function decide(sa: number, sb: number, u: number): "a" | "b" {
  return u < chance(sa, sb) ? "a" : "b";
}

/** Stage weights (Roblox Combat: a young one fights at 0.8 of its kind's power, at 0.85 of its scale). */
export const STAGE_POWER = { baby: 0.5, young: 0.8, adult: 1, old: 0.85 } as const;

export const CROSS_MASS_POW = 1 / 3;

/**
 * Its strength against another kind: its battle power × stage, scale³ = mass^CROSS_MASS_POW (kg; the ratio is what
 * counts), its boldness. `massKg` already for its stage (callers scale a young one's mass).
 */
export function crossStrength(power: number, massKg: number, bold: number, stage: keyof typeof STAGE_POWER = "adult"): number {
  return strength(power * STAGE_POWER[stage], Math.max(massKg, 1e-4) ** (CROSS_MASS_POW / 3), bold);
}
