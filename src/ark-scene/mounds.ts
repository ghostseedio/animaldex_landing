/**
 * Where the termite mounds stand and what each one is (scenery lane, the motion 100x pass; the mounds lane made them
 * real ones): the savanna's old mounds (always there, `props/areas.ts`) and the ones raised while termites are aboard
 * (`props/homes.ts`), each seated on its own slope. Pure and light, so the decor's scatter keeps its trunks out of
 * them, the mountain's rocks keep clear of them, and the collisions lane reads them (`props/areas.ts`
 * termiteMoundFootprints).
 *
 * **The forms are real ones** (`MOUND_FORMS`, each with its source; the meshes are `mound-shapes.ts`):
 *
 * | form | whose | as drawn | from |
 * |---|---|---|---|
 * | cathedral | Macrotermes of the African savanna (the repo's Termite: "Large fungus-growing Macrotermes mounds of packed clay") | 1.8–3.1 m: a cone with buttressed flanks, a spire and turrets; three variants: a closed spire leaning 19° to the midday sun, a cathedral of turrets and ridges, open chimneys at different heights | M. michaelseni "tall pillars that can stretch 2 to 3 m high" (Carey et al. 2019); "around 2.1 m in height, with a base diameter of 2.4 m", a "cone-shaped base, topped by a thin inclined cylindrical spire that is about twice the height of the base", a "northward tilt of approximately 19°", "inclined towards the north, at an angle equal to the local Sun's average zenith angle", and "the outwash pediment, seen at the base, is a product of erosion off the mound structure" (Fagundes, Ordonez & Yaghoobian 2020, after Turner 2000); M. bellicosus savanna mounds "more complex with many ridges and thin walls", large colonies' over 2 m (Korb & Linsenmair 1998, 2000); M. subhyalinus's open mounds, "multiple large ventilation shafts at different elevations" (after Darlington 1984, 1985); M. michaelseni and M. subhyalinus "both build tall mounds (>2 m) with spires or turrets" (Carey et al. 2019) |
 * | old | the same builders, long weathered (the savanna's standing old mounds) | 1.4–3 m: spire and turrets worn to stumps, deeper rills, lichen, grass at the foot | as above |
 * | slumped | an abandoned mound | the same foot, under half the height; grassed over; one variant with a 40 cm burrow and its spoil | aardvark burrow "a diameter of about 16 in (40 cm)", "2–3 m long, on a 45° angle" (Grzimek's, Tubulidentata); warthogs "often rely on abandoned burrows" (Zoological Studies 65:33) |
 * | dome | Macrotermes gilvus (the repo's Mound-building Termite: "dome-shaped or conical mounds of hard clay soil") | 0.34–0.6 m high, 0.7–1.2 m across, a smaller one beside it; no vents | size classes to "41–60 cm" high and "81–120 cm" across (Lee et al. 2012, Penang); "no clear air passage system in the mound" (Inoue, Vijarnsorn & Abe 1997) |
 * | blade | Amitermes meridionalis (the repo's Magnetic Termite: "flat, slab-shaped mounds up to about 4 metres tall, with the thin edges pointing north and south") | 1.8–3.1 m tall in the same proportions as the largest (4 × 2.5 × 1 m), its long axis north–south, grey | "up to 4 m (13 ft) tall, 2.5 m (8 ft 2 in) wide and 1 m (3 ft 3 in) deep", "wedge-shaped mound ... aligned with its main axis running north and south" (OzAnimals via Wikipedia, Amitermes meridionalis; Grigg 1973; Jacklyn 1992) |
 *
 * Not drawn, and why: Odontotermes (open chimneys and vent holes; in the Kenya highlands low lenticular mounds,
 * Darlington 1985) and Nasutitermes triodiae's towers ("more than 15 ft (4.6 m)") have no kind in the repo, and no
 * measured size was found for an Odontotermes mound a prop could be held to.
 */

import {arkWorld, hashString, onArkWorld, sampleGround, seeded, ZONE_SITES} from "@/ark-scene/world";
import {wildScenery} from "@/ark-scene/islands/wild/scenery";
import type {ArkZone} from "@/ark-scene/types";
import {MOUND_MEASURES, type MoundKind} from "@/ark-scene/mound-shapes";

