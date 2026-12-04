/**
 * The /ark page's React overlay counts its renders here (`ArkPerf` reads the count while the profiler is on). Its own
 * module (PERF audit 12-04): the page's first JavaScript imports only this, not the profiler (`perf.ts`, 6 KB).
 */
export function arkPerfCountRender(): void {
    const g = globalThis as {__arkPerfRenders?: number};
    g.__arkPerfRenders = (g.__arkPerfRenders ?? 0) + 1;
}
