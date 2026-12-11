/**
 * The /about page's Ark footage, the pure part (lane C34-ABOUT, owner 12-11: "way more visual and storytelling"): which
 * real public Ark moment clips stand on the page, and how a row becomes one. `data/about-ark-clips.ts` reads the rows.
 *
 * The moments were chosen by hand from the published public ones (12-11: 10 of 113 public clips were published) for how
 * they read at a glance. Each must still be a published public moment with its clip and poster in the public
 * `ark-moment-clips` bucket at render time, or it drops out. Unpublished clips never stand here, however good.
 */

/** The chosen moments, in the order they stand on the page. */
export const ABOUT_ARK_MOMENT_IDS = [
    "238f38af-b682-42c8-aede-38cc7d71a11f", // Abyssinian Ground Hornbill, first aboard
    "301e7f0f-5065-40f8-8be4-3c903a678c0d", // Green Moray, first aboard
    "e4877602-ed1a-4ce4-bd41-768b9b11a9c8", // Red Fox, first young
    "35794b25-b544-4326-a472-5f752bd77be8" // Pennsylvania Leatherwing, first aboard
] as const;

export type AboutArkClip = {
    id: string;
    kind: string;
    species: string;
    videoUrl: string;
    posterUrl: string;
    /** Young in a first-young moment, the generation in a new-generation one (the moment's own facts). */
    count: number | null;
    /** A first-young moment whose young hatched from eggs (the moment's own facts). */
    fromEgg: boolean;
};

export type AboutArkClipRow = {
    id: string;
    kind: string | null;
    video_url: string | null;
    poster_url: string | null;
    facts: Record<string, unknown> | null;
    species_profile_id: string | null;
};

const PUBLIC_CLIP = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/ark-moment-clips\/[\w./-]+\.(mp4|jpg|jpeg|webp)$/i;

/** One row as the page shows it, or null unless it is a public clip with its poster and a named species. */
export function aboutClipFromRow(row: AboutArkClipRow, names: Map<string, string>): AboutArkClip | null {
    if (!row.video_url || !row.poster_url || !PUBLIC_CLIP.test(row.video_url) || !PUBLIC_CLIP.test(row.poster_url)) return null;
    const species = row.species_profile_id ? names.get(row.species_profile_id) : undefined;
    if (!species || !row.kind) return null;
    const facts = row.facts ?? {};
    const raw = row.kind === "new_generation" ? facts.generation : facts.young;
    return {id: row.id, kind: row.kind, species, videoUrl: row.video_url, posterUrl: row.poster_url, count: typeof raw === "number" && Number.isFinite(raw) ? raw : null, fromEgg: facts.from_egg === true};
}

/** The rows in the page's order, each turned into a clip; missing and unusable ones left out. */
export function aboutClipsInOrder(ids: readonly string[], rows: AboutArkClipRow[], names: Map<string, string>): AboutArkClip[] {
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => byId.get(id)).map((row) => (row ? aboutClipFromRow(row, names) : null)).filter((clip): clip is AboutArkClip => clip !== null);
}

/** The words a clip's title is built from (`ark.moments` in the locale file). */
export type AboutClipWords = {firstAboard: string; firstYoungHatched: string; firstYoungBorn: string; newGeneration: string};

/** A clip's one-line title in the Ark's own moment words; null for a kind the page does not show. */
export function aboutClipTitle(clip: AboutArkClip, words: AboutClipWords): string | null {
    const fill = (template: string) => template.replace("{species}", clip.species).replace("{generation}", String(clip.count ?? ""));
    if (clip.kind === "first_aboard") return fill(words.firstAboard);
    if (clip.kind === "first_young") return fill(clip.fromEgg ? words.firstYoungHatched : words.firstYoungBorn);
    if (clip.kind === "new_generation" && clip.count !== null) return fill(words.newGeneration);
    return null;
}
