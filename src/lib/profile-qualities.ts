/**
 * `my_quality_sources_v1` (CONTRACT-QUALITIES §2): your own qualities and the animals that taught each,
 * `[{tag_key, label, score, powers: [name], picks: [{animal, times}]}]`, strongest first.
 */

export type ProfileQualityRow = {key: string; label: string; score: number; animals: string[]};

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

/** Null for anything that is not the list the server sends. */
export function decodeQualitySources(raw: unknown): ProfileQualityRow[] | null {
    if (!Array.isArray(raw)) return null;
    return raw.flatMap((item): ProfileQualityRow[] => {
        const row = record(item);
        const label = row ? text(row.label) : null;
        if (!row || !label) return [];
        const animals = [
            ...list(row.powers).map(text),
            ...list(row.picks).map((pick) => text(record(pick)?.animal))
        ].filter((name): name is string => name !== null);
        return [{key: text(row.tag_key) ?? label, label, score: Number(row.score) || 0, animals: [...new Set(animals)]}];
    }).sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

/** "From Komodo Dragon, Grey Heron +3": at most two names, then how many more. Null with no animal to name. */
export function qualityFromLine(template: string, animals: readonly string[]): string | null {
    if (animals.length === 0) return null;
    const more = animals.length - 2;
    return template.replace("{1}", `${animals.slice(0, 2).join(", ")}${more > 0 ? ` +${more}` : ""}`);
}
