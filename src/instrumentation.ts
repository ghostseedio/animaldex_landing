// Runs once when the Node server starts (experimental.instrumentationHook in
// next.config.js): ends every request with its time limit, lets every reader of an answer have it, serves the Ark's precompressed
// scripts, keeps stored pages from going empty, and logs every paid AI call into ai_usage_events (src/lib/ai-usage.ts, read by
// /admin/ai-spend).
export async function register() {
    // (The `if` around the imports, not an early return: the edge build drops what is inside, Node's modules and all.)
    if (process.env.NEXT_RUNTIME === "nodejs") {
        // First, below everything else that wraps fetch: a request ends with its time limit, always (src/lib/fetch-ends-with-signal.ts).
        const {installFetchEndsWithSignal} = await import("@/lib/fetch-ends-with-signal");
        installFetchEndsWithSignal();
        // A copy of an answer never closes the answer: a page that asks twice who is signed in hears it twice (src/lib/response-copies.ts).
        const {installResponseCopies} = await import("@/lib/response-copies");
        installResponseCopies();
        const {installAiUsageLogging} = await import("@/lib/ai-usage");
        installAiUsageLogging();
        // The Ark's precompressed scripts and uncached errors (src/lib/ark-static-server.ts).
        const {installArkStatic} = await import("@/lib/ark-static-server");
        installArkStatic();
        // A page is never stored as "not changed", which would leave it empty for everybody (src/lib/stored-page-status.ts).
        const {installStoredPageStatus} = await import("@/lib/stored-page-status");
        await installStoredPageStatus();
    }
}
