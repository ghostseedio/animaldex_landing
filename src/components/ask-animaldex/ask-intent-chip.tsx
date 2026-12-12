"use client";

/**
 * Animal Bond's chip under a reply ("Rest by the den? ✓") and, after the tap,
 * what became of it (`lib/ask-animaldex/intent-chip.ts`). The chip's words are
 * the server's, in the reader's language; the line under it is ours.
 */

import {askIntentCanTap, askIntentLine, decodeAskIntentRows, type AskIntentChip, type AskIntentRow} from "@/lib/ask-animaldex/intent-chip";

/** The tap, through our own route (the reader's session). Null: it never arrived, so it can be tapped again. */
export async function putAskIntent(chip: AskIntentChip): Promise<unknown> {
    try {
        const response = await fetch("/api/ark/intent", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({capture_id: chip.captureId, intent: chip.intent, request_id: chip.requestId}),
            keepalive: true
        });
        return await response.json() as unknown;
    } catch {
        return null;
    }
}

/** How the animal's intents went, or null when that could not be read. */
export async function fetchAskIntentRows(captureId: string): Promise<AskIntentRow[] | null> {
    try {
        const response = await fetch(`/api/ark/intent?capture_id=${encodeURIComponent(captureId)}`, {cache: "no-store"});
        const body = await response.json() as {ok?: unknown};
        return response.ok && body.ok === true ? decodeAskIntentRows(body) : null;
    } catch {
        return null;
    }
}

const MARKS: Record<AskIntentChip["status"], string> = {
    offered: "✓",
    sending: "…",
    pending: "◷",
    refused: "–",
    followed: "✓",
    declined: "–",
    missed: "–",
    expired: ""
};

export function AskIntentChipView({chip, locale, onTap}: {chip: AskIntentChip; locale: string; onTap: () => void}) {
    const canTap = askIntentCanTap(chip);
    const line = askIntentLine(chip, locale);
    return (
        <div className="flex max-w-full flex-col items-start gap-0.5" data-testid="chat-intent" data-status={chip.status}>
            <button
                type="button"
                onClick={onTap}
                disabled={!canTap}
                className="group/intent -my-1.5 inline-flex min-h-[44px] max-w-full items-center rounded-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
                data-testid="chat-intent-chip"
                data-intent={chip.intent}
            >
                <span className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold leading-[18px] transition-colors ${canTap
                    ? "border-primary-300/40 bg-primary-400/[0.08] text-primary-200 group-hover/intent:border-primary-300/65 group-hover/intent:bg-primary-400/[0.14]"
                    : "border-primary-300/20 bg-primary-400/[0.03] text-ink-300"}`}>
                    <span className="min-w-0 break-words">{chip.label}</span>
                    <span aria-hidden="true">{chip.status === "refused" && canTap ? "↻" : MARKS[chip.status]}</span>
                </span>
            </button>
            {line ? <p className="text-[11px] leading-4 text-ink-300" role="status" data-testid="chat-intent-status">{line}</p> : null}
        </div>
    );
}
