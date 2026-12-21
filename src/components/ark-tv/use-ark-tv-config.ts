"use client";

import {useCallback, useEffect, useState} from "react";
import {onIdle} from "@/lib/on-idle";
import {ARK_TV_MEMO_MS, type ArkTvConfig} from "@/lib/ark-tv";

/**
 * Ark TV's source for this reader, read from `/api/ark/tv` (which asks the database's `ark_tv_config_v1()` as that person) and
 * kept for five minutes per tab. `state` is "loading" until the first answer, "ready" with `config` null for "no Ark TV" (off, not
 * for this account, or not there yet: the entries then draw nothing) and "error" when our own endpoint could not be reached (the
 * entries hide; the player offers Try again). The entries ask once the browser is idle (`idle`), so the Talk page and the Ark's
 * first paint never wait on it; the player asks at once.
 */

type Answer = {config: ArkTvConfig | null};

let memo: {at: number; answer: Answer} | null = null;
let inflight: Promise<Answer> | null = null;

function fresh(): Answer | null {
    return memo && Date.now() - memo.at < ARK_TV_MEMO_MS ? memo.answer : null;
}

function readConfig(): Promise<Answer> {
    const kept = fresh();
    if (kept) return Promise.resolve(kept);
    inflight ??= fetch("/api/ark/tv", {headers: {Accept: "application/json"}})
        .then(async (response) => {
            if (!response.ok) throw new Error(`ark tv ${response.status}`);
            const body = (await response.json()) as {config?: ArkTvConfig | null};
            // The endpoint decoded it already; a body that is not a config with a kind and an https url is "no Ark TV".
            const config = body.config && typeof body.config.url === "string" && body.config.url.startsWith("https://") && body.config.kind ? body.config : null;
            const answer = {config};
            memo = {at: Date.now(), answer};
            return answer;
        })
        .finally(() => {
            inflight = null;
        });
    return inflight;
}

export type ArkTvConfigState = {state: "loading" | "ready" | "error"; config: ArkTvConfig | null; reload: () => void};

export function useArkTvConfig(options: {idle?: boolean} = {}): ArkTvConfigState {
    const idle = options.idle === true;
    const [attempt, setAttempt] = useState(0);
    const [answer, setAnswer] = useState<{state: "loading" | "ready" | "error"; config: ArkTvConfig | null}>(() => {
        const kept = fresh();
        return kept ? {state: "ready", config: kept.config} : {state: "loading", config: null};
    });
    useEffect(() => {
        let live = true;
        const run = () => {
            void readConfig()
                .then((result) => live && setAnswer({state: "ready", config: result.config}))
                .catch(() => live && setAnswer({state: "error", config: null}));
        };
        const cancel = idle && !fresh() ? onIdle(run, 1200) : (run(), () => undefined);
        return () => {
            live = false;
            cancel();
        };
    }, [attempt, idle]);
    const reload = useCallback(() => {
        memo = null;
        setAnswer({state: "loading", config: null});
        setAttempt((count) => count + 1);
    }, []);
    return {state: answer.state, config: answer.config, reload};
}
