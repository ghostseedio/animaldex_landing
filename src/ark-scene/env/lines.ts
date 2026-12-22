/**
 * The environment layer's live-log chunk (lane ark-env-scene2): loaded with a dynamic import only once the record shows
 * an environment row and the app switch `ark_environment` reads on (`live/controller.ts`). It says the drought's, the
 * fire's, the crops' and the swarms' lines (`live/drought-lines.ts`, `live/fire-lines.ts`, `live/bloom-lines.ts`) and lets
 * the shared decoder take their kinds (`setEnvKinds`). The Ark page's static JavaScript and the scene's first chunk carry
 * none of it (`src/lib/ark-env-lazy.test.ts`).
 */

import {ARK_EVENT_KIND_SET} from "@/lib/ark-life";
import type {ArkLiveItem, ArkLiveText} from "@/lib/ark-live-log";
import type {ArkSnapshot} from "@/ark-scene/types";
import {ENV_KINDS} from "@/ark-scene/env/detect";
import {droughtItems} from "@/ark-scene/live/drought-lines";
import {fireItems} from "@/ark-scene/live/fire-lines";
import {FIRE_LIFE_KINDS} from "@/ark-scene/wildfire-scene";
import {bloomItems} from "@/ark-scene/live/bloom-lines";

/**
 * The shared decoder (`ark-life.ts` decodeArkEvents) takes the environment's kinds while `on` (the switch read yes), so a
 * row of theirs is an event like any other (no generic line is said of them: their own lines are). Off: exactly as before.
 */
export function setEnvKinds(on: boolean): void {
    // (Fire parity's two kinds are listed with the fire, not in the front door: the page's static JavaScript is at its budget.)
    for (const kind of [...ENV_KINDS, ...FIRE_LIFE_KINDS]) {
        if (on) ARK_EVENT_KIND_SET.add(kind);
        else ARK_EVENT_KIND_SET.delete(kind);
    }
}

/** A page of rows' environment lines, oldest first within each kind: the drought's, the fire's, the crops' and swarms'. */
export function envItems(raw: unknown, snapshot: ArkSnapshot | null, from: number, seen: (key: string) => boolean, words: ArkLiveText, zones?: Partial<Record<string, string | null>> | null): ArkLiveItem[] {
    return [...droughtItems(raw, snapshot, from, seen, words, zones), ...fireItems(raw, snapshot, from, seen, words, zones), ...bloomItems(raw, snapshot, from, seen, words, zones)];
}
