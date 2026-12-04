/**
 * A zoo resident's pen as the town draws it (review finding 3). The town's pens are keyed by the enclosures the town
 * draws (`islands.ts` townPens: `zooLayout(open)`), and the town draws a resident where the zoo's homes rule puts it
 * (`islands/town/zoo-homes.ts`: its safari area, a new home such as the free-flight dome or a river house, or its type's
 * spread over the plots), not always in its stored `voyage_animals.enclosure`: a scarlet macaw stored in `aviaries-2`
 * flies in the dome, a lizard stored in `reptile_house-2` lives in `reptile_house-1`, a zebra stored in
 * `hoofstock_paddocks-1` grazes the safari's savanna. So the server binds a controlled zoo animal to
 * `zooPenOf(terrain, animal)`, the same rule the scene places it by (`placement.ts` zooResidents), for the same open set
 * (the atlas's, `Terrain.open`), never to `penOf(animal.enclosure)`.
 *
 * Pure (the scene's zoo-homes tables are data).
 */

import {takenPlots, zooEnclosureOf} from "@/ark-scene/islands/town/zoo-homes";
import {aquariumHall, HALL_SLOTS} from "@/ark-scene/islands/town/aquarium-hall";
import {RURAL_PENS} from "@/ark-scene/islands/town/rural";
import type {Terrain} from "@/ark-control/terrain";

/** What the rule reads of a zoo animal: its species, its stored enclosure, and its scientific name where known. */
export type ZooResident = {model_slug: string; enclosure: string | null; scientific_name?: string | null; area?: string | null};

const sets = new WeakMap<readonly string[], {taken: Set<string>; open: Set<string>}>();

/** The enclosure the town draws a zoo resident in, for this terrain's open set (`zoo-homes.ts` zooEnclosureOf). */
export function zooEnclosureFor(terrain: Pick<Terrain, "open">, animal: ZooResident): string | null {
    const open = terrain.open ?? [];
    let s = sets.get(open);
    if (!s) sets.set(open, (s = {taken: takenPlots(open), open: new Set(open)}));
    return zooEnclosureOf(animal, s.taken, terrain.open ? s.open : undefined);
}

/** A zoo resident's pen in the town's terrain: the pen of the enclosure the town draws it in, or null (it can't move). */
export function zooPenOf(terrain: Terrain, animal: ZooResident): number | null {
    const enclosure = zooEnclosureFor(terrain, animal);
    return enclosure ? terrain.penOf?.(enclosure) ?? null : null;
}

/**
 * Every pen the town may draw a zoo resident in (PC-FEEL, coordinator 70, 2026-12-04: "the server binds the animal to
 * the pen the page DRAWS it in"): its enclosure's (`zooPenOf`); for a resident of the aquarium hall, every open hall
 * plot's (the two plots are one hall, `aquarium-hall.ts`: its tank is chosen by its water and size, either side,
 * `tanks.ts` aquariumTankOf, by its body's length, which the server is not told); for a resident of the children's farm,
 * the countryside's fields too (past the farm's petting set it lives in one, `rural.ts` ruralPenOf: which, by its genus
 * and the whole town's list, the server cannot tell).
 */
export function zooPensOf(terrain: Terrain, animal: ZooResident): number[] {
    const own = zooPenOf(terrain, animal);
    const out = own === null ? [] : [own];
    const add = (key: string) => {
        const p = terrain.penOf?.(key) ?? null;
        if (p !== null && !out.includes(p)) out.push(p);
    };
    const drawn = zooEnclosureFor(terrain, animal) ?? "";
    if (HALL_SLOTS.includes(drawn) && aquariumHall()) for (const id of HALL_SLOTS) if ((terrain.open ?? []).includes(id)) add(id);
    if (drawn.startsWith("childrens_farm-")) for (const f of RURAL_PENS) add(f.id);
    return out;
}

/** A zoo resident's pen for a session starting at (x, z): of the pens it may be drawn in, the one there, else its enclosure's. */
export function zooPenAt(terrain: Terrain, animal: ZooResident, x: number, z: number): number | null {
    const pens = zooPensOf(terrain, animal);
    const here = terrain.cell(x, z)?.pen;
    return here !== undefined && pens.includes(here) ? here : pens[0] ?? null;
}
