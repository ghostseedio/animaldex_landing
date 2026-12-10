/**
 * Photo mode's pieces that are not the scene's (lane LOOK brief 2, coordinator 70, 2026-12-04): the lens, the frames, and
 * the photo made up from the capture (the AnimalDex mark and the caption). The scene side is `index.ts` (`photoApi`), the
 * passes `photo-post.ts`, the filters `photo-filters.ts`, the share sheet `share-image.ts`.
 */

/** The camera's vertical field of view (degrees) for a full-frame lens (a 24 mm tall picture). */
export function fovForLens(mm: number): number {
    return (2 * Math.atan(12 / Math.max(mm, 1)) * 180) / Math.PI;
}

/** The full-frame lens for a vertical field of view (degrees). */
export function lensForFov(fov: number): number {
    return 12 / Math.tan((Math.max(fov, 0.1) * Math.PI) / 360);
}

export type PhotoAspectId = "screen" | "9:16" | "4:5" | "1:1" | "16:9";

/** The frames: the screen as it is, a story (9:16), Instagram's portrait (4:5), a square, a wide (16:9). */
export const PHOTO_ASPECTS: ReadonlyArray<{id: PhotoAspectId; ratio: number | null}> = [
    {id: "screen", ratio: null},
    {id: "9:16", ratio: 9 / 16},
    {id: "4:5", ratio: 4 / 5},
    {id: "1:1", ratio: 1},
    {id: "16:9", ratio: 16 / 9}
];

/** The largest box of `ratio` (width / height) centred in a `width` × `height` view (all of it for null). */
export function frameIn(width: number, height: number, ratio: number | null): {x: number; y: number; width: number; height: number} {
    if (!ratio || ratio <= 0) return {x: 0, y: 0, width, height};
    let w = width;
    let h = height;
    if (width / height > ratio) w = height * ratio;
    else h = width / ratio;
    return {x: (width - w) / 2, y: (height - h) / 2, width: w, height: h};
}

/**
 * The AnimalDex mark on a photo: bottom right, about a quarter of the picture's width (never more than a third of its
 * height, so a wide frame's mark stays small), a 4% margin, at 0.85 (GROWTH's clips use the same mark and opacity).
 */
export const PHOTO_MARK = {src: "/images/brand/lockup-watermark.webp", widthShare: 0.24, heightCap: 0.3, marginShare: 0.04, opacity: 0.85};

export function markBox(width: number, height: number, markAspect: number): {x: number; y: number; width: number; height: number} {
    const w = Math.min(width * PHOTO_MARK.widthShare, height * PHOTO_MARK.heightCap * markAspect);
    const h = w / markAspect;
    const margin = Math.min(width, height) * PHOTO_MARK.marginShare;
    return {x: width - margin - w, y: height - margin - h, width: w, height: h};
}

/** The caption's size and place: bottom left, clear of the mark. */
export function captionBox(width: number, height: number): {x: number; y: number; size: number; maxWidth: number} {
    const short = Math.min(width, height);
    const margin = short * PHOTO_MARK.marginShare;
    const size = Math.max(Math.round(short * 0.032), 12);
    return {x: margin, y: height - margin, size, maxWidth: width * (1 - PHOTO_MARK.widthShare) - margin * 3};
}

/** Loads the mark (null where it cannot: the photo goes without it rather than not at all). */
export function loadPhotoMark(): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
        const image = new Image();
        image.decoding = "async";
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = PHOTO_MARK.src;
    });
}

/** Lays the caption (two lines: the animal, "Seen on the AnimalDex Ark") and the mark onto the captured photo. */
export function finishPhoto(canvas: HTMLCanvasElement, options: {mark: HTMLImageElement | null; title: string | null; line: string | null}) {
    const context = canvas.getContext("2d");
    if (!context) return canvas;
    const {width, height} = canvas;
    if (options.title || options.line) {
        const box = captionBox(width, height);
        context.save();
        context.textBaseline = "alphabetic";
        context.fillStyle = "#ffffff";
        context.shadowColor = "rgba(0, 0, 0, 0.55)";
        context.shadowBlur = box.size * 0.35;
        context.shadowOffsetY = box.size * 0.06;
        let y = box.y;
        if (options.line) {
            context.font = `600 ${Math.round(box.size * 0.62)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
            context.globalAlpha = 0.9;
            context.fillText(options.line, box.x, y, box.maxWidth);
            y -= box.size * 0.95;
        }
        if (options.title) {
            context.font = `800 ${box.size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
            context.globalAlpha = 1;
            context.fillText(options.title, box.x, y, box.maxWidth);
        }
        context.restore();
    }
    if (options.mark && options.mark.naturalWidth > 0) {
        const box = markBox(width, height, options.mark.naturalWidth / options.mark.naturalHeight);
        context.save();
        context.globalAlpha = PHOTO_MARK.opacity;
        context.shadowColor = "rgba(0, 0, 0, 0.35)";
        context.shadowBlur = box.height * 0.2;
        context.drawImage(options.mark, box.x, box.y, box.width, box.height);
        context.restore();
    }
    return canvas;
}

/** The photo as a PNG file. */
export function photoFile(canvas: HTMLCanvasElement, name: string): Promise<File | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob ? new File([blob], name, {type: "image/png"}) : null), "image/png");
    });
}
