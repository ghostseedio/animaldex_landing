import "server-only";
/**
 * The setting of the capture that brought an Ark animal aboard (owner 12-04: the capture card's Wild / Zoo / Domestic /
 * Farm chip on the Ark card; `ark-capture-photo.ts` ArkPhotoSetting): its latest analysis's `zoo_or_wild` and context,
 * read with the server's key. The photo route asks it only for an animal's own photo, the one the server already shows
 * (`voyage_animal_photo_v1`'s gates), and sends the setting alone: no id of the capture or its owner leaves the server.
 * A domestic kind's Wild capture comes as a pet or livestock seen out (`domesticSetting`: a hamster is not Wild).
 */

import {decodeArkPhotoSetting, domesticSetting, type ArkPhotoSetting} from "@/lib/ark-capture-photo";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export async function arkPhotoSetting(animalId: string): Promise<ArkPhotoSetting | null> {
    const service = createSupabaseServiceClient();
    if (!service) return null;
    try {
        const {data: source} = await service.from("voyage_arrival_sources").select("capture_id").eq("animal_id", animalId).eq("source", "capture").limit(1).maybeSingle();
        const captureId = (source as {capture_id?: string | null} | null)?.capture_id;
        if (!captureId) return null;
        const {data: analysis} = await service.from("analysis_results").select("zoo_or_wild,human_context,identity_kind").eq("capture_id", captureId).order("completed_at", {ascending: false, nullsFirst: false}).limit(1).maybeSingle();
        const row = analysis as {zoo_or_wild?: string | null; human_context?: string | null; identity_kind?: string | null} | null;
        const setting = decodeArkPhotoSetting({tag: row?.zoo_or_wild, context: row?.human_context});
        if (setting?.tag !== "wild") return setting;
        return domesticSetting(setting, await kindDomestic(service, animalId), row?.identity_kind);
    } catch {
        return null;
    }
}

/** The server's routing column for the animal's kind (`voyage_species.domestic`: pet, livestock or null), its breed's kind first. */
async function kindDomestic(service: NonNullable<ReturnType<typeof createSupabaseServiceClient>>, animalId: string): Promise<string | null> {
    const {data: animal} = await service.from("voyage_animals").select("species_profile_id,kind_species_profile_id").eq("id", animalId).maybeSingle();
    const ids = [animal?.species_profile_id, animal?.kind_species_profile_id].filter((id): id is string => typeof id === "string");
    if (!ids.length) return null;
    const {data: kinds} = await service.from("voyage_species").select("domestic").in("species_profile_id", ids);
    return ((kinds ?? []) as Array<{domestic?: string | null}>).map((k) => k.domestic).find((d) => d === "pet" || d === "livestock") ?? null;
}
