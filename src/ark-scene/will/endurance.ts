// STAMINA BY ENDURANCE CLASS (port of animaldex-roblox src/shared/Game/Endurance.luau classify / sprintSeconds,
// owner approved 12-07 item 29; golden vectors: golden-roblox.json "endurance", every species classified by the Luau
// module itself). The Will engine uses the class for counted routines' give-up point (jumps, calls, runs: a sprinter
// tires sooner, an endurance kind later; DESIGN §4.6).
// Pure.

import type { EnduranceClass } from "./types";

const ENDURANCE_FAMILIES = new Set([
  "Canidae", "Hyaenidae", "Equidae", "Antilocapridae", "Camelidae", "Struthionidae", "Dromaiidae", "Rheidae", "Casuariidae",
]);
const SPRINT_FAMILIES = new Set(["Felidae", "Leporidae"]);
const GAZELLES = new Set(["Gazella", "Eudorcas", "Nanger", "Antidorcas", "Procapra"]);
const CATTLE = new Set(["Bos", "Bubalus", "Syncerus", "Bison", "Capra", "Ovis", "Ovibos"]);
const SLOW_FAMILIES = new Set(["Bradypodidae", "Megalonychidae", "Choloepodidae", "Phascolarctidae", "Lorisidae"]);
const MIGRANT_FAMILIES = new Set([
  "Anatidae", "Hirundinidae", "Apodidae", "Laridae", "Sternidae", "Scolopacidae", "Charadriidae", "Diomedeidae",
  "Procellariidae", "Hydrobatidae", "Stercorariidae", "Gruidae", "Ciconiidae",
]);
const REPTILES = new Set(["Reptilia", "Squamata", "Testudines", "Crocodylia", "Rhynchocephalia"]);
const PLAN_CLASS: Readonly<Record<string, string>> = {
  mammal: "Mammalia", bird: "Aves", reptile: "Reptilia", amphibian: "Amphibia", insect: "Insecta",
};

/** The raw fields Endurance reads. */
export interface EnduranceRaw {
  taxClass?: string;
  family?: string;
  genus?: string;
  plan?: string;
  hunt?: string[];
  canSwim?: boolean;
}

/**
 * Endurance.classify. `familyOfGenus`: a breed or morph has no family of its own; its genus's family from the playable
 * kinds (Roblox SpeciesData.playable()).
 */
export function classify(raw: EnduranceRaw, familyOfGenus: (genus: string) => string | undefined = () => undefined): EnduranceClass {
  let cls = raw.taxClass;
  let fam = raw.family;
  const genus = raw.genus;
  if (cls == null) cls = PLAN_CLASS[raw.plan ?? ""];
  if (fam == null && typeof genus === "string") fam = familyOfGenus(genus);
  if (cls === "Insecta") return "insect";
  if ((cls && REPTILES.has(cls)) || cls === "Amphibia") return "slow";
  if (cls === "Aves") {
    if (fam && ENDURANCE_FAMILIES.has(fam)) return "endurance";
    if (fam && MIGRANT_FAMILIES.has(fam)) return "migrant";
    return "bird";
  }
  if (cls === "Mammalia") {
    if (fam && SLOW_FAMILIES.has(fam)) return "slow";
    if (fam && ENDURANCE_FAMILIES.has(fam)) return "endurance";
    if ((fam && SPRINT_FAMILIES.has(fam)) || (genus && GAZELLES.has(genus))) return "sprinter";
    if (fam === "Bovidae") return genus && CATTLE.has(genus) ? "standard" : "endurance";
    if ((raw.hunt ?? []).some((h) => typeof h === "string" && h.includes("ambush")) && !raw.canSwim) return "sprinter";
  }
  return "standard";
}

export const SPRINT_S = { cheetah: 20, bigCat: 13, cat: 15, hare: 15, gazelle: 25, ambusher: 12 } as const;
const BIG_CATS = new Set(["Panthera", "Neofelis"]);

/** Endurance.sprintSeconds: a sprinter's all-out run, full to empty (s). */
export function sprintSeconds(raw: EnduranceRaw, familyOfGenus: (genus: string) => string | undefined = () => undefined): number {
  const genus = raw.genus;
  const fam = raw.family ?? (genus ? familyOfGenus(genus) : undefined);
  if (genus === "Acinonyx") return SPRINT_S.cheetah;
  if (genus && BIG_CATS.has(genus)) return SPRINT_S.bigCat;
  if (fam === "Felidae") return SPRINT_S.cat;
  if (fam === "Leporidae") return SPRINT_S.hare;
  if (genus && GAZELLES.has(genus)) return SPRINT_S.gazelle;
  return SPRINT_S.ambusher;
}

/**
 * The Will engine's stamina bonus by class for counted routines that tire (jump, call, run ×n, catalog acts ×n):
 * N_max gets + 2 × this (DESIGN §4.6). From the Roblox run drain multipliers (endurance 0.5×: +1; sprinter 2×: −0.5;
 * slow 3×: −1; insect short bursts −0.5; migrant/bird/standard 0).
 */
export const STAMINA_BONUS: Readonly<Record<EnduranceClass, number>> = {
  endurance: 1,
  sprinter: -0.5,
  slow: -1,
  insect: -0.5,
  migrant: 0,
  bird: 0,
  standard: 0,
};
