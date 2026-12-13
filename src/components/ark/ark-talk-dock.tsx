"use client";

/**
 * The visitor chat beside the 3D Ark on a wide window: a right-hand dock the
 * reader can widen or narrow (kept in this browser), so the animal stays in
 * view while it talks.
 */

import {useEffect, useRef, useState} from "react";

const WIDTH_KEY = "animaldex:ark-talk-width";
const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 340;
const MAX_WIDTH = 640;

const clamp = (width: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));

export default function ArkTalkDock({children, label}: {children: React.ReactNode; label: string}) {
    const [width, setWidth] = useState(DEFAULT_WIDTH);
    const widthRef = useRef(width);
    widthRef.current = width;
    useEffect(() => {
        try {
            const kept = Number(window.localStorage.getItem(WIDTH_KEY));
            if (kept) setWidth(clamp(kept));
        } catch {
            // The default width.
        }
    }, []);
    const keep = () => {
        try {
            window.localStorage.setItem(WIDTH_KEY, String(widthRef.current));
        } catch {
            // For this page only.
        }
    };
    return (
        <aside role="complementary" aria-label={label} style={{width}} className="fixed inset-y-0 right-0 z-[61] flex max-w-[92vw] flex-col border-l border-white/12 bg-canvas-950 shadow-[-12px_0_40px_rgba(0,0,0,0.45)]" data-testid="ark-talk-dock">
            <div
                role="separator"
                aria-orientation="vertical"
                aria-label={label}
                aria-valuenow={width}
                aria-valuemin={MIN_WIDTH}
                aria-valuemax={MAX_WIDTH}
                tabIndex={0}
                className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none hover:bg-primary-400/40 focus-visible:bg-primary-400/60"
                onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) setWidth(clamp(window.innerWidth - event.clientX));
                }}
                onPointerUp={keep}
                onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    setWidth((current) => clamp(current + (event.key === "ArrowLeft" ? 24 : -24)));
                    requestAnimationFrame(keep);
                }}
            />
            {children}
        </aside>
    );
}
