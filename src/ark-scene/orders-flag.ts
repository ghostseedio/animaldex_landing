/**
 * Orders (lane orders-scene): the page's read of the app switch `ark_orders` (app_feature_flags, `/api/feature-flags`),
 * as `intent-ack.ts` reads `ark_intent_autopilot`. Read only when an order's scene beat first needs it (`flagOnce`), so a
 * page that never sees one never asks. Anything but a clear yes is off.
 */

import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";

export const ARK_ORDERS_FLAG = "ark_orders";

export function readArkOrdersFlag(get: typeof fetch = fetch): Promise<boolean> {
    return get("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? (response.json() as Promise<{flags?: unknown}>) : null))
        .then((payload) => isAppFeatureOn(decodeAppFeatureFlags(payload?.flags), ARK_ORDERS_FLAG))
        .catch(() => false);
}
