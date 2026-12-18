"use client";

import {useCallback, useEffect, useMemo, useSyncExternalStore} from "react";
import {arkLivesStore} from "@/components/ark/ark-life-tag";
import type {ArkCaptureLifeStatus} from "@/lib/ark-capture-lives";

const NONE = () => undefined;

/**
 * Many cards' Ark life statuses at once, from the page's one lives store (a list that sorts by "gone", the chat side
 * menu, 2026-12-18). Asks for each once (the store batches and keeps them a few minutes); a card with no answer yet, or
 * the server with no such read, is `undefined`: the list treats it as still here. Re-reads only when a status changes.
 */
export function useArkLifeStatuses(captureIds: ReadonlyArray<string | null | undefined>): (captureId: string | null | undefined) => ArkCaptureLifeStatus | null | undefined {
    const store = arkLivesStore();
    const ids = useMemo(() => captureIds.filter((id): id is string => Boolean(id)).map((id) => id.toLowerCase()), [captureIds]);
    const idsKey = ids.join(",");
    useEffect(() => {
        for (const id of ids) store?.request(id);
        // `idsKey` stands for `ids`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [store, idsKey]);
    const subscribe = useCallback((listener: () => void) => store?.subscribe(listener) ?? NONE, [store]);
    const snapshot = useSyncExternalStore(
        subscribe,
        () => ids.map((id) => store?.get(id)?.status ?? "?").join(","),
        () => ""
    );
    return useMemo(() => {
        const known = new Map<string, ArkCaptureLifeStatus | null | undefined>();
        const parts = snapshot.split(",");
        ids.forEach((id, index) => {
            const part = parts[index];
            known.set(id, part === undefined || part === "?" || part === "" ? undefined : part as ArkCaptureLifeStatus);
        });
        return (captureId: string | null | undefined) => (captureId ? known.get(captureId.toLowerCase()) : undefined);
        // `snapshot` stands for the store's answers.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [snapshot, idsKey]);
}