/** Where a mound stands: its place, its size, the ground it keeps (whatever is drawn on it). */
export type MoundSite = {
    x: number;
    /** The ground under its middle, as its foot's plane has it (a little under the lowest ground beneath the foot). */
    y: number;
    z: number;
    turn: number;
    scale: number;
    /** The mound's height at scale 1 (m): its top is `y + h * scale`. */
    h: number;
    /** The radius of its solid foot (m): nothing stands or grows inside it. */
    foot: number;
    /** The ground's fall under it (rise per metre toward +x and toward +z): its foot follows the slope. */
    gx: number;
    gz: number;
    /** 0…1 its earth's own tone, and how much of the desert's paler sand is in it. */
    shade: number;
    pale: number;
};

/** A mound as drawn: its site, and what stands there (`mound-shapes.ts`). */
export type Mound = MoundSite & {form: MoundKind; variant: number};

/** Each form: whose mound it is and the real sizes it is drawn within (the sources are in this file's header). */
export const MOUND_FORMS: Record<MoundKind, {builder: string; real: string; source: string}> = {
    cathedral: {builder: "Macrotermes (African savanna)", real: "2–3 m high, about 2.1 m on a 2.4 m base; a cone, a spire about twice the cone's height tilted 19° to the sun, turrets, ridges, an outwash pediment", source: "Turner 2000 (Cimbebasia 16: 143–175) as given by Fagundes, Ordonez & Yaghoobian 2020 (R. Soc. Open Sci. 7: 191332); Carey et al. 2019 (J. Exp. Biol. 222: jeb212274); Korb & Linsenmair 1998, 2000 (Insectes Sociaux 45: 51–65, 47: 357–363); Darlington 1984, 1985"},
    old: {builder: "Macrotermes, weathered", real: "the same mound after years of rain: rounded, rilled, lichened", source: "as cathedral"},
    slumped: {builder: "abandoned, then dug by an aardvark", real: "burrow about 40 cm across, 2–3 m long", source: "Grzimek's Animal Life Encyclopedia, Tubulidentata; Zoological Studies 65:33"},
    dome: {builder: "Macrotermes gilvus (Southeast Asia)", real: "to 60 cm high and 120 cm across (largest class measured); dome or cone of hard clay, no vents", source: "Lee et al. 2012 (Ann. Entomol. Soc. Am. 105); Inoue, Vijarnsorn & Abe 1997 (J. Trop. Ecol. 13)"},
    blade: {builder: "Amitermes meridionalis (northern Australia)", real: "to 4 m tall, 2.5 m long, 1 m thick; long axis north–south", source: "OzAnimals via Wikipedia; Grigg 1973 (Aust. J. Zool. 21); Jacklyn 1992 (Oecologia 91)"}
};

/** A mound's foot: the radius of its solid base (m). */
export function moundFoot(mound: MoundSite): number {
    return mound.foot;
}

/** How big a mound's mesh is drawn (a uniform scale on the kind's modelled size). */
export function moundDrawScale(mound: Mound): number {
    const measure = MOUND_MEASURES[mound.form];
    // A slumped mound fills its site's foot; a gilvus dome is its own real size (the largest site its largest class).
    if (mound.form === "slumped") return mound.foot / measure.foot;
    if (mound.form === "dome") return Math.min(Math.max(mound.scale / 1.4, 0.55), 1);
    return (mound.h * mound.scale) / measure.height;
}

/** A mound's top over its seat (m), as drawn. */
export function moundTop(mound: Mound): number {
    return MOUND_MEASURES[mound.form].height * moundDrawScale(mound);
}

/**
 * The way a mound is turned (about up). A magnetic mound's long axis lies north–south (the world's z), "all aligned
 * roughly the same way": within a few degrees. The closed spire leans to the midday sun (south, +z), so it is turned
 * only a little. A burrow's mouth looks down the slope where there is one.
 */
export function moundTurn(mound: Mound): number {
    const wobble = (mound.turn / 6.2832) % 1;
    if (mound.form === "blade") return (wobble - 0.5) * 0.2;
    if (mound.form === "cathedral" && mound.variant === 0) return (wobble - 0.5) * 0.6;
    if (mound.form === "slumped" && mound.variant === 1 && Math.hypot(mound.gx, mound.gz) > 0.04) return Math.atan2(-mound.gx, -mound.gz);
    return mound.turn;
}

