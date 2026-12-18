/**
 * Orders (lane orders-scene; ~/AnimalDex-work/animal-commands/DESIGN.md §6): a hunter that gave up on a herd on the alert,
 * the engine's `hunt_abandoned` (pursuit deterrence, Caro 2005: a group that has seen the hunter is not worth chasing).
 * The public feed's row names the hunter (`animal`) and the herd's alarm animal (`other`, or the payload's `by`); its
 * reason is `herd_alert`. Said in the live log ("A Lion gave up on a Plains Zebra: its herd saw it coming"), and acted in
 * the live world (`ArkSceneHandle.huntAbandoned`: the hunter breaks off, looks at the bunched group and walks away).
 *
 * The engine decides every one; this only says it. Read here from the server's rows as they come, with their own words
 * (as `escape-lines.ts`): with the scene, never in the Ark page's static JavaScript.
 */

import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {flagOnce} from "@/ark-scene/intent-giveup";
import {setArkOrdersEvents} from "@/lib/ark-life";

const ENGLISH = "{aPredator} gave up on {aPrey}: its herd saw it coming";
const ENGLISH_ALONE = "{aPredator} gave up its hunt: the herd saw it coming";

/** A row acted no later than this after it was written (ms): a page opened later reads old rows, long over. */
export const HUNT_ABANDONED_FRESH_MS = 120_000;

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: Animal | null; other?: Animal | null; payload?: {by?: unknown; reason?: unknown} | null};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const named = (a: Animal | null | undefined) => (a && typeof a.name === "string" && a.name ? a.name.slice(0, 120) : "");
const speciesOf = (a: Animal) => (typeof a.species_profile_id === "string" && a.species_profile_id ? a.species_profile_id : `slug:${String(a.model_slug ?? "")}`);
const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const idOf = (a: Animal | null | undefined): string | null => (a && typeof a.id === "string" && UUID.test(a.id) ? a.id : null);

/** Whether a page of rows holds any `hunt_abandoned` row (the flag is read only then). */
export function hasHuntAbandoned(raw: unknown): boolean {
    return rowsOf(raw).some((row) => row && typeof row === "object" && row.kind === "hunt_abandoned");
}

/** The rows' hunts given up, as log items, oldest first. `from` (ms): none older; `said`: ids already said. */
export function huntAbandonedItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "hunt_abandoned") continue;
        const id = `event:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const hunter = named(row.animal);
        if (!hunter || !row.animal || !Number.isFinite(at) || at < from || said(id)) continue;
        const prey = named(row.other);
        const zone = typeof row.animal.zone === "string" ? (row.animal.zone as ArkLiveItem["focus"]["zone"]) : null;
        // (The tap flies to the hunter: it is the one walking away.)
        items.push({id, kind: "revived", say: "huntAbandoned", source: "server", key: `huntAbandoned:${speciesOf(row.animal)}:${row.other ? speciesOf(row.other) : ""}`, animal: hunter, other: prey || null, count: 1, eggs: null, focus: {animalId: idOf(row.animal), speciesId: speciesOf(row.animal), zone}});
    }
    return items;
}

/**
 * The rows' hunts given up for the scene to act: the hunter, the herd's animal (the row's `other`, else the payload's
 * `by`; null when neither), and when (epoch ms). Only rows at most `HUNT_ABANDONED_FRESH_MS` old at `nowMs`, and none
 * older than `from`.
 */
export function huntAbandonedActs(raw: unknown, from: number, nowMs: number): Array<{key: string; hunter: string; group: string | null; atMs: number}> {
    const acts: Array<{key: string; hunter: string; group: string | null; atMs: number}> = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "hunt_abandoned") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const hunter = idOf(row.animal);
        if (!hunter || !Number.isFinite(at) || at < from || nowMs - at > HUNT_ABANDONED_FRESH_MS) continue;
        const by = row.payload && typeof row.payload.by === "string" && UUID.test(row.payload.by) ? row.payload.by : null;
        acts.push({key: `hunt_abandoned:${String(row.id)}`, hunter, group: idOf(row.other) ?? by, atMs: at});
    }
    return acts;
}

/** A hunt-given-up line's words, or null for any other line. */
export function huntAbandonedText(line: Pick<ArkLiveItem, "animal" | "other"> & Partial<Pick<ArkLiveItem, "say">>, words: ArkLiveText): string | null {
    if (line.say !== "huntAbandoned") return null;
    const live = words.live as ArkLiveText["live"] & {huntAbandoned?: string; huntAbandonedAlone?: string};
    const text = line.other
        ? fillArkWords(live.huntAbandoned ?? ENGLISH, {aPredator: arkWithArticle(line.animal, words), aPrey: arkWithArticle(line.other, words)})
        : fillArkWords(live.huntAbandonedAlone ?? ENGLISH_ALONE, {aPredator: arkWithArticle(line.animal, words)});
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/** Whether a page of rows holds any of Orders' public kinds (`hunt_abandoned`, `went_to`). */
export function hasOrderRows(raw: unknown): boolean {
    return rowsOf(raw).some((row) => row && typeof row === "object" && (row.kind === "hunt_abandoned" || row.kind === "went_to"));
}

/**
 * The log's gate on the app switch `ark_orders`: read once, the first time a page of rows holds a `hunt_abandoned` or a
 * `went_to` row (a page that never sees one never asks); then, while the switch is on, the shared decoder takes those
 * kinds from then on (`setArkOrdersEvents`, coordinator: ark-life's ARK_EVENT_KINDS) and `play` runs for such a page. A
 * failed read is off: nothing is decoded, said or acted.
 */
export function huntAbandonedGate(read: () => Promise<boolean>, decodeOn: (on: boolean) => void = setArkOrdersEvents): (raw: unknown, play: () => void) => void {
    const on = flagOnce(read);
    return (raw, play) => {
        if (!hasOrderRows(raw)) return;
        void on().then((yes) => {
            if (!yes) return;
            decodeOn(true);
            play();
        });
    };
}
