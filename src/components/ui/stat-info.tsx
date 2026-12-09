"use client";

import {useCallback, useEffect, useId, useRef, useState} from "react";

const PANEL_MAX = 320;
const EDGE = 12;

/**
 * The ⓘ beside a stats block's title (3.4 round 3, R13): a tap opens one or two plain lines saying what the number
 * counts and how it is worked out (`lib/profile-stats-info.ts`), a square panel under the icon; a tap elsewhere,
 * Escape or the icon again closes it. Fixed to the viewport (clamped to its edges), so it never widens a block.
 */
export default function StatInfo({lines, label, className = ""}: {lines: readonly string[]; label: string; className?: string}) {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<{top: number; left: number; width: number} | null>(null);
    const wrap = useRef<HTMLSpanElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const id = useId();

    const measure = useCallback(() => {
        const rect = button.current?.getBoundingClientRect();
        if (!rect) return;
        const viewport = window.innerWidth;
        const width = Math.min(PANEL_MAX, viewport - EDGE * 2);
        const left = Math.max(EDGE, Math.min(rect.left - 8, viewport - width - EDGE));
        setPlace({top: rect.bottom + 6, left, width});
    }, []);

    useEffect(() => {
        if (!open) return;
        measure();
        const away = (event: PointerEvent) => {
            if (!wrap.current?.contains(event.target as Node)) setOpen(false);
        };
        const key = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", away);
        document.addEventListener("keydown", key);
        window.addEventListener("scroll", measure, {passive: true});
        window.addEventListener("resize", measure);
        return () => {
            document.removeEventListener("pointerdown", away);
            document.removeEventListener("keydown", key);
            window.removeEventListener("scroll", measure);
            window.removeEventListener("resize", measure);
        };
    }, [open, measure]);

    const shown = lines.filter((line) => line.trim());
    if (!shown.length) return null;
    return (
        <span ref={wrap} className={`inline-flex align-middle normal-case tracking-normal ${className}`}>
            <button
                ref={button}
                type="button"
                aria-label={label}
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={(event) => {
                    event.stopPropagation();
                    setOpen((value) => !value);
                }}
                className={`-my-1 inline-flex h-6 w-6 shrink-0 items-center justify-center transition-colors hover:text-white ${open ? "text-white" : "text-white/45"}`}
                data-testid="stat-info"
            >
                <svg viewBox="0 0 16 16" className="h-[14px] w-[14px]" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.75" stroke="currentColor" strokeWidth="1.3" />
                    <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
                </svg>
            </button>
            {open && place ? (
                <span
                    id={id}
                    role="note"
                    className="fixed z-[70] block border border-white/12 bg-[#141414] px-3.5 py-3 text-left text-[12px] font-medium leading-[18px] text-white/80 shadow-2xl"
                    style={{top: place.top, left: place.left, width: place.width}}
                    data-testid="stat-info-panel"
                >
                    {shown.map((line, index) => (
                        <span key={index} className={`block ${index > 0 ? "mt-1.5" : ""}`}>{line}</span>
                    ))}
                </span>
            ) : null}
        </span>
    );
}