/** The steepest fall a mound's foot follows (rise over run): steeper ground than this it is dug into. */
const MAX_FALL = 0.5;

/**
 * A mound seated on its ground: the plane that best fits the ground under its foot (so its foot follows the slope),
 * lowered until no point of it is over the ground beneath, and a little more. Never floating, on any slope.
 */
function seat(x: number, z: number, foot: number): {y: number; gx: number; gz: number} {
    const points: Array<[number, number, number]> = [[0, 0, sampleGround(x, z).height]];
    for (const r of [0.5, 0.95]) {
        for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2 + r;
            const dx = Math.cos(a) * foot * r;
            const dz = Math.sin(a) * foot * r;
            points.push([dx, dz, sampleGround(x + dx, z + dz).height]);
        }
    }
    // Least squares on y = y0 + gx dx + gz dz (the rings are even about the middle, so the terms part).
    let sxx = 0;
    let szz = 0;
    let sxy = 0;
    let szy = 0;
    for (const [dx, dz, y] of points) {
        sxx += dx * dx;
        szz += dz * dz;
        sxy += dx * y;
        szy += dz * y;
    }
    let gx = sxx > 0 ? sxy / sxx : 0;
    let gz = szz > 0 ? szy / szz : 0;
    const fall = Math.hypot(gx, gz);
    if (fall > MAX_FALL) {
        gx *= MAX_FALL / fall;
        gz *= MAX_FALL / fall;
    }
    let y = Infinity;
    for (const [dx, dz, ground] of points) y = Math.min(y, ground - gx * dx - gz * dz);
    return {y: y - 0.04, gx, gz};
}

const frac = (v: number) => v - Math.floor(v);
/** A fixed 0…1 for a place (and a salt): the same for every viewer. */
function unit(x: number, z: number, salt: number): number {
    return frac(Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453);
}

/** A site, seated: `h` the height its foot is sized by (0.55 of it each way, as a Macrotermes mound's base is to its height). */
function site(x: number, z: number, turn: number, scale: number, h: number): MoundSite {
    const foot = h * 0.55 * scale;
    const ground = sampleGround(x, z);
    return {x, z, turn, scale, h, foot, ...seat(x, z, foot), shade: unit(x, z, 63), pale: Math.min(Math.max((ground.weights.desert ?? 0) * 1.4, 0), 1)};
}

/**
 * An old mound on a site: still standing but weathered, or slumped to a low dome (half of those with a burrow dug in).
 * A slumped one keeps its site's foot and stands under half as high.
 */
function oldMound(at: MoundSite, standing: boolean, variant: number): Mound {
    if (standing) return {...at, form: "old", variant};
    const measure = MOUND_MEASURES.slumped;
    return {...at, form: "slumped", variant, h: (measure.height * (at.foot / measure.foot)) / at.scale};
}

/** The mound's height at scale 1 on the bigger wild island (its generator draws them 2 m at its scale). */
const WILD_MOUND_H = 2;

/** The bigger wild island's savanna mounds, built once (its generator is seconds of work on a phone: primed from the scenery worker). */
let wildMounds: Mound[] | null = null;
onArkWorld(() => {
    wildMounds = null;
});

/** Runtime prebuild hook (runtime/prebuild.ts): the bigger wild island's savanna mounds, from the scenery worker. */
export function primeSavannaMounds(mounds: Mound[]): void {
    wildMounds = mounds;
}

/**
 * The savanna's old termite mounds (shared scenery: there whether termites are aboard or not): Macrotermes mounds no
 * colony keeps up any more, half of them still standing and weathered, half slumped (and half of those dug into by an
 * aardvark). On the bigger wild island (P3), its generator's: up to 18 over the savanna and the desert's edge, 14 m
 * apart and more.
 */
