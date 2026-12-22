"use client";

/**
 * ANIMAL-POST in the browser (`/api/ask/animal-post`; the contract is `animal-post/CONTRACT.md`): the person's switches, the friends
 * their animal could write to, what each carried message is, and the sends. Anything the server answers "off" (or not at all) leaves
 * `null` here: the chat then draws nothing of the feature.
 */

import {useCallback, useEffect, useState, useSyncExternalStore} from "react";
import {
    ANIMAL_POST_META_MAX,
    decodeAnimalPostDirect,
    decodeAnimalPostFriends,
    decodeAnimalPostMeta,
    decodeAnimalPostSend,
    decodeAnimalPostSettings,
    isAnimalPostId,
    type AnimalPostDirectOutcome,
    type AnimalPostFriends,
    type AnimalPostMeta,
    type AnimalPostSendResult,
    type AnimalPostSettings
} from "@/lib/ark-animal-post";

const ROUTE = "/api/ask/animal-post";

async function readJson(url: string): Promise<unknown> {
    try {
        const response = await fetch(url, {credentials: "same-origin", cache: "no-store", headers: {Accept: "application/json"}});
        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
}

async function postJson(body: Record<string, unknown>): Promise<unknown> {
    try {
        const response = await fetch(ROUTE, {
            method: "POST",
            credentials: "same-origin",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(body)
        });
        return await response.json().catch(() => null);
    } catch {
        return null;
    }
}

// MARK: Settings

export async function readAnimalPostSettings(): Promise<AnimalPostSettings | null> {
    return decodeAnimalPostSettings(await readJson(`${ROUTE}?view=settings`));
}

/** One switch (or more) changed; the settings as the server now holds them, null when it is off or did not answer. */
export async function setAnimalPostSettings(change: {enabled?: boolean; directOk?: boolean; interests?: boolean}): Promise<AnimalPostSettings | null> {
    return decodeAnimalPostSettings(await postJson({action: "set", ...change}));
}

/** The person's switches for the Settings rows: null until read, and null for good where the feature is not theirs. */
export function useAnimalPostSettings(): {settings: AnimalPostSettings | null; loaded: boolean; change: (change: {enabled?: boolean; directOk?: boolean; interests?: boolean}) => Promise<boolean>} {
    const [state, setState] = useState<{settings: AnimalPostSettings | null; loaded: boolean}>({settings: null, loaded: false});
    useEffect(() => {
        let cancelled = false;
        void readAnimalPostSettings().then((settings) => {
            if (!cancelled) setState({settings, loaded: true});
        });
        return () => {
            cancelled = true;
        };
    }, []);
    const change = useCallback(async (next: {enabled?: boolean; directOk?: boolean; interests?: boolean}) => {
        const settings = await setAnimalPostSettings(next);
        if (!settings) return false;
        setState({settings, loaded: true});
        return true;
    }, []);
    return {...state, change};
}

// MARK: Friends

/**
 * Who the person's own animal could carry a note to now (`friends_v1`), read once when its chat opens. `friends` is null unless the
 * server said `ok` (so no entry is drawn); `setSettings` keeps the switches shown in the sheet true after one is turned on there.
 */
export function useAnimalPostFriends(captureId: string | null): {
    friends: AnimalPostFriends | null;
    setSettings: (settings: AnimalPostSettings) => void;
    /** A note went to this friend: they wait now (until read), and today's count is one up. */
    noteSent: (animalId: string) => void;
    reload: () => void;
} {
    const [friends, setFriends] = useState<AnimalPostFriends | null>(null);
    const [version, setVersion] = useState(0);
    useEffect(() => {
        setFriends(null);
        if (!captureId || !isAnimalPostId(captureId)) return undefined;
        let cancelled = false;
        void readJson(`${ROUTE}?view=friends&capture=${encodeURIComponent(captureId)}`).then((raw) => {
            if (!cancelled) setFriends(decodeAnimalPostFriends(raw));
        });
        return () => {
            cancelled = true;
        };
    }, [captureId, version]);
    const setSettings = useCallback((settings: AnimalPostSettings) => setFriends((current) => (current ? {...current, settings} : current)), []);
    const noteSent = useCallback((animalId: string) => setFriends((current) => (current ? {
        ...current,
        settings: {...current.settings, sentToday: current.settings.sentToday + 1},
        friends: current.friends.map((friend) => (friend.animalId === animalId ? {...friend, waiting: true} : friend))
    } : current)), []);
    const reload = useCallback(() => setVersion((value) => value + 1), []);
    return {friends, setSettings, noteSent, reload};
}

// MARK: Carried messages

const known = new Map<string, AnimalPostMeta | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;

function changed() {
    version += 1;
    listeners.forEach((listener) => listener());
}

async function flush() {
    timer = null;
    const ids = Array.from(pending).slice(0, ANIMAL_POST_META_MAX);
    for (const id of ids) pending.delete(id);
    if (!ids.length) return;
    let meta: Record<string, AnimalPostMeta> = {};
    try {
        const response = await fetch(`${ROUTE}?view=meta&messages=${ids.join(",")}`, {credentials: "same-origin", cache: "no-store"});
        if (response.ok) meta = decodeAnimalPostMeta(await response.json());
    } catch {
        meta = {};
    }
    for (const id of ids) known.set(id, meta[id] ?? null);
    changed();
    if (pending.size) timer = setTimeout(() => void flush(), 120);
}

function request(id: string) {
    if (known.has(id) || pending.has(id)) return;
    pending.add(id);
    timer ??= setTimeout(() => void flush(), 120);
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** A carried message's meta: undefined while asking, null when there is none (not theirs, or the feature is off). */
export function useAnimalPostMeta(messageId: string | null | undefined): AnimalPostMeta | null | undefined {
    const id = isAnimalPostId(messageId) ? messageId.toLowerCase() : null;
    useEffect(() => {
        if (id) request(id);
    }, [id]);
    return useSyncExternalStore(subscribe, () => (id ? known.get(id) : null), () => undefined);
}

/**
 * The carried messages on screen, asked together; the ids of those the person reported (their rows are drawn no more).
 * `ids` are the animal-message ids of the thread's `ark_post` messages.
 */
export function useAnimalPostHidden(ids: readonly string[]): ReadonlySet<string> {
    const key = ids.join(",");
    useEffect(() => {
        for (const id of key ? key.split(",") : []) if (isAnimalPostId(id)) request(id.toLowerCase());
    }, [key]);
    const seen = useSyncExternalStore(subscribe, () => version, () => 0);
    const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
    useEffect(() => {
        const next = new Set<string>();
        for (const id of key ? key.split(",") : []) if (known.get(id.toLowerCase())?.reported) next.add(id);
        setHidden((current) => (current.size === next.size && Array.from(next).every((id) => current.has(id)) ? current : next));
    }, [key, seen]);
    return hidden;
}

/** The person reported it: its meta says so for the page, and nothing under it is drawn. */
export function noteAnimalPostReported(messageId: string) {
    const id = messageId.toLowerCase();
    const meta = known.get(id);
    if (meta) known.set(id, {...meta, reported: true, canReply: false, direct: "off"});
    else known.set(id, null);
    changed();
}

/** The first-time question was answered: every carried message's "Reply yourself" follows it. */
export function noteAnimalPostDirectAnswered(allowed: boolean) {
    for (const [id, meta] of known) {
        if (meta && (meta.direct === "ask" || meta.direct === "mine_off")) known.set(id, {...meta, direct: allowed ? "open" : "mine_off"});
    }
    changed();
}

// MARK: Actions

export async function sendAnimalPost(args: {captureId: string; note: string} & ({toAnimalId: string; replyTo?: undefined} | {replyTo: string; toAnimalId?: undefined})): Promise<AnimalPostSendResult> {
    const raw = await postJson({action: "send", ...args});
    if (raw === null) return {ok: false, code: "failed", refusal: null};
    return decodeAnimalPostSend(raw);
}

export async function directAnimalPost(messageId: string): Promise<AnimalPostDirectOutcome> {
    return decodeAnimalPostDirect(await postJson({action: "direct", messageId}));
}

/** `{ok}` when it was reported (and, with `block`, the person blocked). */
export async function reportAnimalPost(messageId: string, block: boolean): Promise<boolean> {
    const raw = await postJson({action: "report", messageId, reason: "reported", block});
    return Boolean(raw && typeof raw === "object" && (raw as {ok?: unknown}).ok === true);
}
