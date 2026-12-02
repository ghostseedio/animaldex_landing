/**
 * WORLD-LAYOUT streaming (b): the scenery's host ids by chunk. A host is a decor item, a forest-fill item or a jungle
 * tree that attach points, colliders, the positions atlas and the server's data name (`decor12`, `fill40`, `jungle7`).
 * v1 and v2: its index in its list, as before (the v2 fingerprint keeps them). v3: its chunk and its rank among its
 * list's items in that chunk (`decor<cell × 100000 + rank>`), so growing or changing the land in one chunk renames
 * nothing in another, and a chunk's scenery can be built on its own. The name still reads `/^(decor|fill|jungle)\d+$/`.
 * The cell is the chunk's place in the world, not its index in the island's grid (which renumbers as the island grows):
 * `(row + 64) × 128 + (column + 64)`, the chunk's column and row counted from the world's origin (the island's half is
 * a whole number of chunks, so its grid's lines fall on these).
 *
 * Pure; each list's table is built once per list (the lists are rebuilt on a layout change, so are the tables).
 */

import {arkWildWorld} from "@/ark-scene/world";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {WILD_GRID} from "@/ark-scene/islands/wild/frame";

/** (`floor`: the forest floor's placements, `floor-assets.ts`, whose logs carry points.) */
export type HostList = "decor" | "fill" | "jungle" | "floor";
/** v3: a chunk's ranks are below this. */
export const HOST_CHUNK_STRIDE = 100000;

type Table = {codes: number[]; byCode: Map<number, number>};
const tables = new WeakMap<readonly {x: number; z: number}[], Table>();

/** Whether hosts are named by chunk (the v3 wild island). */
export function hostsByChunk(): boolean {
    return arkWildWorld() && wildV3();
}

/** A point's chunk counted from the world's origin (v3's chunk grid's lines), as one number. */
export function worldCell(x: number, z: number): number {
    const size = WILD_GRID.size;
    return (Math.floor(z / size) + 64) * 128 + (Math.floor(x / size) + 64);
}

function tableOf(list: readonly {x: number; z: number}[]): Table {
    let table = tables.get(list);
    if (table) return table;
    const ranks = new Map<number, number>();
    const codes: number[] = new Array(list.length);
    const byCode = new Map<number, number>();
    list.forEach((item, i) => {
        const chunk = worldCell(item.x, item.z);
        const rank = ranks.get(chunk) ?? 0;
        ranks.set(chunk, rank + 1);
        const code = chunk * HOST_CHUNK_STRIDE + rank;
        codes[i] = code;
        byCode.set(code, i);
    });
    table = {codes, byCode};
    tables.set(list, table);
    return table;
}

/** The host id of a list's `i`th item. */
export function hostName(prefix: HostList, list: readonly {x: number; z: number}[], i: number): string {
    return hostsByChunk() ? `${prefix}${tableOf(list).codes[i]}` : `${prefix}${i}`;
}

/** Every item's host id, in the list's order. */
export function hostNames(prefix: HostList, list: readonly {x: number; z: number}[]): string[] {
    if (!hostsByChunk()) return list.map((_, i) => `${prefix}${i}`);
    const codes = tableOf(list).codes;
    return codes.map((code) => `${prefix}${code}`);
}

/** The list index a host id's number names (null: none). */
export function hostIndex(list: readonly {x: number; z: number}[], number: number): number | null {
    if (!hostsByChunk()) return number >= 0 && number < list.length ? number : null;
    return tableOf(list).byCode.get(number) ?? null;
}

/** A host id parsed: its list and its number (null: not a scenery host). */
export function parseHost(host: string): {prefix: Exclude<HostList, "floor">; number: number} | null {
    const m = /^(decor|fill|jungle)(\d+)$/.exec(host);
    return m ? {prefix: m[1] as Exclude<HostList, "floor">, number: Number(m[2])} : null;
}
