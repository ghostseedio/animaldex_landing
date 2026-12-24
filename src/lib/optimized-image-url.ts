/** The widths `next/image` may ask for (next.config.js, `images.deviceSizes` and `images.imageSizes`): any other is refused. */
export type OptimizedImageWidth = 256 | 384 | 640 | 828 | 1080;

/**
 * The address of a resized WebP of a picture, for a place that takes an address and not an `<Image>` (a video's
 * `poster`). The source is a file on this site or in our public storage, as `images.remotePatterns` allows.
 */
export function optimizedImageUrl(src: string, width: OptimizedImageWidth): string {
    return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}
