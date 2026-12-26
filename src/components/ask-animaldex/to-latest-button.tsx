"use client";

/**
 * The round down arrow that floats over a conversation while its newest message is out of sight (the owner, 2026-12-25), as in the
 * people's messages. `useThreadToLatest` is for a thread without a composer (the gatherings); the chat with an animal keeps its own.
 */

import {useCallback, useLayoutEffect, useRef, useState, type RefObject} from "react";
import {scrollThreadToLatest, THREAD_AT_LATEST, threadPlace, type ThreadPlace} from "@/lib/chat-to-latest";

export default function ToLatestButton({label, onClick, className}: {label: string; onClick: () => void; /** Where it floats. */ className: string}) {
    return (
        <button
            type="button"
            // The message field keeps its focus: without it the field gets lower and the button moves away under the finger.
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClick}
            aria-label={label}
            data-testid="chat-to-latest"
            className={`absolute z-10 grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-[#1b1b1d] text-white shadow-[0_3px_8px_rgba(0,0,0,0.35)] transition-colors hover:bg-[#232326] ${className}`}
        >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 4v11m0 0-4.5-4.5M10 15l4.5-4.5" />
            </svg>
        </button>
    );
}

/** `content`: changes when the thread gets longer or shorter without a scroll. */
export function useThreadToLatest(scroller: RefObject<HTMLElement>, content: unknown) {
    const place = useRef<ThreadPlace>(THREAD_AT_LATEST);
    const [shows, setShows] = useState(false);
    const measure = useCallback(() => {
        if (!scroller.current) return;
        place.current = threadPlace(place.current, scroller.current);
        setShows(place.current.shows);
    }, [scroller]);
    useLayoutEffect(measure, [measure, content]);
    const toLatest = useCallback(() => {
        if (!scroller.current) return;
        place.current = {...place.current, follows: true};
        scrollThreadToLatest(scroller.current, "smooth");
    }, [scroller]);
    return {shows, measure, toLatest, follows: useCallback(() => place.current.follows, [])};
}
