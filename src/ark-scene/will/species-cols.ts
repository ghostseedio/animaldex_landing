// species.json's column order (shared by the generator scripts/ark-will-species.ts and the reader species.ts). Pure.

export const COLS = [
  "name", "stats", "power", "aggression", "danger", "massKg", "zone", "habitats", "loco", "social", "socialRaw", "diet",
  "predator", "eats", "foodOf", "hunt", "defence", "endurance", "sprintS", "weapon", "fighter", "play", "playStyles",
  "activity", "family", "order", "genus", "taxClass", "domestic", "call", "atoms", "pole",
] as const;

/**
 * The Power atoms the Will engine reads (Roblox PowerAtoms names): sentinel (warns kin), herd / recruit / pack (group
 * acts), stamina (lasts longer), bluff / warning / regal (displays), conceal / escape / dodge (hiding, getting away),
 * climb, armour, repel, giveup (makes a pursuer give up).
 */
export const POWER_ATOMS_KEPT = [
  "sentinel", "herd", "recruit", "pack", "stamina", "bluff", "warning", "regal", "conceal", "escape", "dodge", "climb",
  "armour", "repel", "giveup",
];
