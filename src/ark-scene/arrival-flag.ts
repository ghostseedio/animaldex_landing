/**
 * Lane ARRIVAL-SCENE: the page's read of the app switch `ark_arrival_scene` (app_feature_flags, `/api/feature-flags`), as
 * `orders-flag.ts` reads `ark_orders`. Asked by the embed for an app that shows it, and when an arrival is to be acted
 * out (`see-it.ts`): a page that never plays one never asks. Anything but a clear yes is off: the plain entrance, exactly as before.
 */

import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";

export const ARK_ARRIVAL_SCENE_FLAG = "ark_arrival_scene";

let asked: Promise<boolean> | null = null;
/** The page's own answer: a yes is kept, so an arrival chosen later knows it at once; a no (or no answer) is asked again next time. */
export function arkArrivalSceneOn(): Promise<boolean> {
    return (asked ??= readArkArrivalSceneFlag(early()).then((on) => {
        if (!on) asked = null;
        return on;
    }));
}

/** The embed asks at its very start, before this code has come (`embed.html`): that answer, once. */
function early(): typeof fetch {
    const page = globalThis as {__arkFlags?: Promise<Response> | null};
    const first = page.__arkFlags;
    page.__arkFlags = null;
    return first ? () => first : fetch;
}

export function readArkArrivalSceneFlag(get: typeof fetch = fetch): Promise<boolean> {
    return get("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? (response.json() as Promise<{flags?: unknown}>) : null))
        .then((payload) => isAppFeatureOn(decodeAppFeatureFlags(payload?.flags), ARK_ARRIVAL_SCENE_FLAG))
        .catch(() => false);
}
