/**
 * Which view a visit opens on, Ark Lite or the 3D Ark (decision 358; the phone rule D2), and nothing else: /ark's first
 * JavaScript imports this (`ark-view.tsx`), so Lite's model and words (`ark-lite.ts`) stay with Lite's own lazy code and
 * out of the page-weight budget (`ark-page-weight.test.ts`, C34-ARKLITE). `ark-lite.ts` says the rules in full.
 */

export type ArkView = "lite" | "3d";

/** The reader's choice on this device (localStorage; never sent anywhere). */
export const ARK_VIEW_KEY = "animaldex:ark:view";
/** The loading card offers Ark Lite after this long without the 3D Ark's first frame. */
export const ARK_LITE_OFFER_MS = 20_000;
/** At or under this much memory (GB), a device opens on Lite. */
export const ARK_LITE_MEMORY_GB = 2;
/** A CPU score (ms, `arkCpuScore`) past this opens on Lite: about three times the low tier's slow line (9.5 ms). */
export const ARK_LITE_CPU_MS = 30;

export type ArkViewSignals = {
    /** `?view=` (the page's or the host's), when it names one. */
    asked?: string | null;
    /** The reader's last choice on this device. */
    stored?: string | null;
    memoryGB?: number | null;
    cpuMs?: number | null;
    /** A phone browser (`arkIsPhone`): Lite at once (D2). */
    phone?: boolean;
};

export type ArkViewChoice = {view: ArkView; why: "asked" | "stored" | "phone" | "memory" | "cpu" | "default"};

export function arkReadView(value: unknown): ArkView | null {
    return value === "lite" || value === "3d" ? value : null;
}

/** The view a visit opens on, and why. */
export function arkChooseView(signals: ArkViewSignals): ArkViewChoice {
    const asked = arkReadView(signals.asked);
    if (asked) return {view: asked, why: "asked"};
    const stored = arkReadView(signals.stored);
    if (stored) return {view: stored, why: "stored"};
    if (signals.phone === true) return {view: "lite", why: "phone"};
    const memory = signals.memoryGB;
    if (typeof memory === "number" && memory > 0 && memory <= ARK_LITE_MEMORY_GB) return {view: "lite", why: "memory"};
    const cpu = signals.cpuMs;
    if (typeof cpu === "number" && Number.isFinite(cpu) && cpu > ARK_LITE_CPU_MS) return {view: "lite", why: "cpu"};
    return {view: "3d", why: "default"};
}

// MARK: The phone rule (D2)

export type ArkPhoneSignals = {
    userAgent?: string | null;
    /** `matchMedia("(pointer: coarse)")`: the main pointer is a finger. */
    coarse?: boolean | null;
    /** The screen's shorter side in CSS pixels (`Math.min(screen.width, screen.height)`). */
    shortSide?: number | null;
};

/** At or under this shorter screen side (CSS px), a touch-first device is a phone. iPads and tablets are wider. */
export const ARK_PHONE_SHORT_SIDE = 600;

/**
 * Whether this is a phone: a mobile user agent that is not a tablet (iPhone, iPod, Android with "Mobile", any "Mobi"),
 * or a finger-first device with a small screen. iPads (which say "Macintosh") and Android tablets (no "Mobile") are not
 * phones; they keep the 3D Ark, as desktop does.
 */
export function arkIsPhone(signals: ArkPhoneSignals): boolean {
    const ua = signals.userAgent ?? "";
    if (/iPad|Tablet/i.test(ua)) return false;
    if (/iPhone|iPod/i.test(ua)) return true;
    if (/Android/i.test(ua)) return /Mobile/i.test(ua);
    if (/Mobi/i.test(ua)) return true;
    const side = signals.shortSide;
    return signals.coarse === true && typeof side === "number" && side > 0 && side <= ARK_PHONE_SHORT_SIDE;
}
