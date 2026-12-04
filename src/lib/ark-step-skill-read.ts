import "server-only";
/**
 * Practise its Power, the owner's part of the life read (owner 12-04, resume13; ARK-FOOD's step_skill, AnimalDex
 * migration 20270112190000_voyage_step_skill, DECISIONS 599). While `voyage_config.step_skill` is on (true or "true",
 * as voyage-world's `stepSkillOn` reads it; absent = off) and the signed-in reader is the animal's person (its
 * `owner_user_id`, or one born aboard whose `bringer_ids` name them: the table's own rule), the card gets
 * `step_skill`: its decayed practice (`voyage_step_skill.xp`, 0 when it has none) and whether its kind hunts and is
 * hunted (`voyage_food_links`), so the line says what practice does for it (a sharper hunter, harder to catch).
 * Numbers and two booleans only: no user id, no steps, nothing of anyone else's. Read with the server's key after the
 * reader is known; any error reads as nothing.
 */

import type {ArkStepSkill} from "@/lib/ark-life";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

type AnimalRow = {owner_user_id: string | null; origin: string | null; bringer_ids: string[] | null; species_profile_id: string | null; kind_species_profile_id: string | null};

/** voyage-world's `stepSkillOn`. */
export function arkStepSkillOn(value: unknown): boolean {
    return value === true || value === "true";
}

/** The table's rule for whose practice counts: its owner, or, born aboard, a bringer named on it. */
export function arkStepSkillOwns(row: Pick<AnimalRow, "owner_user_id" | "origin" | "bringer_ids">, userId: string): boolean {
    if (row.owner_user_id === userId) return true;
    return row.origin === "born" && Array.isArray(row.bringer_ids) && row.bringer_ids.includes(userId);
}

export async function readArkStepSkill(animalId: string, userId: string): Promise<ArkStepSkill | null> {
    const service = createSupabaseServiceClient();
    if (!service) return null;
    try {
        const [config, animal] = await Promise.all([
            service.from("voyage_config").select("value").eq("key", "step_skill").maybeSingle(),
            service.from("voyage_animals").select("owner_user_id, origin, bringer_ids, species_profile_id, kind_species_profile_id").eq("id", animalId).maybeSingle()
        ]);
        if (config.error || !arkStepSkillOn((config.data as {value?: unknown} | null)?.value)) return null;
        const row = animal.data as AnimalRow | null;
        if (animal.error || !row || !arkStepSkillOwns(row, userId)) return null;
        const kinds = Array.from(new Set([row.species_profile_id, row.kind_species_profile_id].filter((k): k is string => typeof k === "string" && k.length > 0)));
        const [xp, hunts, hunted] = await Promise.all([
            service.from("voyage_step_skill").select("xp").eq("animal_id", animalId).maybeSingle(),
            kinds.length ? service.from("voyage_food_links").select("prey").in("predator", kinds).limit(1) : null,
            kinds.length ? service.from("voyage_food_links").select("predator").in("prey", kinds).limit(1) : null
        ]);
        const value = Number((xp.data as {xp?: unknown} | null)?.xp ?? 0);
        return {
            xp: !xp.error && Number.isFinite(value) && value > 0 ? Math.min(value, 1000) : 0,
            hunts: Boolean(hunts && !hunts.error && hunts.data?.length),
            hunted: Boolean(hunted && !hunted.error && hunted.data?.length)
        };
    } catch {
        return null;
    }
}
