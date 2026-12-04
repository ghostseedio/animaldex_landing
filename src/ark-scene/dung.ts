/**
 * Dung (handover §5, owner 2026-11-15: "there's currently no pooping in the game, and sometimes animals will sniff
 * their poop after"). Acting only, never a record: a land mammal leaves a small dark mark where its day has it, at
 * moments that are a function of its id and the shared clock (so every viewer sees the same marks in the same places),
 * and the mark fades. Kept tasteful: a few small dark pellets or a pat, lit like the ground, nothing more.
 *
 * How often is real, by what it eats (droppings a day; an Ark day stands for a day):
 *   plant eaters   ~12   (cattle 10–15, horses 8–12, deer ~13 pellet groups, elephants 15–20: husbandry and
 *                         pellet-count field figures)
 *   mixed feeders   ~5
 *   meat and fish   ~2   (dogs and cats 1–3)
 * An animal that is standing still when its moment comes pauses for it (a carnivore squats), and sometimes turns and
 * sniffs it after; one on the move leaves it as it walks, as cattle and horses do.
 */

import type {ActPose} from "@/ark-scene/acts";
import {mapSpecies} from "@/ark-scene/map/species";
import type {ArkZone} from "@/ark-scene/types";

export type DungDiet = "plants" | "mixed" | "meat";

/** Droppings per Ark day. */
export const DUNG_PER_DAY: Record<DungDiet, number> = {plants: 12, mixed: 5, meat: 2};
/** A mark's life (s): fresh, then fading over its last third (beetles, rain and the sun take it). */
export const DUNG_LIFE_SECONDS = 20 * 60;
export const DUNG_PAUSE_SECONDS = 5;
export const DUNG_SNIFF_SECONDS = 4;
/** How often one that paused turns and sniffs it after (owner: "sometimes"). */
const SNIFF_SHARE = 0.35;

/** Who leaves dung the viewer can see: land mammals big enough (their rig's plan, their drawn length in m). */
export function leavesDung(plan: string | null, length: number, inWater: boolean): boolean {
    return !inWater && plan === "mammal" && length >= 0.25;
}

/** Its diet's group from its behaviour profile's diet (`behaviours.json`). */
export function dungDiet(diet: string | null | undefined): DungDiet {
    if (diet === "grazer" || diet === "browser" || diet === "fruit" || diet === "seeds" || diet === "algae" || diet === "nectar") return "plants";
    if (diet === "meat" || diet === "fish" || diet === "carrion" || diet === "blood") return "meat";
    return "mixed";
}

