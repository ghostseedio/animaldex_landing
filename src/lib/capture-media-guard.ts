/**
 * Which pictures and videos are people's capture media (owner 12-11), for the
 * deterrents that keep "Save image as…" and drag-to-desktop off them. A
 * deterrent, not security: the branded copy served by /api/capture-images is
 * what actually carries the credit.
 */

/** Capture media comes from these routes, directly or through `/_next/image?url=…` (which keeps the name, encoded or not). */
const CAPTURE_MEDIA_SRC = /(?:capture-images|capture-media|species-images[^#]*captureId)/;

export function isCaptureMediaSrc(src: string | null | undefined) {
    return Boolean(src) && CAPTURE_MEDIA_SRC.test(src as string);
}

/** An element is capture media when it says so, or its source is a capture route. */
export function isCaptureMediaElement(element: Element | null) {
    if (!element) return false;
    const media = element.closest("[data-capture-media], img, video, source, picture");
    if (!media) return false;
    if (media.closest("[data-capture-media]")) return true;
    if (media instanceof HTMLImageElement) return isCaptureMediaSrc(media.currentSrc || media.getAttribute("src"));
    if (media instanceof HTMLVideoElement) return isCaptureMediaSrc(media.currentSrc || media.getAttribute("src"));
    if (media instanceof HTMLPictureElement) {
        return isCaptureMediaSrc(media.querySelector("img")?.currentSrc ?? media.querySelector("img")?.getAttribute("src"));
    }
    return false;
}
