"use client";

import RouteError from "@/components/route-error";

/** A page under the locale that threw while drawing: a note and a way to try again, not the framework's blank "Application error" screen. */
export default function LocaleError({error, reset}: {error: Error & {digest?: string}; reset: () => void}) {
    return <RouteError error={error} reset={reset} area="page" />;
}
