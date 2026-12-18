"use client";

import RouteError from "@/components/route-error";

/** The Talk page or a chat that threw while drawing: the sidebar beside it stays, the chat area says so and offers another go. */
export default function TalkError({error, reset}: {error: Error & {digest?: string}; reset: () => void}) {
    return <RouteError error={error} reset={reset} area="talk" />;
}
