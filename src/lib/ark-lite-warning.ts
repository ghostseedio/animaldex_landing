/**
 * The 3D warning (3.4 Companions, decision D2): on a phone, or in the apps (the embed asked `?view=lite`), "Open the 3D
 * Ark" first says the 3D Ark is made for computers: Open anyway, or Copy or share the link for my computer. "Open
 * anyway" is remembered on the device (`ARK_3D_OK_KEY`) and the warning never shows again there. Desktop never sees it.
 *
 * Apart from `lib/ark-lite.ts` so it loads with Lite's page (`ark-scene/lite/lite-view.ts`, a dynamic import) and the
 * embed's bundle, never with /ark's first JavaScript (`ark-page-weight.test.ts`).
 */

/** "Open anyway" was picked on this device: the 3D Ark opens without the warning from then on (localStorage). */
export const ARK_3D_OK_KEY = "animaldex:ark:3d-ok";

/** Whether "Open the 3D Ark" warns first: on a phone, or in the apps, until "Open anyway" on this device. */
export function arkNeeds3dWarning(signals: {phone: boolean; appAskedLite?: boolean; accepted?: string | null}): boolean {
    if (signals.accepted === "1") return false;
    return signals.phone || signals.appAskedLite === true;
}

/** The link for "Copy or share the link for my computer": /ark on the site, focused on an animal when there is one. */
export function arkComputerLink(origin: string, focus?: string | null): string {
    const base = /^https?:\/\/[^/]+$/i.test(origin) ? origin : "https://animaldex.app";
    const id = typeof focus === "string" ? focus.trim() : "";
    return id && /^[A-Za-z0-9_-]{1,80}$/.test(id) ? `${base}/ark?focus=${encodeURIComponent(id)}` : `${base}/ark`;
}

/** The warning's words, under each bundle's `ark.liteView`: its title, body, two choices, "Link copied", "Not now". */
export type ArkLiteWarnWords = {
    warnTitle: string;
    warnBody: string;
    warnOpen: string;
    warnShare: string;
    warnCopied: string;
    warnClose: string;
};

/** English, key by key under any language's missing words (the same as en.json's `ark.liteView`, a test says). */
export const ARK_LITE_WARN_ENGLISH: ArkLiteWarnWords = {
    warnTitle: "Made for computers",
    warnBody: "The full 3D Ark is made for computers. On a phone it may be slow, get hot or close.",
    warnOpen: "Open anyway",
    warnShare: "Copy or share the link for my computer",
    warnCopied: "Link copied",
    warnClose: "Not now"
};

export function arkLiteWarnWords(raw: Partial<Record<keyof ArkLiteWarnWords, unknown>> | null | undefined): ArkLiteWarnWords {
    const out = {...ARK_LITE_WARN_ENGLISH};
    if (raw && typeof raw === "object") for (const key of Object.keys(out) as Array<keyof ArkLiteWarnWords>) {
        const value = raw[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

/** Read `ARK_3D_OK_KEY` (null when storage is closed). */
export function arkRead3dOk(): string | null {
    try {
        return window.localStorage.getItem(ARK_3D_OK_KEY);
    } catch {
        return null;
    }
}

/** Remember "Open anyway" (not remembered when storage is closed: it asks again next time). */
export function arkRemember3dOk(): void {
    try {
        window.localStorage.setItem(ARK_3D_OK_KEY, "1");
    } catch {
        // (Asks again next time.)
    }
}
