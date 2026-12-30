"use client";

import {useId} from "react";

/**
 * The ⓘ beside a stats block's title (3.4 round 3, R13): a tap opens one or two plain lines saying what the number
 * counts and how it is worked out (`lib/profile-stats-info.ts`). The panel is the browser's own popover: the browser
 * keeps it by its button and on the screen, and closes it on Escape or a tap elsewhere.
 */
export default function StatInfo({lines, label, className = ""}: {lines: readonly string[]; label: string; className?: string}) {
    const id = `info${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const shown = lines.filter((line) => line.trim());
    if (!shown.length) return null;
    return (
        <span className={`pop-box inline-flex align-middle ${className}`}>
            <button
                type="button"
                aria-label={label}
                popovertarget={id}
                // (The block around it may be a link or a fold-out of its own.)
                onClick={(event) => event.stopPropagation()}
                className="-my-1 inline-flex h-6 w-6 shrink-0 items-center justify-center text-white/55 transition-colors hover:text-white"
                data-testid="stat-info"
            >
                <svg viewBox="0 0 16 16" className="h-[14px] w-[14px]" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.75" stroke="currentColor" strokeWidth="1.3" />
                    <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
                </svg>
            </button>
            <span id={id} popover="auto" role="note" className="pop pop-center pop-start pop-note" data-testid="stat-info-panel">
                {shown.map((line, index) => <span key={index} className={`block ${index > 0 ? "mt-1.5" : ""}`}>{line}</span>)}
            </span>
        </span>
    );
}
