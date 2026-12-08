/**
 * 3.4 Companions S4 on the web's own chat route (`/api/ask/stream`, which answers with its own models and so never
 * passes the apps' edge functions): a user turn on a card whose animal is gone in the Ark is refused with HTTP 409
 * `{code: "animal_gone"}`, before any allowance or Credit is taken. Greetings are exempt (and the farewell is the
 * server's own message, never a turn).
 *
 * Behind the switch `ark_chat_death_lock` (the public `voyage_config` key, true = on; absent or anything else: off, so
 * old clients behave as today until it is flipped with the clients). Its read is kept a minute per server. The
 * animal's state is S1 (`ark_capture_lives_v1`, as the reader: only their own card can say gone). Any error, or a
 * server without S1: not gone (the turn goes on as today).
 */

import {decodeArkCaptureLives, isArkLifeId} from "@/lib/ark-capture-lives";

export const ARK_CHAT_DEATH_LOCK_KEY = "ark_chat_death_lock";
export const ARK_CHAT_DEATH_LOCK_TTL_MS = 60_000;

type ConfigReader = {
    from: (table: "voyage_config") => {
        select: (columns: "value") => {
            eq: (column: "key", value: string) => {maybeSingle: () => PromiseLike<{data: {value: unknown} | null; error: unknown}>};
        };
    };
};

type LivesReader = {
    rpc: (fn: "ark_capture_lives_v1", args: {p_capture_ids: string[]}) => PromiseLike<{data: unknown; error: unknown}>;
};

let kept: {at: number; on: boolean} | null = null;

/** Whether the lock is on: `ARK_CHAT_DEATH_LOCK=1` in the server's environment, else the key, read at most once a minute. */
export async function readArkChatDeathLock(service: ConfigReader | null, now = Date.now(), env: Record<string, string | undefined> = process.env): Promise<boolean> {
    if (env.ARK_CHAT_DEATH_LOCK === "1") return true;
    if (kept && now - kept.at < ARK_CHAT_DEATH_LOCK_TTL_MS) return kept.on;
    let on = false;
    try {
        const read = service ? await service.from("voyage_config").select("value").eq("key", ARK_CHAT_DEATH_LOCK_KEY).maybeSingle() : null;
        on = Boolean(read && !read.error && read.data?.value === true);
    } catch {
        on = false;
    }
    kept = {at: now, on};
    return on;
}

/** Tests: forget the kept read. */
export function forgetArkChatDeathLock(): void {
    kept = null;
}

/** Whether this turn is refused: a turn (not a greeting) on the reader's own card whose animal is gone. */
export async function arkTurnRefused(input: {
    isGreeting: boolean;
    captureId: string | null | undefined;
    reader: LivesReader | null;
    lockOn: () => Promise<boolean>;
}): Promise<boolean> {
    if (input.isGreeting || !input.reader) return false;
    const captureId = typeof input.captureId === "string" ? input.captureId.toLowerCase() : "";
    if (!isArkLifeId(captureId)) return false;
    if (!(await input.lockOn().catch(() => false))) return false;
    try {
        const {data, error} = await input.reader.rpc("ark_capture_lives_v1", {p_capture_ids: [captureId]});
        if (error) return false;
        return decodeArkCaptureLives(data, [captureId])[captureId]?.status === "gone";
    } catch {
        return false;
    }
}
