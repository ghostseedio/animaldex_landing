/**
 * WEB-ARK-VOICE (owner 2026-12-21: the floating chat bar "should be moveable and closeable"): where the Ark's hidden-chat bar
 * stands. It sits centred at the foot of the view by default; the reader can drag it (by its grip) and it stays where they put
 * it on this device. Pure: the bar draws it, the tests read it.
 *
 * The position is an OFFSET from the default (`dx` right, `dy` down, both px; 0, 0 is the default), so a resize moves the
 * default with the window and the offset still means "a bit to the left of centre, a little up". An offset that no longer fits
 * the window (a smaller screen, a phone turned) is dropped: the bar goes back to its default, and the saved place is forgotten.
 */

export type ArkBarOffset = {dx: number; dy: number};
export type ArkBarBox = {width: number; height: number};
export type ArkBarView = {width: number; height: number};

/** Kept clear of the window's edges (px). */
export const ARK_BAR_MARGIN = 8;
/** The bar's resting gap above the window's foot (px): the page's own `bottom-[max(0.9rem, safe-area + 0.6rem)]`, about. */
export const ARK_BAR_REST = 14;
/** Kept clear of the top of the view: the page's controls (sound, view, full screen) stand there (px). */
export const ARK_BAR_TOP_CLEAR = 72;
/** Within this of an edge (or of the centre) a drag lets go snapped to it (px). */
export const ARK_BAR_SNAP = 28;

export const ARK_BAR_KEY = "animaldex:ark:talk-bar";

const ZERO: ArkBarOffset = {dx: 0, dy: 0};

function finite(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

/** The limits of the offset in this window for a bar this size: it stays wholly on screen and under the page's top controls. */
export function arkBarLimits(box: ArkBarBox, view: ArkBarView, rest: number = ARK_BAR_REST): {minDx: number; maxDx: number; minDy: number; maxDy: number} {
    const slackX = Math.max(0, (view.width - box.width) / 2 - ARK_BAR_MARGIN);
    return {
        minDx: -slackX,
        maxDx: slackX,
        // (Up: until the top clear. Down: to the margin at the foot, past the resting gap.)
        minDy: -Math.max(0, view.height - box.height - rest - ARK_BAR_TOP_CLEAR),
        maxDy: Math.max(0, rest - ARK_BAR_MARGIN)
    };
}

export function arkBarClamp(offset: ArkBarOffset, box: ArkBarBox, view: ArkBarView, rest: number = ARK_BAR_REST): ArkBarOffset {
    const limits = arkBarLimits(box, view, rest);
    return {
        dx: Math.round(Math.min(Math.max(offset.dx, limits.minDx), limits.maxDx)),
        dy: Math.round(Math.min(Math.max(offset.dy, limits.minDy), limits.maxDy))
    };
}

/** Whether the offset keeps the whole bar on screen in this window (a saved one after a resize). */
export function arkBarFits(offset: ArkBarOffset, box: ArkBarBox, view: ArkBarView, rest: number = ARK_BAR_REST): boolean {
    const limits = arkBarLimits(box, view, rest);
    return offset.dx >= limits.minDx - 0.5 && offset.dx <= limits.maxDx + 0.5 && offset.dy >= limits.minDy - 0.5 && offset.dy <= limits.maxDy + 0.5;
}

/** A drag lets go: near the sides, the centre or the resting foot it snaps there; the rest stays where it was let go. */
export function arkBarSnap(offset: ArkBarOffset, box: ArkBarBox, view: ArkBarView, rest: number = ARK_BAR_REST): ArkBarOffset {
    const limits = arkBarLimits(box, view, rest);
    let {dx, dy} = arkBarClamp(offset, box, view, rest);
    if (Math.abs(dx) <= ARK_BAR_SNAP) dx = 0;
    else if (dx - limits.minDx <= ARK_BAR_SNAP) dx = limits.minDx;
    else if (limits.maxDx - dx <= ARK_BAR_SNAP) dx = limits.maxDx;
    if (Math.abs(dy) <= ARK_BAR_SNAP) dy = 0;
    else if (dy - limits.minDy <= ARK_BAR_SNAP) dy = limits.minDy;
    return {dx: Math.round(dx), dy: Math.round(dy)};
}

/** What was kept on this device, or the default. */
export function arkBarRead(raw: string | null | undefined): ArkBarOffset {
    if (!raw) return ZERO;
    try {
        const value = JSON.parse(raw) as Partial<ArkBarOffset> | null;
        return value && finite(value.dx) && finite(value.dy) ? {dx: Math.round(value.dx), dy: Math.round(value.dy)} : ZERO;
    } catch {
        return ZERO;
    }
}

export function arkBarWrite(offset: ArkBarOffset): string {
    return JSON.stringify({dx: Math.round(offset.dx), dy: Math.round(offset.dy)});
}

export function arkBarIsDefault(offset: ArkBarOffset): boolean {
    return offset.dx === 0 && offset.dy === 0;
}

/**
 * How tall the bar stands from the foot of the window (px), counted only while it is in the lower part of the view: the live log
 * and the guide bar (the same corner) stand on it, never under it. A bar moved up the screen leaves them be.
 */
export function arkBarFootHeight(rect: {top: number; height: number}, viewHeight: number): number {
    if (!(rect.height > 0) || rect.top < viewHeight * 0.5) return 0;
    return Math.max(0, Math.ceil(viewHeight - rect.top));
}
