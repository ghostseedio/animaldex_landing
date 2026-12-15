/**
 * The /ark page's React overlay counts its renders here (`ArkPerf` reads the count while the profiler is on). Its own
 * module (PERF audit 12-04): the page's first JavaScript imports only this, not the profiler (`perf.ts`, 6 KB).
 */
export function arkPerfCountRender(): void {
    const g = globalThis as {__arkPerfRenders?: number};
    g.__arkPerfRenders = (g.__arkPerfRenders ?? 0) + 1;
}

/**
 * The 3D scene was built (`mountArchipelago` returned its handle), counted in `__arkSceneMounts`. A chat opened, switched
 * from one animal to another, or closed must leave this at 1: the scene is never remounted, keyed or re-parented by it
 * (`tests/ark-one-chat/probe.mjs` reads it with the canvas element's identity; `lib/ark-one-chat.test.ts` holds the contract).
 */
export function arkPerfCountSceneMount(): void {
    const g = globalThis as {__arkSceneMounts?: number};
    g.__arkSceneMounts = (g.__arkSceneMounts ?? 0) + 1;
}
