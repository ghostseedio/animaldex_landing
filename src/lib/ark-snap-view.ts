/**
 * The pure half of the full-screen picture (SNAP-FIX 2026-12-19, iOS `ArkSnapViewer`): a tap on a still opens it black and
 * large; pinch or double-tap zooms (up to 5x), a drag pans while zoomed, a pull down closes it when it is not zoomed, as Photos
 * does. The numbers are the app's. Pure, so they are tested without a screen.
 */

/** Zoom limits: a pinch never goes below 1 or above 5. */
export const SNAP_ZOOM_MIN = 1;
export const SNAP_ZOOM_MAX = 5;
/** A double tap zooms to this, and back to 1 when already zoomed. */
export const SNAP_DOUBLE_TAP_ZOOM = 2.5;
/** At or below this the picture counts as not zoomed. */
export const SNAP_ZOOMED_EPSILON = 1.01;
/** A pull down past this many pixels closes the viewer. */
export const SNAP_PULL_CLOSE_PX = 120;

export function snapClampZoom(scale: number): number {
    if (!Number.isFinite(scale)) return SNAP_ZOOM_MIN;
    return Math.min(Math.max(scale, SNAP_ZOOM_MIN), SNAP_ZOOM_MAX);
}

export function snapIsZoomed(scale: number): boolean {
    return scale > SNAP_ZOOMED_EPSILON;
}

/** The scale a double tap goes to: back to 1 when zoomed, else 2.5. */
export function snapDoubleTapZoom(scale: number): number {
    return snapIsZoomed(scale) ? SNAP_ZOOM_MIN : SNAP_DOUBLE_TAP_ZOOM;
}

/** The scale after a pinch: where it settled times the pinch's ratio, kept within the limits. */
export function snapPinchZoom(settled: number, ratio: number): number {
    return snapClampZoom(settled * ratio);
}

/** A pull down only moves the picture down, never up. */
export function snapPullOffset(translateY: number): number {
    return Number.isFinite(translateY) ? Math.max(translateY, 0) : 0;
}

/** Whether a pull down of this length closes the viewer. */
export function snapPullCloses(translateY: number): boolean {
    return translateY > SNAP_PULL_CLOSE_PX;
}

/** The pull's shrink on a film (iOS: `1 - min(pull, 300) / 1800`). */
export function snapPullScale(pull: number): number {
    return 1 - Math.min(Math.max(pull, 0), 300) / 1800;
}

/** The file name a picture is shared or saved as: "AnimalDex-Ark-5a5a5a5a.jpg" (the film `.mp4`). */
export function arkSnapFileName(snapId: string, film: boolean): string {
    return `AnimalDex-Ark-${snapId.replace(/[^0-9a-z]/gi, "").slice(0, 8).toLowerCase()}.${film ? "mp4" : "jpg"}`;
}
