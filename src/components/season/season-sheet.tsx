"use client";

import {useEffect, useRef, type KeyboardEvent, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {FOCUS, TYPE} from "@/components/season/season-parts";

const ICONS = {
    close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
    back: "m14.5 5.5-6.5 6.5 6.5 6.5",
    help: "M8.6 9.2a3.4 3.4 0 1 1 5.2 2.9c-1.2.8-1.8 1.4-1.8 2.8M12 18.6v.1",
    share: "M12 15V3.5M7.8 7.4 12 3.2l4.2 4.2M8 10.5H5.5V20h13v-9.5H16"
} as const;

/** The round buttons at the upper edge of a screen or a sheet. */
export function BarButton({icon, label, onTap, isBusy = false, testId}: {icon: keyof typeof ICONS; label: string; onTap: () => void; isBusy?: boolean; testId?: string}) {
    return (
        <button
            type="button"
            onClick={onTap}
            aria-label={label}
            aria-disabled={isBusy}
            title={label}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.1] text-white transition hover:bg-white/[0.14] active:opacity-75 motion-reduce:transition-none ${isBusy ? "opacity-50" : ""} ${FOCUS}`}
            data-testid={testId}
        >
            <svg viewBox="0 0 24 24" className={`h-7 w-7 ${icon === "back" ? "rtl:-scale-x-100" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]} /></svg>
        </button>
    );
}

/** Sheets that are open, one over the other, and how the page under them scrolled before. */
let open = 0, scrolled = "";

/**
 * A sheet over the page: from below on a phone, in the middle of a wide screen. The keyboard stays inside it, Escape closes the one on
 * top, and afterwards the focus is where it was. (On the body, so that nothing of the page under it can cut it off.)
 */
export default function SeasonSheet({label, title, closeWord, onClose, back, end, foot, isTall = true, children, testId}: {
    /** What the sheet is, read aloud. */
    label: string;
    /** Shown at its upper edge, where what is in it does not say it large already. */
    title?: string;
    closeWord: string;
    onClose: () => void;
    /** A page within the sheet: an arrow that leads back, instead of the cross. */
    back?: {word: string; onTap: () => void};
    end?: ReactNode;
    foot?: ReactNode;
    /** As high as there is room (`phone`: only there), else as high as what is in it. */
    isTall?: boolean | "phone";
    children: ReactNode;
    testId?: string;
}) {
    const panel = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const before = document.activeElement;
        panel.current?.focus({preventScroll: true});
        if (open === 0) {
            scrolled = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        open += 1;
        return () => {
            open -= 1;
            if (open === 0) document.body.style.overflow = scrolled;
            if (before instanceof HTMLElement && before.isConnected) before.focus({preventScroll: true});
        };
    }, []);

    const onKeyDown = (event: KeyboardEvent) => {
        // (For React a sheet over this one is inside it: the one on top has the keys to itself.)
        event.stopPropagation();
        if (event.key === "Escape") return onClose();
        if (event.key !== "Tab" || !panel.current) return;
        const stops = Array.from(panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input")).filter((stop) => stop.offsetParent !== null);
        const first = stops[0], last = stops[stops.length - 1], now = document.activeElement;
        if (!first || !last) return event.preventDefault();
        if (event.shiftKey ? now === first || now === panel.current : now === last) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    };

    return createPortal(
        <div
            className="theme-dark fixed inset-0 z-[95] flex items-end justify-center bg-black/65 text-white sm:items-center sm:p-6"
            onClick={(event) => {
                event.stopPropagation();
                if (event.target === event.currentTarget) onClose();
            }}
            onKeyDown={onKeyDown}
            role="presentation"
        >
            <div
                ref={panel}
                role="dialog"
                aria-modal="true"
                aria-label={label}
                tabIndex={-1}
                className={`flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-10px)] w-full flex-col overflow-hidden rounded-t-sheet bg-canvas-950 outline-none [animation:askPanelInBottom_240ms_var(--ease-spring)] motion-reduce:[animation:none] sm:max-h-[min(92vh,860px)] sm:w-[560px] sm:rounded-panel sm:border sm:border-white/10 ${isTall ? `h-full ${isTall === "phone" ? "sm:h-auto" : ""}` : ""}`}
                data-testid={testId}
            >
                <div className="grid shrink-0 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3 px-4 pb-2 pt-3">
                    {back ? <BarButton icon="back" label={back.word} onTap={back.onTap} testId="season-sheet-back" /> : <BarButton icon="close" label={closeWord} onTap={onClose} testId="season-sheet-close" />}
                    {title ? <h2 className={`text-center ${TYPE.row}`}>{title}</h2> : <span />}
                    {end ?? <span />}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-contain pb-[max(1.5rem,env(safe-area-inset-bottom,0px))]">{children}</div>
                {/* (Its soft edge says that there is more under it.) */}
                {foot ? (
                    <div className="relative shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-[linear-gradient(to_top,#07100B,transparent)] sm:px-6">
                        {foot}
                    </div>
                ) : null}
            </div>
        </div>,
        document.body
    );
}
