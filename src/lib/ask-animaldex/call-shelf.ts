/**
 * A voice call's lookups, started while the person is still talking (the apps' `_shared/call-shelf.ts`, keep the two in step).
 *
 * The page sends `call_prepare` when a call opens and at the first word of a turn. The stream route then makes the turn's reads that do
 * not depend on the words, and this process keeps them for the turn that follows: same account, animal and language, at most
 * `CALL_SHELF_MS` old, and only once the sign-in was checked. Another process has nothing here, and its turn reads as always.
 *
 * Never kept: the safety rules, the age, whether the animal sleeps or is gone, today's messages, the emergency check.
 */

export const CALL_SHELF_MS = 45_000;
// A second `call_prepare` within this time reads nothing again.
export const CALL_SHELF_FRESH_MS = 10_000;
const MOST_SHELVES = 200;

type Kept = {at: number; value: Promise<unknown>};

// The next turn gets its own copy: one that was cut short may have changed what it was given.
function copyOf<T>(value: T): T {
    try {
        return structuredClone(value);
    } catch {
        return value;
    }
}

export class CallShelf {
    private readonly kept = new Map<string, Kept>();
    // How many reads were already here, for the turn's timing line.
    found = 0;

    constructor(private readonly now: () => number = Date.now) {}

    // The read of this name: the one started earlier while it is young enough, else a new one, kept for the next turn. A read that
    // failed is made again.
    read<T>(name: string, load: () => PromiseLike<T>): Promise<T> {
        const before = this.kept.get(name);
        if (before && this.now() - before.at < CALL_SHELF_MS) {
            this.found += 1;
            return (before.value as Promise<T>).then(copyOf, () => this.start(name, load));
        }
        return this.start(name, load);
    }

    // Keeps a read the turn had started already, unless one is here: nothing was found, nothing is counted.
    keepStarted<T>(name: string, value: Promise<T>): void {
        const before = this.kept.get(name);
        if (!before || this.now() - before.at >= CALL_SHELF_MS) this.start(name, () => value);
    }

    private start<T>(name: string, load: () => PromiseLike<T>): Promise<T> {
        const value = Promise.resolve(load());
        value.catch(() => undefined);
        this.kept.set(name, {at: this.now(), value});
        return value;
    }

    get size(): number {
        return this.kept.size;
    }

    // The oldest read's age; null with nothing kept.
    get age(): number | null {
        const ages = Array.from(this.kept.values()).map((one) => this.now() - one.at);
        return ages.length > 0 ? Math.max(...ages) : null;
    }

    // Every read started so far is in (or failed), also those another one starts.
    async settled(): Promise<void> {
        let seen = -1;
        while (seen !== this.kept.size) {
            seen = this.kept.size;
            await Promise.allSettled(Array.from(this.kept.values()).map((one) => one.value));
        }
    }
}

// `CALL_PREPARE=off` turns all of it off at once: every turn reads as before.
export function callPrepareOn(setting: string | undefined): boolean {
    return setting?.trim().toLowerCase() !== "off";
}

export function callShelfKey(params: {userId: string | null; captureId: string | null; slug: string | null; language: unknown}): string | null {
    const animal = params.captureId ?? params.slug;
    const language = typeof params.language === "string" ? params.language.slice(0, 40) : null;
    return params.userId && animal ? [params.userId, params.captureId, params.slug, language].join("|") : null;
}

export class CallShelves {
    private readonly shelves = new Map<string, {at: number; shelf: CallShelf}>();

    constructor(private readonly now: () => number = Date.now) {}

    // What is kept for this person and animal, or null.
    find(key: string | null): CallShelf | null {
        const one = key ? this.shelves.get(key) : undefined;
        return one && this.now() - one.at < CALL_SHELF_MS ? one.shelf : null;
    }

    // Keeps it for the turn that follows. Only after the sign-in was checked: a request with somebody else's id leaves nothing here.
    keep(key: string, shelf: CallShelf): void {
        if (this.shelves.get(key)?.shelf === shelf) return;
        for (const [other, one] of Array.from(this.shelves)) if (this.now() - one.at >= CALL_SHELF_MS) this.shelves.delete(other);
        if (this.shelves.size >= MOST_SHELVES) this.shelves.delete(this.shelves.keys().next().value!);
        this.shelves.set(key, {at: this.now(), shelf});
    }

    // Off, whatever is there: this person wrote to the animal instead, and that answer changes what was read.
    forget(key: string | null): void {
        if (key) this.shelves.delete(key);
    }

    // Off, once a turn was answered: only this one, never one a later request put there.
    drop(key: string | null, shelf: CallShelf | null): void {
        if (key && shelf && this.shelves.get(key)?.shelf === shelf) this.shelves.delete(key);
    }
}

/** A sign-in this process checked moments ago, for the same token word for word. A token past its own end is never taken. */
export class CallSignIns {
    private readonly known = new Map<string, {at: number; userId: string; isPro: boolean}>();

    constructor(private readonly now: () => number = Date.now) {}

    note(token: string, userId: string, isPro: boolean): void {
        for (const [other, one] of Array.from(this.known)) if (this.now() - one.at >= CALL_SHELF_MS) this.known.delete(other);
        if (this.known.size >= MOST_SHELVES) this.known.delete(this.known.keys().next().value!);
        this.known.set(token, {at: this.now(), userId, isPro});
    }

    find(token: string): {userId: string; isPro: boolean} | null {
        const one = this.known.get(token);
        if (!one || this.now() - one.at >= CALL_SHELF_MS) return null;
        const end = tokenEnd(token);
        return end !== null && end * 1000 > this.now() ? {userId: one.userId, isPro: one.isPro} : null;
    }
}

// The `exp` of a JWT, in seconds; null when it has none.
function tokenEnd(token: string): number | null {
    try {
        const part = token.split(".")[1];
        const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
        return typeof json?.exp === "number" ? json.exp : null;
    } catch {
        return null;
    }
}

/** A read by name: the one a call started while the person was talking, or one started now. Without a shelf, just the read. */
export function readFrom(shelf: CallShelf | null, name: string, load: () => PromiseLike<unknown>): Promise<unknown> {
    return shelf ? shelf.read(name, load) : Promise.resolve(load());
}

// Held on globalThis: route bundles that each load this file share them.
const held = globalThis as typeof globalThis & {askCallShelves?: {shelves: CallShelves; signIns: CallSignIns}};
const kept = held.askCallShelves ??= {shelves: new CallShelves(), signIns: new CallSignIns()};
export let callShelves = kept.shelves;
export let callSignIns = kept.signIns;

/** Test seam. */
export function forgetCallShelves(): void {
    kept.shelves = new CallShelves();
    kept.signIns = new CallSignIns();
    callShelves = kept.shelves;
    callSignIns = kept.signIns;
}
