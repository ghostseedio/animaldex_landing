// FIGHT BACK: how an animal answers an attack by its real defence (port of animaldex-roblox
// src/shared/Game/FightBack.luau, owner 12-07 item 30 / 12-10 SURE; golden vectors: golden-roblox.json "fightback").
// The Will engine uses it for a `fight` order's own answer (DESIGN §4.2, §6): never a real fight (D2), the act becomes a
// display (threaten / mock charge / mob) or it turns back.
//   will = √clamp(ratio,0,16) · (0.4 + max(aggression, ARMED_BOLD[weapon])) · √((1+dom)/(1+attackerDom))
//          × 1.6 cornered × 1.5 young near × 1.2 a "threat" defender
//   act: spray ≥ MOB fight; fight ≥ 0.9; a big fighter cornered / with young ≥ 0.3; a group kind with ≥ 2 kin ≥ 0.3 mob;
//        ≥ 0.5 and (threat or ratio ≥ 0.8) threaten; else flee.
// Pure.

import type { Weapon } from "./types";

export const FIGHT = 0.9;
export const THREATEN = 0.5;
export const MOB = 0.3;
export const MOB_KIN = 2;
export const CORNERED = 1.6;
export const YOUNG = 1.5;
export const THREAT_DEF = 1.2;
export const DMG_BASE = 15;
export const DMG_POW = 0.6;
export const DMG_MIN = 2;
export const DMG_MOST = 45;
export const CHANCE_MOST = 0.6;
export const CHANCE_PER_WILL = 0.4;
export const CHANCE_LEAST = 0.15;
export const SURE_DOM = 0.9;
export const RISKY = 35;

export const ARMED_BOLD: Readonly<Record<string, number>> = { gore: 0.4, kick: 0.3 };
export const POWER: Readonly<Record<string, number>> = {
  kick: 1,
  gore: 1,
  bite: 0.8,
  claw: 0.9,
  sting: 0.6,
  spray: 0,
  peck: 0.4,
  tail: 0.7,
  coil: 0.8,
};

const BY_FAMILY: Readonly<Record<string, Weapon>> = {
  Equidae: "kick", Giraffidae: "kick", Struthionidae: "kick", Casuariidae: "kick", Dromaiidae: "kick",
  Rheidae: "kick", Macropodidae: "kick", Camelidae: "kick",
  Bovidae: "gore", Cervidae: "gore", Antilocapridae: "gore", Suidae: "gore", Tayassuidae: "gore",
  Rhinocerotidae: "gore", Elephantidae: "gore", Moschidae: "gore", Tragulidae: "gore",
  Mustelidae: "bite", Mephitidae: "spray", Canidae: "bite", Hyaenidae: "bite", Herpestidae: "bite",
  Viverridae: "bite", Procyonidae: "bite", Muridae: "bite", Cricetidae: "bite", Sciuridae: "bite",
  Castoridae: "bite", Hystricidae: "bite", Erethizontidae: "bite", Hippopotamidae: "bite",
  Cercopithecidae: "bite", Hominidae: "bite", Hylobatidae: "bite", Atelidae: "bite", Cebidae: "bite",
  Lemuridae: "bite", Dasyuridae: "bite", Didelphidae: "bite", Phocidae: "bite", Otariidae: "bite",
  Odobenidae: "gore", Tasmaniidae: "bite",
  Felidae: "claw", Ursidae: "claw", Ailuridae: "claw", Myrmecophagidae: "claw", Bradypodidae: "claw",
  Choloepodidae: "claw", Megalonychidae: "claw", Orycteropodidae: "claw", Manidae: "claw",
  Accipitridae: "claw", Falconidae: "claw", Strigidae: "claw", Tytonidae: "claw", Pandionidae: "claw",
  Anatidae: "peck", Laridae: "peck", Corvidae: "peck", Ardeidae: "peck", Gruidae: "peck", Ciconiidae: "peck",
  Stercorariidae: "peck", Phasianidae: "peck", Spheniscidae: "peck",
  Crocodylidae: "tail", Alligatoridae: "tail", Gavialidae: "tail", Varanidae: "tail", Iguanidae: "tail",
  Pythonidae: "coil", Boidae: "coil", Viperidae: "bite", Elapidae: "bite", Colubridae: "bite",
  Chelydridae: "bite", Trionychidae: "bite", Helodermatidae: "bite",
  Vespidae: "sting", Apidae: "sting", Formicidae: "sting", Scorpionidae: "sting", Buthidae: "sting",
};
const BY_CLASS: Readonly<Record<string, Weapon>> = {
  Mammalia: "bite", Aves: "peck", Squamata: "bite", Reptilia: "bite", Testudines: "none", Crocodylia: "tail",
  Amphibia: "none", Insecta: "none", Arachnida: "bite",
};
const SMALL_PECK_RATIO = 0.3;

/** The raw fields FightBack reads (the Roblox species record). */
export interface FightRaw {
  gills?: boolean;
  land?: boolean;
  family?: string;
  taxClass?: string;
  plan?: string;
  aggression?: number;
  massKg?: number;
  domestic?: boolean;
  breed?: boolean;
  island?: string;
  scientificName?: string;
}

