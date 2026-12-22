"use client";

/**
 * A chat's end of the Ark focus panel's buttons (`lib/ark-focus.ts`; iOS `ArkFocusActions`): "Give an order", an order idea ("Try asking") and a
 * danger's or a radar dot's "Run away" ask the chat of that card to do something, and nothing is sent without a tap. The owner's own chat calls this once
 * with its card and what each request does here (open its message bar for an order; put an idea's words in the bar or send them as the person's own message
 * through the normal Orders flow; put the @mention in the bar). A chat answers only for its own card; while none is listening the panel draws no order
 * buttons at all (nothing that cannot work).
 *
 *     useArkChatRequests(ownerChat ? lifeCaptureId : null, {
 *         order: () => composerRef.current?.focus(),
 *         talk: () => composerRef.current?.focus(),
 *         idea: (text) => { setComposer(text); composerRef.current?.focus(); },
 *         send: (text) => submit(text, "chip"),
 *         mention: attachAroundMention
 *     });
 */

import {useEffect, useRef} from "react";
import type {ArkAroundMentionRequest} from "@/lib/ark-around-me";
import {onArkChatRequest} from "@/lib/ark-focus";

export type ArkChatRequestHandlers = {
    /** "Give an order": open the message bar for one. */
    order?: () => void;
    /** "Practise it": bring the chat forward (focus its message bar). */
    talk?: () => void;
    /** An order idea's words ("go to the water"). */
    idea?: (text: string) => void;
    /** SURVIVAL-ODDS: "Do a Trial": send these words as the person's own message (the normal Orders flow). */
    send?: (text: string) => void;
    /** A dot's or a danger's "Make friends" / "Run away". */
    mention?: (request: ArkAroundMentionRequest) => void;
};

export function useArkChatRequests(captureId: string | null | undefined, handlers: ArkChatRequestHandlers): void {
    const latest = useRef(handlers);
    latest.current = handlers;
    useEffect(() => {
        if (!captureId) return undefined;
        const mine = captureId.toLowerCase();
        return onArkChatRequest((request) => {
            if (request.captureId.toLowerCase() !== mine) return false;
            const now = latest.current;
            if (request.kind === "order") {
                if (!now.order) return false;
                now.order();
                return true;
            }
            if (request.kind === "talk") {
                if (!now.talk) return false;
                now.talk();
                return true;
            }
            if (request.kind === "idea") {
                if (!now.idea) return false;
                now.idea(request.text);
                return true;
            }
            if (request.kind === "send") {
                if (!now.send) return false;
                now.send(request.text);
                return true;
            }
            if (!now.mention) return false;
            now.mention(request.mention);
            return true;
        });
    }, [captureId]);
}
