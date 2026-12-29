/**
 * A request ends when its time limit (or whoever stops it) says so, the reading of its answer included.
 *
 * Node 22.13.0 can lose one. If the signal fires while a compressed answer is being unpacked, `await response.json()` comes
 * back neither with the answer nor with an error (measured on 29 December 2026: 4 in 100 of the requests stopped around that
 * moment; none in Node 18, 24 and 25). On the server that needs a main thread that is busy past a read's time limit, as it is in
 * the first half minute after a start. Everybody who opened the Wildlife Guides then waited on the one read they shared, and the
 * page was up for nobody until the next start.
 *
 * Installed once, below Next's own fetch (src/instrumentation.ts), so it covers every request the server makes. An answer read bit
 * by bit (`response.body`) is left as it is.
 */

type Fetch = typeof fetch;

/** `work`, or the signal's own error if that comes first. */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const stop = () => reject(signal.reason);
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop, {once: true});
        void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
    });
}

const WHOLE_ANSWER = ["arrayBuffer", "blob", "formData", "json", "text"] as const;

function endsWith(signal: AbortSignal, response: Response): Response {
    for (const name of WHOLE_ANSWER) {
        const read = response[name].bind(response) as () => Promise<unknown>;
        Object.defineProperty(response, name, {configurable: true, writable: true, value: () => untilStopped(read(), signal)});
    }
    const copy = response.clone.bind(response);
    Object.defineProperty(response, "clone", {configurable: true, writable: true, value: () => endsWith(signal, copy())});
    return response;
}

export function endsWithItsSignal(fetcher: Fetch): Fetch {
    return async (input, init) => {
        const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
        return signal ? endsWith(signal, await untilStopped(fetcher(input, init), signal)) : fetcher(input, init);
    };
}

type Installed = typeof globalThis & {__adexFetchEndsWithSignal?: true};

/** Wraps the server's fetch, once per process. */
export function installFetchEndsWithSignal(): void {
    const scope = globalThis as Installed;
    if (scope.__adexFetchEndsWithSignal) return;
    scope.__adexFetchEndsWithSignal = true;
    scope.fetch = endsWithItsSignal(scope.fetch.bind(scope));
}
