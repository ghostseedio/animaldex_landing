/**
 * The credit a capture photo carries when it leaves AnimalDex's pages for a
 * browser (owner 12-11): someone else's photo is shown full-size only as the
 * branded copy, "@username · animaldex.app", so a saved or scraped copy still
 * names its photographer. These are the pure rules; the picture work is in
 * capture-photo-branding.tsx.
 */

/** The longest side a branded copy keeps. Storage originals are 1280 px, so this never enlarges. */
export const BRANDED_PHOTO_MAX_SIDE = 1600;

/** Longest handle drawn in the credit pill; a longer one is cut, never wrapped. */
export const CREDIT_HANDLE_MAX_LENGTH = 28;

/** The site name the credit carries, as written in the pill. */
export const CREDIT_SITE = "animaldex.app";

/** A username as it is credited: trimmed, no leading "@", cut to length. Null when there is none. */
export function creditHandle(username: string | null | undefined): string | null {
    const handle = (username ?? "").trim().replace(/^@+/, "").trim();
    if (!handle) return null;
    return handle.length > CREDIT_HANDLE_MAX_LENGTH ? `${handle.slice(0, CREDIT_HANDLE_MAX_LENGTH - 1)}…` : handle;
}

/** The pill's two text parts: who, and where. Without a handle the credit names the app alone. */
export function creditParts(username: string | null | undefined): {who: string; where: string} {
    const handle = creditHandle(username);
    return handle
        ? {who: `@${handle}`, where: `· ${CREDIT_SITE}`}
        : {who: "AnimalDex", where: `· ${CREDIT_SITE}`};
}

/** The size a photo is shown at in its branded copy: fitted inside the cap, never enlarged. Orientation is already applied. */
export function brandedPhotoSize(width: number, height: number, maxSide = BRANDED_PHOTO_MAX_SIDE) {
    if (!(width > 0) || !(height > 0)) return null;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}

/** The credit's type size for a photo that wide: legible on a phone, never loud on a desktop. */
export function creditFontSize(photoWidth: number) {
    return Math.max(13, Math.min(36, Math.round(photoWidth * 0.022)));
}

/** The headers every capture photo response carries: not a page, and not for model training. */
export const CAPTURE_PHOTO_ROBOTS = "noindex, nofollow, noai, noimageai";
