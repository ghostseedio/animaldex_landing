import "server-only";
import cards from "@/data/ark-species-cards.json";
import powerShows from "@/ark-scene/power-behaviours.json";
import {arkPowerHowPlayed} from "@/ark-scene/live/power-moments";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import type {ArkSpeciesCard} from "@/lib/ark-species-card";

/**
 * One species' AnimalDex index number and Animal Power for the Ark's tapped card (lane ARK-SIMPLE): the catalog's own
 * `animaldex_number`, `principle_name` and `core_lesson` (`species_catalog_v1`, the row the apps and Talk read), first
 * from the published build-time snapshot (`ark-species-cards.json`, `scripts/refreshArkSpeciesCards.mjs`), and for a
 * species that is not in it, the catalog view itself (cached a day by the fetch). Species facts only: the same for
 * everyone, nothing about any animal or person.
 */

type Row = [number | null, string | null, string | null];
const table = cards as unknown as {bySlug: Record<string, Row>; byId: Record<string, string>};

function fromRow(row: Row | undefined): ArkSpeciesCard | null {
    if (!row) return null;
    const [number, power, lesson] = row;
    return {number: number ?? null, power: power ? {name: power, lesson: lesson ?? null} : null};
}

async function fromCatalog(id: string): Promise<ArkSpeciesCard | null> {
    const base = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!base || !key || isSeoSsgRemoteForbidden()) return null;
    try {
        const url = `${base}/rest/v1/species_catalog_v1?select=animaldex_number,principle_name,core_lesson,principle_expression&species_profile_id=eq.${encodeURIComponent(id)}&limit=1`;
        const response = await fetch(url, {headers: getSupabaseHeaders(key, {Accept: "application/json"}), next: {revalidate: 86400, tags: [`ark-species-card:${id}`]}});
        if (!response.ok) return null;
        const rows = (await response.json()) as Array<Record<string, unknown>>;
        const row = rows[0];
        if (!row) return null;
        const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
        const number = typeof row.animaldex_number === "number" && row.animaldex_number >= 1 ? row.animaldex_number : null;
        const name = text(row.principle_name);
        return {number, power: name ? {name, lesson: text(row.core_lesson) ?? text(row.principle_expression)} : null};
    } catch {
        return null;
    }
}

const SHOWS = (powerShows as unknown as {species: Record<string, [string, string, string]>}).species;

/**
 * POWERS IN THE ARK (coordinator 70, 12-05): how its Power shows on the Ark, one line (English, as the catalog's lesson),
 * for a kind matched to a behaviour the Ark plays as its own (`power-behaviours.json`, `arkPowerHowPlayed`); none where
 * there is no honest match, where it is not played yet (a hunt act the page does not play), or where the catalog's Power
 * is not the one the match was made for.
 */
function withShows(card: ArkSpeciesCard | null, slugs: ReadonlyArray<string | null | undefined>): ArkSpeciesCard | null {
    if (!card?.power) return card;
    for (const slug of slugs) {
        const row = slug ? SHOWS[slug] : undefined;
        // (Only where something matched to it is played as its own: `arkPowerHowPlayed`, the log's rule.)
        const how = row && row[0] === card.power.name ? arkPowerHowPlayed(slug) : null;
        if (how) return {...card, power: {...card.power, how}};
    }
    return card;
}

/** The card's facts for a species by its profile id (the snapshot's row for it, else its model slug's), or null. */
export async function readArkSpeciesCard(id: string | null, slug: string | null): Promise<ArkSpeciesCard | null> {
    const known = (id ? table.byId[id.toLowerCase()] : undefined) ?? slug ?? undefined;
    const local = fromRow(known ? table.bySlug[known] : undefined) ?? (slug && slug !== known ? fromRow(table.bySlug[slug]) : null);
    if (local && local.number !== null && local.power) return withShows(local, [known, slug]);
    const remote = id ? await fromCatalog(id) : null;
    if (!remote) return withShows(local, [known, slug]);
    return withShows({number: remote.number ?? local?.number ?? null, power: remote.power ?? local?.power ?? null}, [known, slug]);
}
