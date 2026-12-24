/**
 * What the films' job keeps between passes, so a pass with nothing asked for reads little. A pass still looks every time
 * for what somebody waits for (the moment page's requests and ordered battles) and Discover's battles; the events behind
 * people's cards are read again only every `CARDS_EVERY_MS` (nobody waits on them: opening one asks for it).
 */
import {readFileSync, writeFileSync} from "node:fs";

/** A little under three passes of five minutes, so the third one reads again. */
export const CARDS_EVERY_MS = 14.5 * 60_000;

const load = (file, otherwise) => {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch {
        return otherwise;
    }
};

/** `read()`'s answer, from `file` while it is younger than `everyMs`. A read that fails keeps nothing. */
export async function kept(file, everyMs, read, {now = Date.now(), write = true} = {}) {
    const last = load(file, null);
    if (last && Array.isArray(last.value) && now - last.at >= 0 && now - last.at < everyMs) return last.value;
    const value = await read();
    if (write) writeFileSync(file, JSON.stringify({at: now, value}));
    return value;
}

/** `check(id)`, asked once for a film that is there (it stays there); one that is not is asked for again. */
export function filmedMemory(file, check, {write = true} = {}) {
    const there = new Set(load(file, []));
    return async (id) => {
        if (there.has(String(id))) return true;
        if (!(await check(id))) return false;
        there.add(String(id));
        if (write) writeFileSync(file, JSON.stringify([...there].slice(-5000)));
        return true;
    };
}
