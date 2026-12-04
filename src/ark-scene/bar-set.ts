/**
 * The Ark's ONE set of bars (owner, 2026-12-04: "an animal has 4 progress bars but when you control it, it shows 2; it's
 * confusing, we need to merge them"). The bars over a selected animal (`selection-bars.ts`), the steering HUD
 * (`control/hud.ts`, live) and practice's panel (`ark-practice/practice-panel.tsx`) all draw these rows: the same names,
 * order, icons and colours. The animal's own four (how fed it is, its health, its energy over its day, its life left:
 * `lib/ark-animal-status.ts` arkStatusBars, the card's truth) come first; while it is steered, the two that only steering
 * has are added after them (its stamina, the mover's; how well the place suits it, the habitat meter), never a different
 * set. The animal's four are always listed: one with no data for this animal shows "not known" in place of its track,
 * with why in its hint (coordinator 70, owner's rule: no unexplained gaps), never a made-up value.
 */

import {arkBarTone, ARK_CARD_ENGLISH, ARK_STATUS_BAR_KEYS, type ArkBarTone, type ArkStatusBarKey, type ArkStatusBars} from "@/lib/ark-animal-status";

export type ArkBarKey = ArkStatusBarKey | "stamina" | "habitat";

/** The order everywhere: the animal's four, then steering's two. */
export const ARK_BAR_ORDER: readonly ArkBarKey[] = [...ARK_STATUS_BAR_KEYS, "stamina", "habitat"];

/** Its name everywhere (the card's own words for the animal's four: `ARK_CARD_ENGLISH`). */
export const ARK_BAR_WORDS: Record<ArkBarKey, string> = {
    fed: ARK_CARD_ENGLISH.fed,
    health: ARK_CARD_ENGLISH.health,
    energy: ARK_CARD_ENGLISH.energy,
    age: ARK_CARD_ENGLISH.age,
    stamina: "Stamina",
    habitat: "Habitat"
};

/** What each says, for its tooltip (one line). */
export const ARK_BAR_HINTS: Record<ArkBarKey, string> = {
    fed: "How fed it is: empty means hungry",
    health: "How far it is from dying",
    energy: "Its energy over its day: it sleeps when this runs low",
    age: "How much of its life is left",
    stamina: "Its breath for running, chasing and striking: it comes back as it rests",
    habitat: "How well this place suits its kind"
};

/** Why one of the animal's four has no value (its hint, in place of what it says). */
export const ARK_BAR_MISSING: Record<ArkStatusBarKey, string> = {
    fed: "Not known for it right now: how fed it is comes from its daily schedule, not worked out for it here",
    health: "Not known for it yet: the Ark hasn't sent its condition",
    energy: "Not known for it right now: its energy comes from its daily schedule, not worked out for it here",
    age: "Not known for it yet: its kind's lifespan isn't known"
};

/** The word shown in place of a bar with no value. */
export const ARK_BAR_UNKNOWN = "not known";

/** The icons (SVG path markup, a 24 box, stroked): a bowl, a heart, a bolt, an hourglass, wind, a leaf. */
export const ARK_BAR_ICON: Record<ArkBarKey, string> = {
    fed: `<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9.5 7.5c0-1.2 1.2-1.6 1.2-3M14 7.5c0-1.2 1.2-1.6 1.2-3"/>`,
    health: `<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>`,
    energy: `<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>`,
    age: `<path d="M7 4h10M7 20h10M8 4c0 5 8 5 8 8s-8 3-8 8M16 4c0 5-8 5-8 8s8 3 8 8"/>`,
    stamina: `<path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h7"/>`,
    habitat: `<path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14z"/><path d="M5 19l8-8"/>`
};

/** The colours by how full: good, getting low, low. */
export const ARK_BAR_COLOUR: Record<ArkBarTone, string> = {good: "#8fd694", warn: "#f2c14e", bad: "#ef6f5c"};

/** One row to draw: `value` null when there is no data for it (draw `ARK_BAR_UNKNOWN`; `hint` says why). */
export type ArkBarRow = {key: ArkBarKey; label: string; hint: string; value: number | null; tone: ArkBarTone};

/** While steering: the mover's stamina and the habitat's fit, 0..1 each. */
export type ArkSteeringMeters = {stamina: number; habitat: number};

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0);

/** The rows to draw, in order: the animal's four (a missing one as "not known", with why), then (steering) stamina and habitat. */
export function arkBarRows(bars: ArkStatusBars | null | undefined, steering?: ArkSteeringMeters | null): ArkBarRow[] {
    const rows: ArkBarRow[] = [];
    for (const key of ARK_BAR_ORDER) {
        if (key === "stamina" || key === "habitat") {
            if (!steering) continue;
            const value = clamp01(steering[key]);
            rows.push({key, label: ARK_BAR_WORDS[key], hint: ARK_BAR_HINTS[key], value, tone: arkBarTone(value)});
            continue;
        }
        const bar = bars?.[key] ?? null;
        if (!bar) {
            rows.push({key, label: ARK_BAR_WORDS[key], hint: ARK_BAR_MISSING[key], value: null, tone: "warn"});
            continue;
        }
        rows.push({key, label: ARK_BAR_WORDS[key], hint: ARK_BAR_HINTS[key], value: clamp01(bar.value), tone: bar.tone});
    }
    return rows;
}

/** An icon's `<svg>` at `px`. */
export function arkBarIconSvg(key: ArkBarKey, px: number): string {
    return `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ARK_BAR_ICON[key]}</svg>`;
}
