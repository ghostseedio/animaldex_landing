import "server-only";
import cards from "@/data/ark-species-cards.json";
import {readPublicArk} from "@/data/ark-public";
import type {ArkSnapshot} from "@/ark-scene/types";

/**
 * Whether a species profile id is a kind there is: in the published species list (`ark-species-cards.json`), or, for one
 * newer than the list, aboard in the shared public snapshot. What a visitor may name as the key of a shared answer.
 */
const listed = (cards as unknown as {byId: Record<string, string>}).byId;
const aboardOf = new WeakMap<ArkSnapshot, Set<string>>();

export async function isArkKind(id: string): Promise<boolean> {
    const kind = id.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(listed, kind)) return true;
    const snapshot = await readPublicArk().catch(() => null);
    if (!snapshot) return false;
    let aboard = aboardOf.get(snapshot);
    if (!aboard) {
        aboard = new Set(snapshot.animals.flatMap((animal) => [animal.species_profile_id, animal.kind_species_profile_id]).flatMap((one) => (one ? [one.toLowerCase()] : [])));
        aboardOf.set(snapshot, aboard);
    }
    return aboard.has(kind);
}