/** FightBack.weapon. */
export function weaponOf(raw: FightRaw): Weapon {
  if (raw.gills === true || raw.land === false) return "none";
  const w = BY_FAMILY[raw.family ?? ""] ?? BY_CLASS[raw.taxClass ?? ""];
  if (w) return w;
  const plan = raw.plan;
  return plan === "mammal" ? "bite" : plan === "bird" ? "peck" : plan === "reptile" ? "bite" : "none";
}

export interface FightCtx {
  /** its mass / the attacker's */
  ratio: number;
  aggression: number;
  /** its dominance 0..100 */
  dom: number;
  attackerDom: number;
  cornered?: boolean;
  young?: boolean;
  kin?: number;
  social?: string;
  threat?: boolean;
  weapon?: Weapon;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** FightBack.will. */
export function will(c: FightCtx): number {
  const size = Math.sqrt(clamp(c.ratio, 0, 16));
  const bold = 0.4 + Math.max(clamp(c.aggression, 0, 1), ARMED_BOLD[c.weapon ?? ""] ?? 0);
  const rank = Math.sqrt((1 + Math.max(c.dom, 0)) / (1 + Math.max(c.attackerDom, 0)));
  let w = size * bold * rank;
  if (c.cornered) w *= CORNERED;
  if (c.young) w *= YOUNG;
  if (c.threat) w *= THREAT_DEF;
  return w;
}

export const BIG: Readonly<Record<string, boolean>> = {
  Ursidae: true, Felidae: true, Canidae: true, Hyaenidae: true, Hippopotamidae: true, Elephantidae: true,
  Rhinocerotidae: true, Suidae: true,
};
export const BIG_CATTLE_KG = 300;
export const FIGHTER_AGGRESSION = 0.5;

/** SpeciesData.FARM_TAXA / farm(raw). */
const FARM_TAXA = [
  "Bos taurus", "Bos indicus", "Bos grunniens", "Bos frontalis", "Bubalus bubalis", "Lama glama", "Vicugna pacos",
  "Ovis aries", "Capra hircus", "Equus caballus", "Equus asinus", "Camelus dromedarius", "Camelus bactrianus",
  "Sus scrofa domesticus", "Canis lupus familiaris", "Canis familiaris", "Felis catus", "Gallus gallus domesticus",
  "Cairina moschata domestica", "Anser anser domesticus", "Cavia porcellus", "Oryctolagus cuniculus domesticus",
];
export function isFarm(raw: FightRaw): boolean {
  if (raw.domestic === true || raw.breed === true || raw.island === "town") return true;
  const sn = raw.scientificName;
  if (typeof sn !== "string") return false;
  return FARM_TAXA.some((t) => sn === t || sn.startsWith(t + " "));
}

/** FightBack.fighter: a big fighter or a fierce one stands even against a bite too small to hurt it. */
export function isFighter(raw: FightRaw): boolean {
  if ((raw.aggression ?? 0.3) >= FIGHTER_AGGRESSION) return true;
  const fam = raw.family ?? "";
  if (BIG[fam]) return true;
  if (fam !== "Bovidae" || (raw.massKg ?? 0) < BIG_CATTLE_KG) return false;
  return !isFarm(raw);
}

const GROUPS: Readonly<Record<string, boolean>> = {
  herd: true, flock: true, group: true, colony: true, troop: true, pack: true, pair: false,
};

export type FightAct = "fight" | "mob" | "threaten" | "flee";
export interface FightResponse {
  act: FightAct;
  weapon: Weapon;
  chance: number;
  dmg: number;
  will: number;
  sure: boolean;
}

/** FightBack.response: `weapon` and `fighter` precomputed (species.json) or from weaponOf / isFighter. */
export function response(weapon: Weapon, fighter: boolean, c: FightCtx): FightResponse {
  c = { ...c, weapon };
  const w = will(c);
  let power = POWER[weapon] ?? 0;
  if (weapon === "peck" && c.ratio < SMALL_PECK_RATIO && (c.kin ?? 0) < MOB_KIN) power = 0;
  const dmg = power > 0 ? clamp(power * DMG_BASE * clamp(c.ratio, 0, 64) ** DMG_POW, DMG_MIN, DMG_MOST) : 0;
  let act: FightAct = "flee";
  if (weapon === "spray" && w >= MOB) act = "fight";
  else if (power > 0 && w >= FIGHT) act = "fight";
  else if (power > 0 && (c.cornered || c.young) && fighter && w >= MOB) act = "fight";
  else if (power > 0 && GROUPS[c.social ?? ""] && (c.kin ?? 0) >= MOB_KIN && w >= MOB) act = "mob";
  else if (w >= THREATEN && (c.threat || c.ratio >= 0.8)) act = "threaten";
  let chance = act === "fight" || act === "mob" ? clamp(w * CHANCE_PER_WILL, CHANCE_LEAST, CHANCE_MOST) : 0;
  const sure = act === "fight" && weapon !== "spray" && c.dom >= c.attackerDom * SURE_DOM;
  if (sure) chance = 1;
  return { act, weapon, chance, dmg: act === "fight" || act === "mob" ? dmg : 0, will: w, sure };
}

/** FightBack.risky: would attacking it risk a hard blow back? */
export function risky(weapon: Weapon, fighter: boolean, c: FightCtx): boolean {
  const r = response(weapon, fighter, c);
  return (r.act === "fight" || r.act === "mob") && r.dmg * Math.min(r.chance, CHANCE_MOST) >= RISKY * 0.5;
}
