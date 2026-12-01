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
import type {Terrain} from "@/ark-control/terrain";

/** What the rule reads of a zoo animal: its species, its stored enclosure, and its scientific name where known. */
export type ZooResident = {model_slug: string; enclosure: string | null; scientific_name?: string | null; area?: string | null};

const taken = new WeakMap<readonly string[], Set<string>>();

/** The enclosure the town draws a zoo resident in, for this terrain's open set (`zoo-homes.ts` zooEnclosureOf). */
export function zooEnclosureFor(terrain: Pick<Terrain, "open">, animal: ZooResident): string | null {
    const open = terrain.open ?? [];
    let plots = taken.get(open);
    if (!plots) taken.set(open, (plots = takenPlots(open)));
    return zooEnclosureOf(animal, plots);
}

/** A zoo resident's pen in the town's terrain: the pen of the enclosure the town draws it in, or null (it can't move). */
export function zooPenOf(terrain: Terrain, animal: ZooResident): number | null {
    const enclosure = zooEnclosureFor(terrain, animal);
    return enclosure ? terrain.penOf?.(enclosure) ?? null : null;
}
