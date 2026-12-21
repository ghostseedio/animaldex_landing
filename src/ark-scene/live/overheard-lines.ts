/**
 * OVERHEARD-LOG (owner 2026-12-21): the live log's row for an ambient overheard conversation, said by the speech layer
 * (`speech-scene.ts` -> `lib/ark/overheard-log-bus.ts`), already in the reader's words with the species named and nobody else
 * (`lib/ark-overheard-log.ts`). A row of the Ark's record in look (solid): the conversation is server data. Its tap goes to its first
 * speaker's animal, whose card carries the strip with "Hear it".
 */

import type {ArkLiveItem} from "@/lib/ark-live-log";
import type {ArkOverheardRow} from "@/lib/ark-overheard-log";

/** How long the row is there to be tapped (ms): a little longer than a record line, a conversation takes a while to read. */
export const OVERHEARD_ROW_STAY_MS = 20_000;

export function overheardItem(row: ArkOverheardRow): ArkLiveItem {
    return {
        id: `overheard:${row.id}`,
        kind: "overheard",
        source: "server",
        key: `overheard:${row.id}`,
        animal: row.species,
        other: null,
        count: 1,
        eggs: null,
        line: row.text,
        stay: OVERHEARD_ROW_STAY_MS,
        focus: {animalId: row.animalId, speciesId: null, zone: null}
    };
}

/** The row's own sentence; null for every other line. */
export function overheardText(line: Pick<ArkLiveItem, "kind"> & Partial<Pick<ArkLiveItem, "line">>): string | null {
    return line.kind === "overheard" && line.line ? line.line : null;
}
