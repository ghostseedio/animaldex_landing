/**
 * A kind's call repertoire (lane CALLS, `src/lib/ark-call-context.ts`): the generated rows
 * (`scripts/ark-call-repertoire.mts`, from its stored text and profile), else, for a kind with no row, only what
 * its stored intelligence says (it calls the alarm or keeps a sentinel; a threat display is voiced).
 */

import table from "@/ark-scene/call-repertoire.json";
import type {ArkIntelProfile} from "@/ark-scene/intelligence-profile";
import {decodeRepertoire, EMPTY_REPERTOIRE, type ArkCallRepertoire} from "@/lib/ark-call-context";

const ROWS = (table as {species: Record<string, string>}).species;
const CACHE = new Map<string, ArkCallRepertoire>();

export function callRepertoire(slug: string, intel?: Pick<ArkIntelProfile, "alarm" | "sentinel" | "defence"> | null): ArkCallRepertoire {
    const hit = CACHE.get(slug);
    if (hit) return hit;
    const row = ROWS[slug];
    const rep = row ? decodeRepertoire(row) : intel ? {...EMPTY_REPERTOIRE, alarm: intel.alarm || intel.sentinel, warning: intel.defence.includes("threat")} : EMPTY_REPERTOIRE;
    CACHE.set(slug, rep);
    return rep;
}

export function hasCallRow(slug: string): boolean {
    return Object.prototype.hasOwnProperty.call(ROWS, slug);
}
