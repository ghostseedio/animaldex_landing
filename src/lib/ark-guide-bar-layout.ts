/**
 * WEB-ARK-BAR (owner 2026-12-21, "this is blocking the logs in web ark"): the guide bar (`components/ark/ark-guide-bar.tsx`) and the
 * live log (`ark-scene/live/log-view.ts`) stand in the same corner of the world, so the log stands ON the bar. The bar measures itself
 * and publishes, on the world element, its height plus a gap (`--ark-guide-h`) and the width it leaves free of the act buttons and the
 * touch stick (`--ark-guide-side`); the log reads both and re-measures when told (`ARK_GUIDE_BAR_EVENT`). Where no bar is up (the
 * apps' embed has none) the variables are unset: 0 and the log's own 80px, so nothing moves there.
 *
 * No imports: both sides load this, and neither may drag the other's code in.
 */

export const ARK_GUIDE_HEIGHT_VAR = "--ark-guide-h";
export const ARK_GUIDE_SIDE_VAR = "--ark-guide-side";
/** What the bar leaves free on its far side (the act buttons and the touch stick stand there). */
export const ARK_GUIDE_SIDE = "11rem";
/** The bar says its size changed (it came, went, wrapped, grew a practise block): the log measures where it stands again. */
export const ARK_GUIDE_BAR_EVENT = "ark-guide-bar-size";
/** Space kept between the bar and the log standing on it (px). */
export const ARK_GUIDE_LOG_GAP = 8;
/** Less room than this under the controls at the top, with the bar up: the log's stack folds into its chip alone (px). */
export const ARK_GUIDE_MIN_STACK_ROOM = 36;

/** The bar's foot: clear of the screen's foot (the safe area, the embed's `--ark-inset-bottom`) and of an open card. */
export const ARK_GUIDE_BAR_BOTTOM = "calc(12px + env(safe-area-inset-bottom, 0px) + var(--ark-inset-bottom, 0px) + var(--ark-card-h, 0px))";

/**
 * The log's foot: the same clear of the screen's foot, the bar's own height under it, and (a card covers the foot) the card.
 * The same arithmetic as the bar's, plus its height: the two never meet.
 */
export function arkLogBottom(covered: boolean): string {
    const clear = "calc(12px + env(safe-area-inset-bottom, 0px) + var(--ark-inset-bottom, 0px))";
    return covered ? `calc(${clear} + var(--ark-card-h, 0px) + var(${ARK_GUIDE_HEIGHT_VAR}, 0px))` : `calc(${clear} + var(${ARK_GUIDE_HEIGHT_VAR}, 0px))`;
}

/** The world's `--ark-guide-h` as a number of px (0 where unset). */
export function arkGuideHeightOf(value: string | null | undefined): number {
    const n = Number.parseFloat(value ?? "");
    return Number.isFinite(n) && n > 0 ? n : 0;
}
