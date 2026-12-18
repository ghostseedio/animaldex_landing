/**
 * The environment layer (lane ark-env-scene: drought and wildfire): the page's read of the app switch `ark_environment`
 * (app_feature_flags, `/api/feature-flags`), as `orders-flag.ts` reads `ark_orders`. Read only when the record first shows
 * one (a vegetation read with a zone's `drought` or `fire`, or a drought or fire row): a page that never sees one never
 * asks. Anything but a clear yes is off, and with it off the scene and the log are exactly as before.
 */

import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";

export const ARK_ENV_FLAG = "ark_environment";

export function readArkEnvFlag(get: typeof fetch = fetch): Promise<boolean> {
    return get("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? (response.json() as Promise<{flags?: unknown}>) : null))
        .then((payload) => isAppFeatureOn(decodeAppFeatureFlags(payload?.flags), ARK_ENV_FLAG))
        .catch(() => false);
}

/**
 * A gate: `shows` says whether this read shows a drought or a fire at all; the first time one does, the switch is read
 * (once, shared by every gate made on the same read); then, while it is on, `play` runs for every read from then on (one
 * that no longer shows one too, so the scene can let it go). Before one is ever seen, and with the switch off, nothing runs.
 */
export function envGate(read: () => Promise<boolean>): (shows: boolean, play: () => void) => void {
    const on = read;
    let seen = false;
    return (shows, play) => {
        if (!shows && !seen) return;
        seen = true;
        void on().then((yes) => {
            if (yes) play();
        });
    };
}
