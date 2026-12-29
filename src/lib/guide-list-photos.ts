/**
 * The cover photos of the public guide lists, as their script gets them.
 *
 * A photo's address is 200 letters, nearly all of them the same from photo to photo, and one list shows some 250. The
 * HTML has to say each in full. The script gets only the ids an address is made of, one author's photos in one string:
 * "<author> <capture> <version> <capture> <version> …". Photos kept anywhere else (a banner, a photo without a small
 * copy) travel with their whole address.
 */
export type PackedPhotos = string | string[];

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SMALL_COPY = new RegExp(`^/api/capture-images/(${ID})\\?bucket=captures&path=(${ID})%2F\\1%2Fderived%2F(${ID})%2Fthumb_320\\.jpg$`);

export function packGuidePhotos(sources: string[]): PackedPhotos {
    const parts: string[] = [];
    for (const source of sources) {
        const [, capture, author, version] = SMALL_COPY.exec(source) ?? [];
        if (!capture || (parts.length > 0 && parts[0] !== author)) return sources;
        if (parts.length === 0) parts.push(author);
        parts.push(capture, version);
    }
    return parts.length > 0 ? parts.join(" ") : sources;
}

export function guidePhotoSources(packed: PackedPhotos): string[] {
    if (typeof packed !== "string") return packed;
    const [author, ...ids] = packed.split(" ");
    const sources: string[] = [];
    for (let n = 0; n + 1 < ids.length; n += 2) {
        sources.push(`/api/capture-images/${ids[n]}?bucket=captures&path=${author}%2F${ids[n]}%2Fderived%2F${ids[n + 1]}%2Fthumb_320.jpg`);
    }
    return sources;
}
