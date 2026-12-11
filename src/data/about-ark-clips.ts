import "server-only";
import {ABOUT_ARK_MOMENT_IDS, aboutClipsInOrder, type AboutArkClip, type AboutArkClipRow} from "@/lib/about-ark-clips";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export type {AboutArkClip};

/**
 * The /about page's real Ark moment clips (`lib/about-ark-clips.ts`), re-read on every ISR render so a moment that is
 * withdrawn or loses its clip drops out; empty when the table cannot be read, and the strip leaves the page. Service role,
 * as the video sitemap (the table has no client policy). Only the clip, its poster, its kind and the species' name reach
 * the page, never who brought it.
 */
export async function readAboutArkClips(ids: readonly string[] = ABOUT_ARK_MOMENT_IDS): Promise<AboutArkClip[]> {
    const service = createSupabaseServiceClient();
    if (!service) return [];
    try {
        const {data, error} = await service
            .from("ark_moments")
            .select("id, kind, video_url, poster_url, facts, species_profile_id")
            .in("id", [...ids])
            .eq("tier", "public")
            .not("published_at", "is", null);
        if (error || !Array.isArray(data)) return [];
        const rows = data as unknown as AboutArkClipRow[];
        const speciesIds = Array.from(new Set(rows.map((row) => row.species_profile_id).filter((id): id is string => Boolean(id))));
        const names = new Map<string, string>();
        if (speciesIds.length) {
            const {data: species} = await service.from("species_profiles").select("id, display_name, animal_name").in("id", speciesIds);
            for (const profile of (species ?? []) as Array<{id: string; display_name: string | null; animal_name: string | null}>) {
                const name = profile.display_name?.trim() || profile.animal_name?.trim();
                if (name) names.set(profile.id, name);
            }
        }
        return aboutClipsInOrder(ids, rows, names);
    } catch {
        return [];
    }
}
