/**
 * Drought in the live log (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §3.4, behind the app switch
 * `ark_environment`): the record's `drought_began` ("Grassland: the rains have failed, a drought has begun") and
 * `drought_ended` ("Grassland: the rains are back, the drought is over"). Zone-level rows: the engine writes them with the
 * zone's most numerous plant eater as their kind and no animal; the zone comes from the read's `drought` (or the raw
 * `payload`), else from where that kind lives in the snapshot (`drought.ts` droughtRowZone). A row whose zone cannot be
 * told says nothing.
 *
 * Words: the reader's `ark.live.droughtBegan` / `droughtEnded` (45 languages) and the zone's name from `ark.zones`, English
 * under a missing one (here, as `en.json` has them: not in `ark-live-words.ts`, the Ark page's static JavaScript is at its budget). Each line is sent pre-said in `line`.
 * Read with the scene (the controller), never in the Ark page's static JavaScript.
 */

import type {ArkLiveItem, ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {droughtRows, type DroughtRow} from "@/ark-scene/drought";
import type {ArkSnapshot, ArkZone} from "@/ark-scene/types";

/** The lines' English, as `en.json` has it (`ark.live`): under a reader's words that lack them. */
export const ARK_DROUGHT_ENGLISH = {
    droughtBegan: "{zone}: the rains have failed, a drought has begun",
    droughtEnded: "{zone}: the rains are back, the drought is over"
} as const;

/** The drought zones' names as `en.json` has them (`ark.zones`): under a reader's words that lack one. */
export const ARK_DROUGHT_ZONE_ENGLISH: Readonly<Partial<Record<ArkZone, string>>> = {
    desert: "Desert",
    grassland: "Grassland",
    wetland: "Wetland",
    river_lake: "River and lake",
    mountains: "Mountains",
    seashore: "Seashore",
    woodland: "Woodland",
    rainforest: "Rainforest"
};

/** One drought line's words: the zone's name, the reader's words over English. */
export function droughtText(kind: DroughtRow["kind"], zone: ArkZone, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): string {
    const live = words.live as unknown as Partial<Record<"droughtBegan" | "droughtEnded", string>>;
    const key = kind === "drought_began" ? "droughtBegan" : "droughtEnded";
    const name = zones?.[zone] || ARK_DROUGHT_ZONE_ENGLISH[zone] || zone;
    const said = fillArkWords(live[key] || ARK_DROUGHT_ENGLISH[key], {zone: name});
    return said ? said[0].toLocaleUpperCase() + said.slice(1) : said;
}

/** The rows' drought moments as log items, oldest first. `from` (ms): none older; `seen`: ids already said. */
export function droughtItems(raw: unknown, snapshot: ArkSnapshot | null, from: number, seen: (key: string) => boolean, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of droughtRows(raw, snapshot)) {
        const id = `drought:${row.id}`;
        if (row.at < from || seen(id)) continue;
        items.push({
            id,
            // (Its dot: a drought is hard news, the rains back are good news.)
            kind: row.kind === "drought_ended" ? "revived" : "gone",
            source: "server",
            key: `${row.kind}:${row.zone}`,
            animal: row.species.name || row.zone,
            other: null,
            count: 1,
            eggs: null,
            line: droughtText(row.kind, row.zone, words, zones),
            focus: {animalId: null, speciesId: null, zone: row.zone}
        });
    }
    return items;
}
