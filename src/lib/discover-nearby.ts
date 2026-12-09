/**
 * 3.4 Phase 2 P5 "Spotted near you" (`discover_nearby_species_v1`). Species only: no people, cards or places. The client
 * sends a coarse point (2 decimals, ~1 km) and only when location permission was ALREADY granted; it never asks here.
 */
export type NearbySpecies = {speciesProfileId: string; speciesName: string; speciesSlug: string | null; seenThisWeek: boolean};

export function coarseNearbyPoint(lat: unknown, lng: unknown): {lat: number; lng: number} | null {
    const a = typeof lat === "number" ? lat : typeof lat === "string" && lat.trim() ? Number(lat) : NaN;
    const b = typeof lng === "number" ? lng : typeof lng === "string" && lng.trim() ? Number(lng) : NaN;
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 85 || Math.abs(b) > 180) return null;
    if (Math.abs(a) < 0.0001 && Math.abs(b) < 0.0001) return null;
    return {lat: Math.round(a * 100) / 100, lng: Math.round(b * 100) / 100};
}

export function decodeNearbySpecies(data: unknown): NearbySpecies[] {
    if (!Array.isArray(data)) return [];
    return data.flatMap((row) => {
        if (!row || typeof row !== "object") return [];
        const r = row as Record<string, unknown>;
        const id = typeof r.species_profile_id === "string" ? r.species_profile_id : null;
        const name = typeof r.species_name === "string" ? r.species_name.trim() : "";
        if (!id || !name) return [];
        return [{speciesProfileId: id, speciesName: name, speciesSlug: typeof r.species_slug === "string" && r.species_slug.trim() ? r.species_slug.trim() : null, seenThisWeek: r.seen_this_week === true}];
    }).slice(0, 3);
}
