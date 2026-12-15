"use client";

/**
 * ARK-SNAPS v2, optional: when the owner's own card chat opens, ask the server for a fresh still of the card's animal
 * (`ark_snap_request_v1(p_capture)`), so one may already be there by the first hello. Fire-and-forget: nothing is drawn
 * from the answer (the chat function asks for a fresh still on its own on every owner turn), a failure is silent, and
 * the gate is the server's: its `off` (the switch is off and this person is not a tester) or a missing function stops
 * every further ask for the rest of the page (`createArkSnapRequester`).
 */

import {useEffect} from "react";
import {ARK_SNAP_REQUEST_RPC, createArkSnapRequester} from "@/lib/ark-snap";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

const requester = createArkSnapRequester(async (captureId) => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return {data: null, error: new Error("no client")};
    const {data, error} = await supabase.rpc(ARK_SNAP_REQUEST_RPC, {p_capture: captureId});
    return {data, error};
});

/**
 * Once per chat open for this card (a repeat inside 30 s is the same open). `captureId` is null for a chat that is not the
 * signed-in owner's own card chat, or whose animal is not alive on the Ark: then nothing is asked.
 */
export function useArkSnapRequestOnOpen(captureId: string | null): void {
    useEffect(() => {
        if (captureId) void requester.request(captureId);
    }, [captureId]);
}