function unit(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

export type DungDrop = {key: string; slot: number; at: number};

/** Its droppings still on the ground at `epoch` (s): when each fell. `daySeconds`: an Ark day in real seconds. */
export function dungDrops(id: string, diet: DungDiet, epoch: number, daySeconds: number): DungDrop[] {
    const period = daySeconds / DUNG_PER_DAY[diet];
    const offset = unit(`dung:${id}`) * period;
    const last = Math.floor((epoch - offset) / period);
    const out: DungDrop[] = [];
    for (let slot = last; slot >= 0; slot--) {
        // (Each a little early or late, so a herd's never fall in step.)
        const at = slot * period + offset + (unit(`dung:${id}:${slot}`) - 0.5) * period * 0.5;
        if (at > epoch) continue;
        if (epoch - at > DUNG_LIFE_SECONDS) break;
        out.push({key: `dung:${id}:${slot}`, slot, at});
    }
    return out;
}

/** A mark's strength from its age (s): full, then fading over the last third. */
export function dungAlpha(age: number): number {
    if (age < 0 || age >= DUNG_LIFE_SECONDS) return 0;
    const fade = DUNG_LIFE_SECONDS / 3;
    return age < DUNG_LIFE_SECONDS - fade ? 1 : (DUNG_LIFE_SECONDS - age) / fade;
}

/** Whether it turns and sniffs this one after. */
export function sniffsAfter(key: string): boolean {
    return unit(`${key}:sniff`) < SNIFF_SHARE;
}

/** Where its mark lies: under its tail, half its length behind where its day has it (`p`, facing `yaw`). */
export function dungMarkAt(p: {x: number; z: number}, yaw: number, length: number): {x: number; z: number} {
    return {x: p.x - Math.sin(yaw) * length * 0.5, z: p.z - Math.cos(yaw) * length * 0.5};
}

/** How long the turn round to sniff it, and the turn back, take (s). */
const SNIFF_TURN = 1.5;

/**
 * Its pose while it pauses for one (`s` seconds since it fell, where its day has it `p`, facing `yaw`), or null when over
 * (`length`: its body's, kept for the callers; the mark's place is `dungMarkAt`'s).
 * A meat eater squats (its rear lowered); a plant eater just stands. Then, sometimes, it turns round on the spot (its
 * head comes to the mark under its tail, `dungMarkAt`), sniffs it, and turns back.
 *
 * ZOOGLITCH (the owner, 2026-11-24: zoo enclosures "glitch when I get close"): it stays where its day has it, start to
 * end, and ends facing as it began. It stood half its length ahead of its day's place (to bring the mark under its tail)
 * and ended turned round a quarter of its length back: an elephant of the live Ark's savanna went 2.2 m forward as the
 * pause began, and 1.1 m and half a turn in one frame as it ended.
 */
export function dungPose(p: {x: number; z: number}, yaw: number, base: number, diet: DungDiet, length: number, key: string, s: number): ActPose | null {
    const sniff = sniffsAfter(key);
    const end = DUNG_PAUSE_SECONDS + (sniff ? DUNG_SNIFF_SECONDS + SNIFF_TURN : 0);
    if (s < 0 || s >= end) return null;
    const mk = (yawNow: number, state: string, pitch: number): ActPose => ({x: p.x, z: p.z, base, yaw: yawNow, pitch, roll: 0, scale: 1, dim: 0, hidden: false, state, speed: 0});
    if (s < DUNG_PAUSE_SECONDS) {
        const k = Math.min(s / 0.8, 1, (DUNG_PAUSE_SECONDS - s) / 0.8);
        return mk(yaw, "scan", diet === "plants" ? 0 : -0.16 * Math.max(k, 0));
    }
    // Round (SNIFF_TURN s), the sniff, and back (SNIFF_TURN s, ending as it began).
    const t = s - DUNG_PAUSE_SECONDS;
    const smooth = (u: number) => {
        const c = Math.min(Math.max(u, 0), 1);
        return c * c * (3 - 2 * c);
    };
    const round = smooth(t / SNIFF_TURN) - smooth((t - DUNG_SNIFF_SECONDS) / SNIFF_TURN);
    const turning = t < SNIFF_TURN || t > DUNG_SNIFF_SECONDS;
    return {...mk(yaw + Math.PI * round, turning ? "walk" : "eat", 0.12 * round), meal: undefined};
}

/**
 * Dung users at real dung (AnimalDex decision 434; docs/ark/dung-and-logs.md in AnimalDex): the beetles and flies whose
 * stored microhabitats include dung (`map/species.ts`: a dung beetle, a rainbow scarab, a yellow dung fly, blow flies, a
 * house fly...) go to the freshest mark near them instead of standing at a fixed pat: dung beetles find a fresh pat
 * within minutes, by smell, from tens of metres (Hanski & Cambefort 1991), and flies land on it as soon. Acting only, as
 * the marks are: the server's dung (its food supply, behind `dung`) decides who is fed; this shows where.
 */
export const DUNG_VISIT_METRES = 30;
/** At most this many on one mark at once (the rest stay home). */
export const DUNG_VISIT_CROWD = 6;

const usesDung = new Map<string, boolean>();
/** Whether its kind lives on dung (its stored microhabitats). */
export function eatsDung(slug: string, zone: ArkZone): boolean {
    let on = usesDung.get(slug);
    if (on === undefined) usesDung.set(slug, (on = Boolean(mapSpecies(slug, zone)?.allowed.has("dung"))));
    return on;
}

/**
 * Its pose on a mark (`s` seconds into its visit): on the pat's rim, each at its own place round it, a beetle crawling
 * slowly round and into it, a fly hopping a little and settling again.
 */
export function dungVisitPose(mark: {x: number; z: number; size: number}, key: string, base: number, fly: boolean, s: number): ActPose {
    const u = unit(`${key}:visit`);
    const r = mark.size * (0.35 + 0.45 * unit(`${key}:ring`));
    const a = u * Math.PI * 2 + (fly ? 0 : s * 0.12);
    const x = mark.x + Math.cos(a) * r, z = mark.z + Math.sin(a) * r;
    const hop = fly ? Math.max(0, Math.sin(s * 1.3 + u * 20) - 0.85) * 0.25 : 0;
    return {x, z, base: base + hop, yaw: a + Math.PI / 2 + (fly ? Math.PI / 2 : 0), pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: hop > 0 ? "fly" : fly ? "rest" : "walk", speed: fly ? 0 : r * 0.12};
}

// MARK: Seen (resume14 items 5, 5b and 5c)

/**
 * The owner, 2026-12-04: "do animals produce dung btw? i don't see animations for it or anything", and "same for animals
 * peeing". The marks were there but a few 5 cm pellets the colour of the ground, a deer's no bigger than a rabbit's:
 * nothing at the distance the Ark is watched from. Now a mark is the size its body makes it (`dungSize`), on a damp patch
 * a little darker than the ground round it, and an animal urinates and marks its ground too, the same way: at moments
 * that are a function of its id and the shared clock (every viewer the same), in the stance its kind takes, leaving a
 * small wet patch that dries in minutes. Kept tasteful: no stream is drawn, only the stance and the patch.
 */

/** A mark's spread (m) by the body that left it: a cow's pat about 0.3 m, an elephant's boluses over half a metre, a fox's a few cm. */
export function dungSize(length: number): number {
    return Math.min(Math.max(length * 0.12, 0.06), 0.6);
}

/**
 * Urinations per Ark day, by diet (husbandry figures, roughly: cattle about 10 a day, horses 6–9, sheep 9–13; dogs 3–5,
 * cats 2–4). Territory marking is on top of these (`MARKS_PER_DAY`).
 */
export const URINE_PER_DAY: Record<DungDiet, number> = {plants: 9, mixed: 6, meat: 4};
/** A wet patch's life (s): it dries, shrinking from its edge (none is left after this). */
export const URINE_LIFE_SECONDS = 6 * 60;

/** How a kind marks its ground (`markerOf`): canids lift a leg on their routes, cats spray backwards, hippos spread their dung with the tail, rhinos keep middens. */
export type Marker = "canid" | "felid" | "hippo" | "rhino";

const CANID = /(^|-)(wolf|dog|fox|coyote|jackal|dhole|bulldog)$/;
const FELID = /(^|-)(cat|lion|tiger|leopard|jaguar|cheetah|cougar|lynx|bobcat|serval|caracal|ocelot|margay|kodkod|oncilla|jaguarundi|wildcat)$|^domestic-cat/;

/** The kinds that mark territory (owner: "wolves, dogs, foxes, big cats spraying, hippos, rhinos"), by name: the prairie dog, the flying fox, the sea lions and the aardwolf are not. */
export function markerOf(slug: string): Marker | null {
    if (/hippopotamus/.test(slug)) return "hippo";
    if (/rhinoceros$/.test(slug)) return "rhino";
    if (/prairie|flying|sea-lion|aardwolf|lion-tamarin/.test(slug)) return null;
    if (CANID.test(slug)) return "canid";
    if (FELID.test(slug)) return "felid";
    return null;
}

/**
 * Marks per Ark day on top of the plain ones: a travelling wolf's raised-leg marks come every few hundred metres on its
 * routes (Peters & Mech 1975, about 2 an hour of travel), a male more than a female; a tiger or a leopard sprays along
 * its paths through the day; a hippo spreads its dung on its trails and at its middens on the way to graze at night; a
 * rhino keeps going back to its middens.
 */
const MARKS_PER_DAY: Record<Marker, {m: number; f: number}> = {canid: {m: 10, f: 4}, felid: {m: 8, f: 4}, hippo: {m: 6, f: 3}, rhino: {m: 4, f: 3}};

export type MomentKind = "dung" | "urine" | "mark";
/** One moment of its day: what, when it comes (s), the key its mark and pause go by. */
export type BodyMoment = {kind: MomentKind; key: string; at: number};

function momentsOf(prefix: string, id: string, perDay: number, life: number, epoch: number, daySeconds: number, kind: MomentKind): BodyMoment[] {
    if (!(perDay > 0)) return [];
    const period = daySeconds / perDay;
    const offset = unit(`${prefix}:${id}`) * period;
    const last = Math.floor((epoch - offset) / period);
    const out: BodyMoment[] = [];
    for (let slot = last; slot >= 0; slot--) {
        const at = slot * period + offset + (unit(`${prefix}:${id}:${slot}`) - 0.5) * period * 0.5;
        if (at > epoch) continue;
        if (epoch - at > life) break;
        out.push({kind, key: `${prefix}:${id}:${slot}`, at});
    }
    return out;
}

/** Its sex for the stance: the record's where the Ark sends it, else a coin from its id. */
export function sexOf(id: string, sex: "m" | "f" | null | undefined): "m" | "f" {
    return sex === "m" || sex === "f" ? sex : unit(`sex:${id}`) < 0.5 ? "m" : "f";
}

/**
 * Its dung, urinations and marks whose marks are still on the ground at `epoch` (s), newest first within each: the same
 * for every viewer. Dung as `dungDrops` (keys unchanged); urine and marks fade sooner (`URINE_LIFE_SECONDS`). A hippo's
 * and a rhino's marks are dung (spread, or on a midden); a canid's and a cat's are urine.
 */
export function bodyMoments(id: string, slug: string, diet: DungDiet, sex: "m" | "f" | null | undefined, epoch: number, daySeconds: number, life = DUNG_LIFE_SECONDS): BodyMoment[] {
    const out: BodyMoment[] = dungDrops(id, diet, epoch, daySeconds)
        .filter((d) => epoch - d.at <= life)
        .map((d) => ({kind: "dung" as const, key: d.key, at: d.at}));
    out.push(...momentsOf("urine", id, URINE_PER_DAY[diet], Math.min(life, URINE_LIFE_SECONDS), epoch, daySeconds, "urine"));
    const marker = markerOf(slug);
    if (marker) out.push(...momentsOf("mark", id, MARKS_PER_DAY[marker][sexOf(id, sex)], marker === "hippo" || marker === "rhino" ? life : Math.min(life, URINE_LIFE_SECONDS), epoch, daySeconds, "mark"));
    return out;
}

/** Whether a moment leaves dung (a plain one, a hippo's spread, a rhino's midden) or a wet patch. */
export function momentIsDung(kind: MomentKind, slug: string): boolean {
    const marker = markerOf(slug);
    return kind === "dung" || (kind === "mark" && (marker === "hippo" || marker === "rhino"));
}

/** How long it stops for a moment (s): dung its pause; a big grazer's urination longer (a horse or a cow stands 10 s and more), a mark a moment. */
export function momentSeconds(kind: MomentKind, length: number): number {
    if (kind === "dung") return DUNG_PAUSE_SECONDS;
    if (kind === "mark") return 2.5;
    return length >= 1.2 ? 8 : 4;
}

/** A wet patch's spread (m): a cow's or a horse's over half a metre, a dog's a hand or two; a mark's a spray, smaller. */
export function urineSize(kind: MomentKind, length: number): number {
    return kind === "mark" ? Math.min(Math.max(length * 0.1, 0.06), 0.25) : Math.min(Math.max(length * 0.22, 0.08), 0.8);
}

/** A wet patch's spread now, as it dries from its edge (`age` s); 0 once dry. */
export function urineDrying(age: number): number {
    if (age < 0 || age >= URINE_LIFE_SECONDS) return 0;
    const u = age / URINE_LIFE_SECONDS;
    return Math.min(1, age / 2) * Math.sqrt(1 - u);
}

/**
 * Its stance for a urination or a mark (`s` seconds in, where its day has it `p`, facing `yaw`), or null when over. Where
 * the rig allows: the whole body's pitch and roll (no rig here lifts one leg or the tail on its own), eased in and out.
 *  - a male canid's mark: a leg lifted, the body leaning off it (a roll), a female's and every small carnivore's: a squat;
 *  - a cat's spray: standing, its rear raised a little toward what it marks; a cat's urination: a squat;
 *  - a horse or a cow: the standing stretch, its hind end a little lower;
 *  - a hippo's dung-spread and a rhino's midden: standing (the scatter is in the mark).
 */
export function momentPose(kind: MomentKind, p: {x: number; z: number}, yaw: number, base: number, diet: DungDiet, length: number, slug: string, sex: "m" | "f", s: number): ActPose | null {
    const end = momentSeconds(kind, length);
    if (s < 0 || s >= end) return null;
    const k = Math.max(0, Math.min(s / 0.6, 1, (end - s) / 0.6));
    const marker = markerOf(slug);
    let pitch = 0;
    let roll = 0;
    if (marker === "canid" && kind === "mark" && sex === "m") roll = 0.2;
    else if (marker === "felid" && kind === "mark") pitch = 0.07;
    else if (marker === "hippo" || marker === "rhino") pitch = 0;
    else if (diet === "plants") pitch = length >= 1.2 ? -0.07 : -0.04;
    else pitch = -0.17;
    return {x: p.x, z: p.z, base, yaw, pitch: pitch * k, roll: roll * k, scale: 1, dim: 0, hidden: false, state: "scan", speed: 0};
}
