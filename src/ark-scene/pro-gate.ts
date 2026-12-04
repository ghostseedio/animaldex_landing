/**
 * The Ark's Pro gate (GROWTH lane, item 4): one place in the Ark's page that knows whether the viewer is Pro, and one
 * way to show the upgrade. No price lives here: the offer opens the existing Pro page (`/app/credits#pro`: the existing
 * products and prices, Paddle on the web), and inside the apps' panel it asks the app to show its own store.
 *
 * - `isArkPro()`: true, false, or null (not known yet, or signed out).
 * - `setArkPro(value)`: the page sets it once it has read it (upkeep's `status.pro`, `/api/app/billing/status`).
 * - `onArkProChange(cb)`: called on every change; returns the unsubscribe.
 * - `openArkProOffer(reason)`: shows the in-Ark offer for that moment (the page's `ArkProOffer` listens), counted.
 * - `onArkProOffer(cb)`: the page's offer listens here.
 * - `setArkProOfferCounter(count)`: the page hands in its counter (`trackArk`); the offer counts through it, so no
 *   module the Ark page loads later imports the page's counter itself (`ark-page-weight.test.ts`).
 * - `readArkPro()`: reads `/api/app/billing/status` once a visit (browser only), when nothing has said yet.
 *
 * Plain module state, no React: the scene's own code (photo mode, the control HUD) can call it as well as the page.
 */

export const ARK_PRO_OFFER_REASONS = ["steer_limit", "upkeep_export", "pair_full", "photo_filter", "photo_watermark"] as const;
export type ArkProOfferReason = (typeof ARK_PRO_OFFER_REASONS)[number];

export function isArkProOfferReason(value: unknown): value is ArkProOfferReason {
    return typeof value === "string" && (ARK_PRO_OFFER_REASONS as readonly string[]).includes(value);
}

type ProListener = (pro: boolean | null) => void;
type OfferListener = (reason: ArkProOfferReason) => void;

let pro: boolean | null = null;
const proListeners = new Set<ProListener>();
const offerListeners = new Set<OfferListener>();

export function isArkPro(): boolean | null {
    return pro;
}

export function setArkPro(value: boolean | null): void {
    if (value === pro) return;
    pro = value;
    for (const listener of Array.from(proListeners)) listener(pro);
}

export function onArkProChange(listener: ProListener): () => void {
    proListeners.add(listener);
    return () => proListeners.delete(listener);
}

/** Ask for the offer. A Pro viewer is never shown one (returns false); else the page's offer opens (true). */
export function openArkProOffer(reason: ArkProOfferReason): boolean {
    if (pro === true || !isArkProOfferReason(reason)) return false;
    for (const listener of Array.from(offerListeners)) listener(reason);
    return offerListeners.size > 0;
}

export function onArkProOffer(listener: OfferListener): () => void {
    offerListeners.add(listener);
    return () => offerListeners.delete(listener);
}

type OfferCount = (event: "ark_pro_offer_seen" | "ark_pro_offer_tap", reason: ArkProOfferReason) => void;
let offerCount: OfferCount | null = null;

export function setArkProOfferCounter(count: OfferCount | null): void {
    offerCount = count;
}

/** Counts an offer seen or tapped (the reason only, never who); nothing when no page has handed in its counter. */
export function countArkProOffer(event: "ark_pro_offer_seen" | "ark_pro_offer_tap", reason: ArkProOfferReason): void {
    try {
        offerCount?.(event, reason);
    } catch {
        // A counter that fails never stops the offer.
    }
}

let statusRead: Promise<void> | null = null;

/** Whether the viewer is Pro, read once a visit (signed out: stays unknown, and an offer shows; its page asks to sign in). */
export function readArkPro(): Promise<void> {
    if (pro !== null || typeof fetch === "undefined") return Promise.resolve();
    statusRead ??= fetch("/api/app/billing/status", {cache: "no-store"})
        .then((response) => (response.ok ? (response.json() as Promise<{is_pro?: unknown}>) : null))
        .then((body) => {
            if (body && typeof body.is_pro === "boolean") setArkPro(body.is_pro);
        })
        .catch(() => undefined);
    return statusRead;
}

/** Where the upgrade goes on the web: the existing Pro page, tagged with the moment (counts only, no user). */
export function arkProOfferHref(reason: ArkProOfferReason, locale?: string | null): string {
    const prefix = locale && locale !== "en" ? `/${locale}` : "";
    return `${prefix}/app/credits?from=ark_${reason}#pro`;
}

/** Tests only. */
export function resetArkProGate(): void {
    pro = null;
    statusRead = null;
    offerCount = null;
    proListeners.clear();
    offerListeners.clear();
}
