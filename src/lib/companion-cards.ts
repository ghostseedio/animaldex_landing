/**
 * Every card you hold, as the Companions tab and the group picker read them
 * (`/api/app/companions/cards`): one row per card, its species folded into
 * the canonical one the bond and the animal's messages are kept under.
 *
 * And which of your cards of an animal its chat opens on. Threads live in
 * this browser, one per card, and the server names the newest card of the
 * species; catching the animal again would open an empty thread. The card
 * you last talked through wins, else the server's (iOS 5c980123,
 * `AnimalMessageDelivery.chatCaptureID`). Pure.
 */

export type CompanionCard = {
    captureId: string;
    /** The canonical species. */
    speciesProfileId: string;
    animal: string;
    /** `captures.title`, the name its owner gave it. */
    nickname: string | null;
    /** The species' icon-art slug. */
    slug: string | null;
    /** Its chat's slug in the Talk catalog, when the server knows it: "domestic-cat" for the icon's "cat". A link to the chat uses this one. */
    talkSlug?: string | null;
    capturedAt: string | null;
    /** Where it was captured, for the side menu's chip (owner 2026-12-21; the four words of Stats since 2026-12-26); absent: not known. */
    setting?: CompanionSetting | null;
};

/** The four words of Stats ("why do some animals show zoo chip and some show nothing", owner 2026-12-25). */
export const COMPANION_SETTINGS = ["wild", "zoo", "pet", "farm"] as const;
export type CompanionSetting = (typeof COMPANION_SETTINGS)[number];

function object(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function str(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The cards, newest first as the server sent them; a row without a card or a species is left out. */
export function decodeCompanionCards(raw: unknown): CompanionCard[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw.flatMap((item): CompanionCard[] => {
        const row = object(item);
        const captureId = str(row?.capture_id)?.toLowerCase();
        const speciesProfileId = str(row?.species_profile_id)?.toLowerCase();
        if (!row || !captureId || !speciesProfileId || seen.has(captureId)) return [];
        seen.add(captureId);
        return [{
            captureId,
            speciesProfileId,
            animal: str(row.animal) ?? "",
            nickname: str(row.nickname),
            slug: str(row.slug),
            ...(str(row.talk_slug) ? {talkSlug: str(row.talk_slug)} : {}),
            capturedAt: str(row.captured_at),
            setting: COMPANION_SETTINGS.find((setting) => setting === row.setting) ?? null
        }];
    });
}

/** The Wild, Zoo, Pet or Farm chip of a row's card (iOS `ShellSideMenu.settingOf`: the capture the row names); null: none is said. */
export function companionSettingOf(cards: CompanionCard[], captureId: string | null | undefined): CompanionSetting | null {
    const id = captureId?.trim().toLowerCase();
    return (id ? cards.find((card) => card.captureId === id)?.setting : null) ?? null;
}

/** Your cards of one animal. */
export function cardsOfSpecies(cards: CompanionCard[], speciesProfileId: string | null | undefined): CompanionCard[] {
    const wanted = speciesProfileId?.trim().toLowerCase();
    return wanted ? cards.filter((card) => card.speciesProfileId === wanted) : [];
}

/**
 * Of your cards of one species, the one whose conversation was last active in
 * this browser; `fallback` (the server's card) when none has one.
 */
export function chatCaptureId(
    cardIds: string[],
    lastSaid: (captureId: string) => number | null,
    fallback: string | null
): string | null {
    let best: {id: string; at: number} | null = null;
    for (const id of cardIds) {
        const at = lastSaid(id);
        if (at === null || !Number.isFinite(at)) continue;
        if (!best || at > best.at) best = {id, at};
    }
    return best?.id ?? fallback;
}

/**
 * The group picker's rule (iOS `AnimalGroupCapturePicker`): two to four cards,
 * one of each species. A picked card unpicks; another card of a species
 * already in, or any card once the group is full, does nothing.
 */
export function toggleGroupPick(
    selection: string[],
    captureId: string,
    speciesOf: (captureId: string) => string | undefined,
    max: number
): string[] {
    if (selection.includes(captureId)) return selection.filter((id) => id !== captureId);
    if (selection.length >= max || groupSpeciesTaken(selection, captureId, speciesOf)) return selection;
    return [...selection, captureId];
}

/** Another card of this one's species is already picked. */
export function groupSpeciesTaken(selection: string[], captureId: string, speciesOf: (captureId: string) => string | undefined): boolean {
    if (selection.includes(captureId)) return false;
    const species = speciesOf(captureId);
    return Boolean(species) && selection.some((id) => speciesOf(id) === species);
}

/** Picked cards that can talk together: each species once, in the order picked. */
export function onePerSpecies<T extends {speciesProfileId: string}>(picked: T[]): T[] {
    const seen = new Set<string>();
    return picked.filter((row) => {
        if (seen.has(row.speciesProfileId)) return false;
        seen.add(row.speciesProfileId);
        return true;
    });
}
