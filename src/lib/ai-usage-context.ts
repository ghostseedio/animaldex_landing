import {AsyncLocalStorage} from "node:async_hooks";

// Which job a paid AI call belongs to, carried across awaits. The usage logger
// (src/lib/ai-usage.ts) names a call's feature from the stack of the fetch,
// which works for a call made while a request handler is still on the stack
// (the compiled route frame is there) but not for the background jobs the
// server runs after the response has gone: a blog article being written, a
// page video, a share's copy, the trend radar. Their stacks hold only webpack
// chunks, and the ledger showed them as web:prod:unattributed (159 Opus calls
// in the month to 16 Nov 2026). Each job entry point now runs inside
// runWithAiFeature(<its name>), and the logger reads currentAiFeature() first.
// The store follows promise chains, so a fire-and-forget `void job()` started
// inside the scope keeps the name too.
//
// GUARDRAILS (2026-12-18): that fix did not work in production. The ledger kept
// showing the daily blog article (13 Opus calls at 14:44 WIB) as unattributed
// even after the job names shipped, because the logger is installed from
// src/instrumentation.ts and Next bundles that entry apart from the routes: each
// bundle got its OWN copy of this module, so the logger read an AsyncLocalStorage
// nobody ever ran a job in. The store now lives on globalThis under a registered
// symbol, so every copy of this module in the process shares one. Never keep
// module-level state here again.
//
// And a call no longer depends on any of that to be named: aiFetch(feature) and
// anthropicClient({feature}) set the name on the fetch itself, synchronously, at
// the moment the request is made (src/lib/ai-usage-untagged.test.ts fails the
// build on a call site that does not).

const STORE_KEY = Symbol.for("animaldex.aiFeatureStorage");
type GlobalWithStore = typeof globalThis & {[STORE_KEY]?: AsyncLocalStorage<string>};

function sharedStorage(): AsyncLocalStorage<string> {
    const scope = globalThis as GlobalWithStore;
    return (scope[STORE_KEY] ??= new AsyncLocalStorage<string>());
}

/** Runs `fn` with every AI call inside it (and in the promises it starts) attributed to `feature`. */
export function runWithAiFeature<T>(feature: string, fn: () => T): T {
    return sharedStorage().run(feature, fn);
}

/** The feature of the job this call belongs to, or null outside one. */
export function currentAiFeature(): string | null {
    return sharedStorage().getStore() ?? null;
}

/** A feature name the ledger and the budgets can group by: lower case path-like words. */
export const AI_FEATURE_NAME = /^[a-z0-9][a-z0-9/_:.-]{0,79}$/;

export function assertAiFeature(feature: unknown): string {
    if (typeof feature !== "string" || !AI_FEATURE_NAME.test(feature)) {
        throw new Error(`AI feature name required (lower case words and slashes, e.g. "ask/answer"); got ${JSON.stringify(feature)}`);
    }
    return feature;
}

type Fetch = typeof fetch;

/**
 * `base` (the global fetch by default) that names every request `feature` unless a job already named it:
 * the job's own, more specific name wins (blog-generator/images beats blog-generator/claude). The name is
 * set when the request is made, so it never depends on the stack or on where the promise chain started.
 */
export function aiFetch(feature: string, base: Fetch = (input, init) => fetch(input, init)): Fetch {
    const name = assertAiFeature(feature);
    return (input, init) => (currentAiFeature() ? base(input, init) : runWithAiFeature(name, () => base(input, init)));
}
