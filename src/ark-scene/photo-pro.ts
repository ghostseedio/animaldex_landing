/**
 * Photo mode's hooks for the GROWTH lane (coordinator 70, 2026-12-04): who has Pro, the in-Ark Pro offer, and the counts.
 * Photo mode only reads these; GROWTH wires them to its gate (`pro-gate.ts`: isArkPro, onArkProChange, openArkProOffer)
 * and its events (`ark-measure.ts`: ark_photo_taken, ark_photo_shared). Until then: Pro unknown (its filters show a lock
 * and the offer is a no-op), nothing counted.
 *
 * Counts only: an event's name and its what (a filter's id, a frame, how it was shared), never who.
 */

export type PhotoProReason = "photo_filter" | "photo_watermark";
export type PhotoEvent = {event: "ark_photo_taken"; filter: string; frame: string} | {event: "ark_photo_shared"; how: "shared" | "downloaded" | "link"};

type PhotoProGate = {
    /** true / false, or null when not known (signed out, still loading). */
    isPro: () => boolean | null;
    /** Told whenever Pro changes; returns the unsubscribe. */
    onChange: (listener: () => void) => () => void;
    /** Opens the in-Ark Pro offer. */
    offer: (reason: PhotoProReason) => void;
};

let gate: PhotoProGate = {isPro: () => null, onChange: () => () => undefined, offer: () => undefined};
let track: (event: PhotoEvent) => void = () => undefined;

/** GROWTH: hands in its gate. */
export function setPhotoProGate(next: PhotoProGate) {
    gate = next;
}

/** GROWTH: hands in its counter. */
export function setPhotoTracker(next: (event: PhotoEvent) => void) {
    track = next;
}

export const photoPro = {
    isPro: () => gate.isPro() === true,
    onChange: (listener: () => void) => gate.onChange(listener),
    offer: (reason: PhotoProReason) => gate.offer(reason)
};

export function trackPhoto(event: PhotoEvent) {
    try {
        track(event);
    } catch {
        // A counter that fails never stops a photo.
    }
}
