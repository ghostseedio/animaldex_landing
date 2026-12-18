/**
 * The environment layer's drought (lane ark-env-scene): the page's read of the app switch `ark_drought` (app_feature_flags,
 * `/api/feature-flags`), as `orders-flag.ts` reads `ark_orders`. Read only when the record first shows a drought (a
 * vegetation read with a zone's `drought`, or a `drought_began` / `drought_ended` row): a page that never sees one never
 * asks. Anything but a clear yes is off, and with it off the scene and the log are exactly as before.
 */

import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";
import {flagOnce} from "@/ark-scene/intent-giveup";

export const ARK_DROUGHT_FLAG = "ark_drought";

export function readArkDroughtFlag(get: typeof fetch = fetch): Promise<boolean> {
    return get("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? (response.json() as Promise<{flags?: unknown}>) : null))
        .then((payload) => isAppFeatureOn(decodeAppFeatureFlags(payload?.flags), ARK_DROUGHT_FLAG))
        .catch(() => false);
}

/**
 * The gate: `seen(raw)` says whether this read shows a drought at all; the first time one does, the switch is read (once);
 * then, while it is on, `play` runs for every read from then on (one that no longer shows one too, so the scene can let
 * the drought go). Before a drought is ever seen, and with the switch off, nothing runs.
 */
export function droughtGate(read: () => Promise<boolean>): (shows: boolean, play: () => void) => void {
    const on = flagOnce(read);
    let seen = false;
    return (shows, play) => {
        if (!shows && !seen) return;
        seen = true;
        void on().then((yes) => {
            if (yes) play();
        });
    };
}
