"use client";

/**
 * The one frame an Ark animal's chat is drawn in (owner 2026-12-15: ONE chat presentation on /ark, never a chat on the
 * left that reloads the world). On a wide window it is a right-hand dock the reader can widen or narrow (kept in this
 * browser) and the Ark's frame narrows by the same width, so the animal stays in view while it talks; on a narrow one
 * (a phone) the same element covers the screen. It is always the same element in the same place, only its classes and
 * its dock handle differ, so a window resize never remounts the chat inside it. Nothing here reaches the Ark's scene.
 */

import {useEffect, useRef, useState} from "react";
import {ARK_TALK_DOCK_VAR, ARK_TALK_DOCK_WIDTH, clampArkTalkDockWidth, type ArkTalkPresentation} from "@/lib/ark-talk-layout";

export default function ArkTalkPanel({children, label, presentation, collapsed = false}: {children: React.ReactNode; label: string; presentation: ArkTalkPresentation; collapsed?: boolean}) {
    const docked = presentation === "dock";
    // SPEECH-BUBBLES (owner 2026-12-19): hidden, the chat stays mounted (its reply goes on, now over the animal's head) but
    // steps aside: out of sight, out of the tab order, and the Ark takes the whole width back.
    const aside = useRef<HTMLElement | null>(null);
    useEffect(() => {
        const node = aside.current;
        if (!node) return;
        if (collapsed) node.setAttribute("inert", "");
        else node.removeAttribute("inert");
    }, [collapsed]);
    const [width, setWidth] = useState<number>(ARK_TALK_DOCK_WIDTH.initial);
    const widthRef = useRef(width);
    widthRef.current = width;
    useEffect(() => {
        try {
            const kept = Number(window.localStorage.getItem(ARK_TALK_DOCK_WIDTH.key));
            if (kept) setWidth(clampArkTalkDockWidth(kept));
        } catch {
            // The default width.
        }
    }, []);
    // The Ark's world makes room, so the animal and its card are not under the dock (ark-view's frame reads this).
    useEffect(() => {
        if (!docked || collapsed) return;
        document.documentElement.style.setProperty(ARK_TALK_DOCK_VAR, `min(${width}px, 92vw)`);
        return () => {
            document.documentElement.style.removeProperty(ARK_TALK_DOCK_VAR);
        };
    }, [docked, width, collapsed]);
    const keep = () => {
        try {
            window.localStorage.setItem(ARK_TALK_DOCK_WIDTH.key, String(widthRef.current));
        } catch {
            // For this page only.
        }
    };
    return (
        <aside
            ref={aside}
            role={docked ? "complementary" : "dialog"}
            aria-modal={docked || collapsed ? undefined : true}
            aria-hidden={collapsed || undefined}
            aria-label={label}
            style={docked ? {width} : undefined}
            className={`${docked
                ? "fixed inset-y-0 right-0 z-[61] flex max-w-[92vw] flex-col border-l border-white/12 bg-canvas-950 shadow-[-12px_0_40px_rgba(0,0,0,0.45)]"
                : "fixed inset-0 z-[70] flex h-[100dvh] flex-col bg-canvas-950"} transition-[transform,opacity,visibility] duration-300 ease-out motion-reduce:transition-none ${collapsed
                ? `pointer-events-none invisible ${docked ? "translate-x-full" : "translate-y-6 opacity-0"}`
                : "visible"}`}
            data-testid="ark-talk-panel"
            data-presentation={presentation}
            data-collapsed={collapsed ? "" : undefined}
        >
            {docked ? (
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={label}
                    aria-valuenow={width}
                    aria-valuemin={ARK_TALK_DOCK_WIDTH.min}
                    aria-valuemax={ARK_TALK_DOCK_WIDTH.max}
                    tabIndex={0}
                    className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none hover:bg-primary-400/40 focus-visible:bg-primary-400/60"
                    onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
                    onPointerMove={(event) => {
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) setWidth(clampArkTalkDockWidth(window.innerWidth - event.clientX));
                    }}
                    onPointerUp={keep}
                    onKeyDown={(event) => {
                        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                        event.preventDefault();
                        setWidth((current) => clampArkTalkDockWidth(current + (event.key === "ArrowLeft" ? 24 : -24)));
                        requestAnimationFrame(keep);
                    }}
                />
            ) : null}
            {children}
        </aside>
    );
}
