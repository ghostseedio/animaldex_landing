/**
 * A capture's photo for a small box: a grid tile, a list row, a cover.
 *
 * The two photo routes send the full photo, often several times what such a box can show. A box of 40 to 250 px asks them
 * for the 640 px copy instead, which the server keeps of nearly every photo: the same address with `small=1`. The route
 * then picks the copy of the very photo it would have sent, asks who may see it as always, and sends the full photo where
 * there is no copy, so a box never shows another picture than the card does.
 */
export const SMALL_PHOTO_PARAM = "small";

const CAPTURE_PHOTO_ROUTE = /^\/api\/(?:capture-images|species-images)\/[^/?#]+(?:\?[^#]*)?$/;

/**
 * Any picture address, as a small box asks for it. Unchanged: an address that is no capture's photo (a drawing, a
 * placeholder, another site's), and one that names its file or its size already.
 */
export function smallPhoto(src: string): string {
    if (!CAPTURE_PHOTO_ROUTE.test(src)) return src;
    const [address, query = ""] = src.split("?");
    const params = new URLSearchParams(query);
    if (address.startsWith("/api/species-images/") && !params.get("captureId")) return src;
    if (["path", "thumbnail", "proxy", SMALL_PHOTO_PARAM].some((name) => params.has(name))) return src;
    params.set(SMALL_PHOTO_PARAM, "1");
    return `${address}?${params.toString()}`;
}

/** Whether a request to one of the two photo routes asks for the small copy. */
export function asksForSmallPhoto(params: URLSearchParams) {
    return params.get(SMALL_PHOTO_PARAM) === "1";
}
