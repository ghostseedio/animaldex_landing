// Runs once when the Node server starts (experimental.instrumentationHook in
// next.config.js): serves the Ark's precompressed scripts, and logs every paid AI call into ai_usage_events
// (src/lib/ai-usage.ts, read by /admin/ai-spend).
export async function register() {
    // (The `if` around the imports, not an early return: the edge build drops what is inside, Node's modules and all.)
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const {installAiUsageLogging} = await import("@/lib/ai-usage");
        installAiUsageLogging();
        // The Ark's precompressed scripts and uncached errors (src/lib/ark-static-server.ts).
        const {installArkStatic} = await import("@/lib/ark-static-server");
        installArkStatic();
    }
}
