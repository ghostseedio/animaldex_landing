/**
 * How long the snaps watcher waits before it looks at the queue again: `--poll` seconds while somebody is asking (and for
 * a while after, as one question in a chat is often followed by another), then a pause that grows up to `--max-poll`.
 * The longest a request can wait to be noticed is `--max-poll`.
 */

/** After the last request the queue is still looked at every `--poll` seconds for this long. */
export const BUSY_MS = 2 * 60_000;
/** The longest pause, unless `--max-poll` says otherwise (seconds). */
export const MAX_POLL_S = 20;
const GROW = 1.5;

/**
 * The next pause in milliseconds. `quietMs`: since the last request was taken (or the watcher began). `failed`: the queue
 * did not answer, and is then left alone for the longest pause, however busy it was.
 */
export function nextPause({pauseMs, quietMs, failed = false, pollMs, maxMs, busyMs = BUSY_MS}) {
    const longest = Math.max(maxMs, pollMs);
    if (failed) return longest;
    if (quietMs < busyMs) return pollMs;
    return Math.min(Math.max(pauseMs, pollMs) * GROW, longest);
}

/** A sleep that `wake()` ends early, so a stop is not held up by a long pause. */
export function napper() {
    let end = null;
    return {
        sleep: (ms) => new Promise((resolve) => {
            const timer = setTimeout(resolve, ms);
            end = () => (clearTimeout(timer), resolve());
        }),
        wake: () => end?.(),
    };
}
