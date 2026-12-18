/**
 * Wildfire in the live log (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §12, behind the app switch
 * `ark_environment`): the record's `fire_started` ("Grassland: lightning has started a wildfire"), `fire_spread`
 * ("Grassland: the wildfire is spreading"), `fire_out` ("Grassland: the wildfire is out") and `burned` ("A Leopard
 * Tortoise was caught by the wildfire": an uncarded animal the front reached with no refuge; carded animals always escape);
 * with fire parity (lane SIM-EVENTS, engine fire_warning) `fire_warning` ("Grassland: smoke on the wind, a wildfire is coming")
 * and `lived_through_fire` ("Your zebra got away from the wildfire": a carded animal the front reached).
 * The zone from the read's `fire` (or the raw payload), a burned animal's own zone, else the row's kind's wild zone.
 *
 * Words: the reader's `ark.live.fireStarted` / `fireSpread` / `fireOut` / `fireBurned` (45 languages) and the zone's name
 * from `ark.zones`, English under a missing one (here, as `en.json` has them: the Ark page's static JavaScript is at its
 * budget). Each line is sent pre-said in `line`. Read with the scene, never in the Ark page's static JavaScript.
 */

import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {fireRows, type FireRow} from "@/ark-scene/wildfire-scene";
import {ARK_DROUGHT_ZONE_ENGLISH} from "@/ark-scene/live/drought-lines";
import type {ArkSnapshot} from "@/ark-scene/types";

/** The lines' English, as `en.json` has it (`ark.live`). */
export const ARK_FIRE_ENGLISH = {
    fireStarted: "{zone}: lightning has started a wildfire",
    fireSpread: "{zone}: the wildfire is spreading",
    fireOut: "{zone}: the wildfire is out",
    fireBurned: "{aAnimal} was caught by the wildfire",
    fireWarning: "{zone}: smoke on the wind, a wildfire is coming",
    fireLived: "{aAnimal} got away from the wildfire"
} as const;
type FireKey = keyof typeof ARK_FIRE_ENGLISH;
const KEY: Record<FireRow["kind"], FireKey> = {fire_started: "fireStarted", fire_spread: "fireSpread", fire_out: "fireOut", burned: "fireBurned", fire_warning: "fireWarning", lived_through_fire: "fireLived"};

/** One fire line's words: the reader's over English. */
export function fireText(row: Pick<FireRow, "kind" | "zone" | "animal">, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): string {
    const live = words.live as unknown as Partial<Record<FireKey, string>>;
    const key = KEY[row.kind];
    const zone = zones?.[row.zone] || ARK_DROUGHT_ZONE_ENGLISH[row.zone] || row.zone;
    const said = fillArkWords(live[key] || ARK_FIRE_ENGLISH[key], {zone, aAnimal: row.animal ? arkWithArticle(row.animal.name, words) : ""});
    return said ? said[0].toLocaleUpperCase() + said.slice(1) : said;
}

/** The rows' fire moments as log items, oldest first. `from` (ms): none older; `seen`: ids already said. */
export function fireItems(raw: unknown, snapshot: ArkSnapshot | null, from: number, seen: (key: string) => boolean, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of fireRows(raw, snapshot)) {
        const id = `fire:${row.id}`;
        if (row.at < from || seen(id)) continue;
        const animal = row.animal;
        items.push({
            id,
            // (Its dot: a fire, its smoke and a death are hard news; the fire out and an animal that got away are good news.)
            kind: row.kind === "fire_out" || row.kind === "lived_through_fire" ? "revived" : "gone",
            source: "server",
            key: row.kind === "burned" ? `burned:${animal?.species_profile_id ?? animal?.name}` : row.kind === "lived_through_fire" ? `lived:${animal?.id}` : `${row.kind}:${row.fire ?? row.zone}`,
            animal: animal?.name ?? (row.species || row.zone),
            other: null,
            count: 1,
            eggs: null,
            line: fireText(row, words, zones),
            focus: {animalId: null, speciesId: animal?.species_profile_id ?? null, zone: row.zone}
        });
    }
    return items;
}
