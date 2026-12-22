"use client";

/**
 * The photo, view or film the animal sends on a call (SNAP-FIX 2026-12-19, iOS `ArkSnapCallMedia`): it slides in at the top right
 * over the call, a small glass card the reply's block draws into (a tap opens it full screen, as in the chat; a film plays silent
 * there, the call keeps the sound); the cross puts it away. It lands in the chat too, with the reply. Nothing is drawn without
 * the chat's block context (a call from a surface that draws no pictures).
 */

import {useEffect, useState} from "react";
import {AnimalChatBlockContext, AnimalChatSnapBlock, type AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import type {AskSnapSpec} from "@/lib/ask-animaldex/visuals";

/** The card's picture width (iOS: 168). */
export const CALL_SNAP_WIDTH = 168;

function mediaKey(spec: AskSnapSpec): string {
    return spec.snap ? `snap-${spec.snap}` : `request-${spec.request ?? ""}`;
}

export default function CallSnapMedia({spec, context, closeLabel, onClose}: {
    spec: AskSnapSpec | null;
    context: AnimalChatBlockContextValue | null;
    closeLabel: string;
    onClose: () => void;
}) {
    const [entered, setEntered] = useState(false);
    const key = spec ? mediaKey(spec) : null;
    // A new picture slides in again: it starts off to the right and comes to rest.
    useEffect(() => {
        setEntered(false);
        if (!key) return undefined;
        const frame = requestAnimationFrame(() => setEntered(true));
        return () => cancelAnimationFrame(frame);
    }, [key]);
    if (!spec || !context) return null;
    return (
        <div
            className="pointer-events-none absolute right-3.5 z-[2] flex w-[190px] max-w-[calc(100%-28px)] flex-col items-end gap-1.5"
            style={{top: "calc(env(safe-area-inset-top) + 64px)"}}
            data-testid="call-snap"
        >
            <div
                className={`pointer-events-auto flex flex-col items-end gap-1.5 transition-[opacity,transform] duration-[450ms] ease-out motion-reduce:transition-none ${entered ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"}`}
            >
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={closeLabel}
                    title={closeLabel}
                    className="grid h-7 w-7 place-items-center rounded-full border border-white/15 bg-black/45 text-white/90 backdrop-blur-md transition-colors hover:bg-black/60"
                    data-testid="call-snap-close"
                >
                    <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
                <div className="w-full border border-white/10 bg-black/55 p-2 shadow-[0_8px_18px_rgba(0,0,0,0.35)] backdrop-blur-md" style={{borderRadius: "var(--r-inline)"}}>
                    <AnimalChatBlockContext.Provider value={context}>
                        <AnimalChatSnapBlock key={mediaKey(spec)} spec={spec} compactWidth={CALL_SNAP_WIDTH} soundAllowed={false} />
                    </AnimalChatBlockContext.Provider>
                </div>
            </div>
        </div>
    );
}
