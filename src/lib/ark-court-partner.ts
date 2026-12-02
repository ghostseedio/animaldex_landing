/**
 * Lane SEE-IT (owner 2026-12-02: "if the ostrich is the last one it wouldn't be courting would it"): whether an animal
 * has anyone to court, from a read of the Ark: another of its kind on its island, of the other sex when both sexes are
 * known (`sex` "m" / "f" as the read sends them; `sexOf` for the scene's seeded look where the read has none). The live
 * log asks it for a server row that would say "courting"; a lone one's display is its advertisement call instead.
 */
import {arkIslandOf} from "@/lib/ark-islands";
import type {ArkAnimal} from "@/ark-scene/types";

type Who = Pick<ArkAnimal, "id" | "species_profile_id" | "model_slug" | "island" | "area"> & {sex?: unknown};
type Sex = "male" | "female" | null;

function readSex(animal: Who, sexOf?: (animal: Who) => Sex): Sex {
    if (animal.sex === "m") return "male";
    if (animal.sex === "f") return "female";
    return sexOf ? sexOf(animal) : null;
}

/** Ids of the animals in the read with someone to court (another grown one of their kind on their island, of the other sex when known). */
export function arkCourtPartners(animals: readonly Who[], twoIslands: boolean, sexOf?: (animal: Who) => Sex): Set<string> {
    const groups = new Map<string, Who[]>();
    for (const animal of animals) {
        const key = `${animal.species_profile_id || `slug:${animal.model_slug}`}|${arkIslandOf(animal, twoIslands)}`;
        const list = groups.get(key) ?? [];
        list.push(animal);
        groups.set(key, list);
    }
    const out = new Set<string>();
    for (const list of Array.from(groups.values())) {
        if (list.length < 2) continue;
        const sexes = list.map((animal) => readSex(animal, sexOf));
        list.forEach((animal, i) => {
            if (list.some((_, k) => k !== i && (sexes[i] === null || sexes[k] === null || sexes[k] !== sexes[i]))) out.add(animal.id);
        });
    }
    return out;
}
