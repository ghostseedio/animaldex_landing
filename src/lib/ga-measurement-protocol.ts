import "server-only";

/**
 * One GA4 event sent from the server (Measurement Protocol), for a visit the
 * browser's tag never sees: the smart link `/get` redirects a phone straight
 * to its store. Needs `GA_MP_API_SECRET` (GA4 Admin → Data streams → the web
 * stream → Measurement Protocol API secrets); without it nothing is sent. No
 * personal data: a random client id and the link's own labels. Never throws
 * and never waits longer than a second.
 */

import {GA_MEASUREMENT_ID, isGoogleAnalyticsEnabled} from "@/lib/analytics";

export async function sendGaServerEvent(input: {clientId: string; name: string; params: Record<string, string | number | boolean>}): Promise<boolean> {
    const secret = process.env.GA_MP_API_SECRET?.trim();
    if (!secret || !isGoogleAnalyticsEnabled() || process.env.NODE_ENV !== "production") return false;
    try {
        const response = await fetch(
            `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(GA_MEASUREMENT_ID)}&api_secret=${encodeURIComponent(secret)}`,
            {
                method: "POST",
                body: JSON.stringify({client_id: input.clientId, events: [{name: input.name, params: {...input.params, engagement_time_msec: 1}}]}),
                signal: AbortSignal.timeout(1000),
                cache: "no-store"
            }
        );
        return response.ok;
    } catch {
        return false;
    }
}