export function savannaMounds(): Mound[] {
    if (arkWorld() === "v2") {
        wildMounds ??= wildScenery()
            .filter((item) => item.kind === "mound")
            .map((item) => oldMound(site(item.x, item.z, item.yaw, item.scale, WILD_MOUND_H), unit(item.x, item.z, 61) < 0.5, unit(item.x, item.z, 62) < 0.5 ? 0 : 1));
        return wildMounds;
    }
    const at = ZONE_SITES.grassland;
    const mounds: Mound[] = [];
    // Today's three: one standing, one slumped with a burrow, one standing (the other variant).
    ([[-at.clearing - 6, 8, 1.2, true, 0], [at.clearing + 8, -5, 0.9, false, 1], [4, -at.clearing - 9, 1.05, true, 1]] as const).forEach(([dx, dz, s, standing, variant]) => {
        mounds.push(oldMound(site(at.x + dx, at.z + dz, dx, s, 2.4), standing, variant));
    });
    return mounds;
}

/**
 * The sites where termites raise mounds while they are aboard, on the savanna and the desert's edge (its own seed,
 * `props/sampler.ts` propRandom("termites"): the same sites every time, the same draws as before). Kept clear of
 * whether or not termites are aboard; what is drawn on each depends on which termites are (`raisedMounds`).
 */
export function activeTermiteMounds(): MoundSite[] {
    const random = seeded(hashString("termites") >>> 0);
    const items: MoundSite[] = [];
    for (const zone of ["grassland", "desert"] as ArkZone[]) {
        const at = ZONE_SITES[zone];
        for (let k = 0; k < 6; k++) {
            const a = random() * Math.PI * 2;
            const d = at.clearing + 2 + random() * 14;
            const x = at.x + Math.cos(a) * d;
            const z = at.z + Math.sin(a) * d;
            if (sampleGround(x, z).land < 0.9) continue;
            const turn = random() * 6;
            const scale = 0.8 + random() * 0.6;
            items.push(site(x, z, turn, scale, 2.2));
        }
    }
    return items;
}

/**
 * The repo's termite kinds and the mound each builds (their own species data: `docs/ark-map/species.json`, the
 * published species pages). `dry`: whether it also builds at the desert's edge (the Termite's range runs to "dry
 * scrub"; the magnetic termite's is floodplain and wet–dry savanna, M. gilvus's forest, plantation and garden).
 */
export const TERMITE_MOUNDS: Record<string, {form: MoundKind; dry: boolean}> = {
    termite: {form: "cathedral", dry: true},
    "mound-building-termite": {form: "dome", dry: false},
    "magnetic-termite": {form: "blade", dry: false}
};

/** A termite kind the table does not know builds as the Termite does (the group's own entry). */
const mounderOf = (slug: string) => TERMITE_MOUNDS[slug] ?? TERMITE_MOUNDS.termite;

/**
 * The mounds raised for the termite kinds aboard (their model slugs). Each site goes to one of the kinds that builds on
 * its ground (a site keeps its kind while that kind is aboard: a new kind takes only the sites it wins), a site at the
 * desert's edge only to a kind of dry country. A site whose foot would stand in an old mound's, or in a raised one's
 * before it, is left bare (its ground is still kept).
 */
export function raisedMounds(slugs: readonly string[]): Mound[] {
    const kinds = Array.from(new Set(slugs)).sort();
    if (!kinds.length) return [];
    const taken: MoundSite[] = [...savannaMounds()];
    const out: Mound[] = [];
    activeTermiteMounds().forEach((at, k) => {
        if (taken.some((other) => Math.hypot(other.x - at.x, other.z - at.z) < other.foot + at.foot)) return;
        const able = kinds.filter((slug) => at.pale < 0.5 || mounderOf(slug).dry);
        if (!able.length) return;
        // (The site's number first: the hash then differs all through, and no one kind wins every site.)
        const slug = able.reduce((best, next) => (hashString(`${k}|${next}`) > hashString(`${k}|${best}`) ? next : best));
        const form = mounderOf(slug).form;
        taken.push(at);
        out.push({...at, form, variant: Math.floor(unit(at.x, at.z, 64) * MOUND_MEASURES[form].variants) % MOUND_MEASURES[form].variants});
    });
    return out;
}

/** Every mound's site (the active ones too: kept clear of whether or not termites are aboard). */
export function allMounds(): MoundSite[] {
    return [...savannaMounds(), ...activeTermiteMounds()];
}
