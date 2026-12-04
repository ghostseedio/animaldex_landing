import "server-only";
/**
 * The setting of the capture that brought an Ark animal aboard (owner 12-04: the capture card's Wild / Zoo / Domestic /
 * Farm chip on the Ark card; `ark-capture-photo.ts` ArkPhotoSetting): its latest analysis's `zoo_or_wild` and context,
 * read with the server's key. The photo route asks it only for an animal's own photo, the one the server already shows
 * (`voyage_animal_photo_v1`'s gates), and sends the setting alone: no id of the capture or its owner leaves the server.
 */

import {decodeArkPhotoSetting, type ArkPhotoSetting} from "@/lib/ark-capture-photo";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export async function arkPhotoSetting(animalId: string): Promise<ArkPhotoSetting | null> {
    const service = createSupabaseServiceClient();
    if (!service) return null;
    try {
        const {data: source} = await service.from("voyage_arrival_sources").select("capture_id").eq("animal_id", animalId).eq("source", "capture").limit(1).maybeSingle();
        const captureId = (source as {capture_id?: string | null} | null)?.capture_id;
        if (!captureId) return null;
        const {data: analysis} = await service.from("analysis_results").select("zoo_or_wild,human_context").eq("capture_id", captureId).order("completed_at", {ascending: false, nullsFirst: false}).limit(1).maybeSingle();
        const row = analysis as {zoo_or_wild?: string | null; human_context?: string | null} | null;
        return decodeArkPhotoSetting({tag: row?.zoo_or_wild, context: row?.human_context});
    } catch {
        return null;
    }
}
