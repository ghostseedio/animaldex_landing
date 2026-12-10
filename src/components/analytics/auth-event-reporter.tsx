"use client";

import {usePathname} from "next/navigation";
import {useEffect} from "react";
import {trackEvent} from "@/lib/analytics";
import {AUTH_EVENT_COOKIE, authEventFromCookieHeader} from "@/lib/auth-analytics";

/**
 * Sends the sign-in the server just finished (lib/auth-analytics) to GA4 as
 * `sign_up` or `login`, with its `method`, and removes the cookie. The GA tag
 * loads a moment after the page does, so it waits for it (up to 15 seconds);
 * a visit the bot gate kept GA away from just drops the cookie.
 */
export default function AuthEventReporter() {
    const pathname = usePathname();

    useEffect(() => {
        const event = authEventFromCookieHeader(document.cookie);
        if (!event) return;
        document.cookie = `${AUTH_EVENT_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax; Secure`;
        let attempts = 0;
        let timer = 0;
        const send = () => {
            if (window.gtag) {
                trackEvent(event.name, {method: event.method});
                return;
            }
            attempts += 1;
            if (attempts < 30) timer = window.setTimeout(send, 500);
        };
        // Not cancelled when the page changes: the cookie is already gone, so a cancelled send would lose the event.
        timer = window.setTimeout(send, 0);
    }, [pathname]);

    return null;
}
