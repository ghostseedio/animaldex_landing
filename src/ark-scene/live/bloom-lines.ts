/**
 * Mast years, blooms and emergences in the live log (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13, behind
 * the app switch `ark_environment`): the record's `mast_began` by its type ("Woodland: a mast year, the trees are heavy with
 * nuts", "Rainforest: the whole forest is in flower at once", "Desert: a superbloom, the desert is carpeted in flowers"),
 * `mast_ended` by its type, and `emergence` by its type ("Grassland: winged termites are swarming, the birds are feasting",
 * "River and lake: mayflies are rising over the water in clouds"). Zone-level rows (no animal): the zone from the events
 * read's `mast` / `emergence` object, else the raw payload, else where the row's kind lives (`bloom.ts` bloomRows).
 *
 * Words: the reader's `ark.live.<key>` (45 languages) and the zone's name from `ark.zones`, English under a missing one
 * (here, as `en.json` has them: the Ark page's static JavaScript carries none of it). Read with the scene's lazy
 * environment chunk (`env/lines.ts`), never in the Ark page's static JavaScript.
 */

import type {ArkLiveItem, ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {bloomRows, type BloomRow} from "@/ark-scene/bloom";
import {ARK_DROUGHT_ZONE_ENGLISH} from "@/ark-scene/live/drought-lines";
import type {ArkSnapshot} from "@/ark-scene/types";

/** The lines' English, as `en.json` has it (`ark.live`). */
export const ARK_BLOOM_ENGLISH = {
    mastBegan: "{zone}: a mast year, the trees are heavy with nuts",
    bloomBegan: "{zone}: the whole forest is in flower at once",
    superbloomBegan: "{zone}: a superbloom, the desert is carpeted in flowers",
    mastEnded: "{zone}: the mast year is over",
    bloomEnded: "{zone}: the forest's flowering and fruiting is over",
    superbloomEnded: "{zone}: the superbloom has faded",
    alatesFlew: "{zone}: winged termites are swarming, the birds are feasting",
    mayfliesRose: "{zone}: mayflies are rising over the water in clouds"
} as const;
export type BloomKey = keyof typeof ARK_BLOOM_ENGLISH;

/** A row's line key: by its kind and type. */
export function bloomKey(row: Pick<BloomRow, "kind" | "type">): BloomKey {
    if (row.kind === "emergence") return row.type === "mayflies" ? "mayfliesRose" : "alatesFlew";
    const began = row.kind === "mast_began";
    if (row.type === "general_flowering") return began ? "bloomBegan" : "bloomEnded";
    if (row.type === "superbloom") return began ? "superbloomBegan" : "superbloomEnded";
    return began ? "mastBegan" : "mastEnded";
}

/** One line's words: the zone's name, the reader's words over English. */
export function bloomText(row: Pick<BloomRow, "kind" | "type" | "zone">, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): string {
    const live = words.live as unknown as Partial<Record<BloomKey, string>>;
    const key = bloomKey(row);
    const zone = zones?.[row.zone] || ARK_DROUGHT_ZONE_ENGLISH[row.zone] || row.zone;
    const said = fillArkWords(live[key] || ARK_BLOOM_ENGLISH[key], {zone});
    return said ? said[0].toLocaleUpperCase() + said.slice(1) : said;
}

/** The rows' crops and emergences as log items, oldest first. `from` (ms): none older; `seen`: ids already said. */
export function bloomItems(raw: unknown, snapshot: ArkSnapshot | null, from: number, seen: (key: string) => boolean, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of bloomRows(raw, snapshot)) {
        const id = `bloom:${row.id}`;
        if (row.at < from || seen(id)) continue;
        items.push({
            id,
            // (Its dot: a crop, a bloom and a swarm are good news; a crop's end neither good nor hard, said as one.)
            kind: "revived",
            source: "server",
            key: `${row.kind}:${row.zone}`,
            animal: row.species.name || row.zone,
            other: null,
            count: 1,
            eggs: null,
            line: bloomText(row, words, zones),
            focus: {animalId: null, speciesId: null, zone: row.zone}
        });
    }
    return items;
}
