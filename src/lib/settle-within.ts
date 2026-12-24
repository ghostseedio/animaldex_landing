/**
 * The answer, or `fallback` when it takes longer than `ms`.
 *
 * A request with its own time limit is not enough where others wait for it: when the server stands still for longer than
 * that limit, a request that is cut off between its headers and its body can stay silent for good (neither an answer nor
 * an error), and whatever shares it or stands in line behind it waits with it. This always answers.
 */
export function settleWithin<T, F>(work: Promise<T>, ms: number, fallback: F): Promise<T | F> {
    return new Promise<T | F>((resolve, reject) => {
        const timer = setTimeout(() => resolve(fallback), ms);
        work.then((value) => {
            clearTimeout(timer);
            resolve(value);
        }, (error) => {
            clearTimeout(timer);
            reject(error);
        });
    });
}

/**
 * At most `atOnce` jobs at a time, the rest wait their turn. A job that is not done after `limitMs` answers `null` and
 * gives its place to the next one, so a job that never ends can hold nobody up for longer than that.
 */
export function createWorkQueue(atOnce: number, limitMs: number) {
    let running = 0;
    const waiting: Array<() => void> = [];

    return async function run<T>(work: () => Promise<T>): Promise<T | null> {
        // A place that is given back goes straight to the one who waited longest, so newcomers cannot overtake.
        if (running >= atOnce) await new Promise<void>((resolve) => waiting.push(resolve));
        else running += 1;
        try {
            return await settleWithin(work(), limitMs, null);
        } finally {
            const next = waiting.shift();
            if (next) next();
            else running -= 1;
        }
    };
}
