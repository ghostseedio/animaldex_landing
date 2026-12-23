"use client";

import {useEffect, useMemo, useSyncExternalStore} from "react";
import {useSurvivalOn} from "@/components/survival/survival-config";
import {createArkBatchStore, type ArkBatchStore} from "@/lib/ark-capture-lives";
import {decodeArkCapturePlaces, withoutZooUpkeep, type ArkCapturePlace} from "@/lib/ark-capture-place";

/**
 * S7's place for the cards on screen (`ark_capture_place_v1` through `/api/app/ark/place`), batched and kept for a few
 * minutes like the lives (C34-UPKEEPUI): the reveal, the card and the chat header say where the animal lives and what it
 * costs; the My animals tiles say "Alive · Zoo". Nothing (null) while the read is missing, signed out, or the card has no place.
 */

async function fetchBatch(ids: string[]): Promise<Record<string, ArkCapturePlace> | null> {
    try {
        const response = await fetch(`/api/app/ark/place?captures=${ids.map(encodeURIComponent).join(",")}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) return null;
        const body = await response.json() as {available?: boolean; places?: unknown};
        if (body.available === false) return {};
        const rows = body.places && typeof body.places === "object" ? Object.values(body.places as Record<string, unknown>) : [];
        return decodeArkCapturePlaces(rows, ids);
    } catch {
        return null;
    }
}

let shared: ArkBatchStore<ArkCapturePlace> | null = null;

/** The page's one store of places. */
export function arkPlacesStore(): ArkBatchStore<ArkCapturePlace> | null {
    if (typeof window === "undefined") return null;
    shared ??= createArkBatchStore<ArkCapturePlace>({fetchBatch});
    return shared;
}

/** A card's place: undefined while asking, null for none. Asks only while `captureId` is given (a living animal). */
export function useArkCapturePlace(captureId: string | null | undefined, store?: ArkBatchStore<ArkCapturePlace> | null): ArkCapturePlace | null | undefined {
    const active = store ?? arkPlacesStore();
    useEffect(() => {
        if (captureId) active?.request(captureId);
    }, [active, captureId]);
    const place = useSyncExternalStore(
        (listener) => active?.subscribe(listener) ?? (() => undefined),
        () => (captureId ? active?.get(captureId) : null),
        () => undefined
    );
    return useZooPlace(place);
}

/** A place as the reader should see it: with `survival_economy` on, nothing about zoo upkeep. */
export function useZooPlace(place: ArkCapturePlace | null | undefined): ArkCapturePlace | null | undefined {
    const economy = useSurvivalOn(Boolean(place), "economy");
    return useMemo(() => (economy ? withoutZooUpkeep(place) : place), [economy, place]);
}
