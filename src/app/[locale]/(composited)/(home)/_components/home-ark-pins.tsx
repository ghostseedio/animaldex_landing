"use client";

import {useEffect, useRef, useState, type RefObject} from "react";

/**
 * Pins on the home page's Ark (owner 2026-12-11: "pins from the animals in the Ark showing their real corresponding
 * capture images"): a few animals aboard now, each with the real photo that brought it aboard, its name on the pin.
 * Hover or tap: the animal, the place, "by @user", and the photo's own page.
 *
 * Where the live world is up (a large screen, or after "See it live"), each pin stands over its animal: the embed says
 * where the asked animals are on the screen (`ark:pins`, public/ark/embed.html), a few times a second, and a pin whose
 * animal is out of view, behind the camera or not drawn is hidden. Before that (the Ark's poster, a phone) the same pins
 * stand in one row, "Aboard now": the poster is a fixed frame, so a pin on it could not say where its animal is.
 *
 * Light by construction: nothing until the hero rests on the Ark, then eight 640 px card renditions of public captures
 * (never an original), lazily, not draggable, under the site-wide capture media guard (`data-capture-media`).
 */

export type HomeArkPinView = {
    animalId: string;
    captureId: string;
    href: string;
    thumb: string;
    animal: string;
    place: string;
    handle: string;
    /** "{animal}, photographed in {place} by @{handle}". */
    alt: string;
};

export type HomeArkPinsWords = {
    /** "Aboard now". */
    aboard: string;
    /** "by @{handle}", with the {handle} left in (a function cannot cross from the server page). */
    byTemplate: string;
    /** "See the photo". */
    open: string;
};

type Spot = {x: number; y: number};

export default function HomeArkPins({pins, frameRef, live, shown, words}: {pins: HomeArkPinView[]; frameRef: RefObject<HTMLIFrameElement | null>; live: boolean; shown: boolean; words: HomeArkPinsWords}) {
    const [spots, setSpots] = useState<Record<string, Spot>>({});
    const [open, setOpen] = useState<string | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const held = useRef<{id: string; spot: Spot} | null>(null);
    const ids = pins.map((pin) => pin.animalId).join(",");

    // Live: ask the world where the pinned animals are, and follow its answers; stop asking when it is gone.
    useEffect(() => {
        if (!live || !shown || !ids) return;
        const frame = frameRef.current;
        const ask = (list: string[]) => frame?.contentWindow?.postMessage({type: "ark:pins", ids: list}, window.location.origin);
        const onMessage = (event: MessageEvent) => {
            if (event.source !== frame?.contentWindow) return;
            const data = event.data as {type?: string; pins?: Array<{id?: unknown; x?: unknown; y?: unknown}>} | null;
            if (data?.type !== "ark:pins" || !Array.isArray(data.pins)) return;
            const next: Record<string, Spot> = {};
            for (const pin of data.pins) {
                if (typeof pin.id === "string" && typeof pin.x === "number" && typeof pin.y === "number") next[pin.id] = {x: pin.x, y: pin.y};
            }
            setSpots(next);
        };
        window.addEventListener("message", onMessage);
        ask(ids.split(","));
        return () => {
            window.removeEventListener("message", onMessage);
            ask([]);
            setSpots({});
        };
    }, [live, shown, ids, frameRef]);

    // A tap anywhere else, or Escape, closes the open pin.
    useEffect(() => {
        if (!open) {
            held.current = null;
            return;
        }
        const onDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(null);
        };
        window.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (!shown || !pins.length) return null;
    const placed = live ? pins.filter((pin) => spots[pin.animalId]) : [];
    const onWorld = placed.length > 0;

    /** The open pin's card: over or under the pin, kept inside the hero near its sides (`edge`). */
    const card = (pin: HomeArkPinView, at: "above" | "below" | "flow", edge: "start" | "middle" | "end" = "middle") => (
        <div
            className={`w-[15rem] overflow-hidden rounded-sm bg-[#f4f1e8] text-[#13221a] shadow-[0_18px_50px_rgba(0,0,0,0.45)] ${at === "flow" ? "" : `absolute z-10 ${edge === "start" ? "left-0" : edge === "end" ? "right-0" : "left-1/2 -translate-x-1/2"} ${at === "below" ? "top-full mt-2" : "bottom-full mb-2"}`}`}
        >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pin.thumb} alt={pin.alt} width={640} height={480} loading="lazy" decoding="async" draggable={false} className="aspect-[4/3] w-full select-none object-cover" />
            <div className="px-3 py-2.5">
                <p className="truncate font-display text-lg font-bold leading-none">{pin.animal}</p>
                <p className="mt-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.1em] text-[#13221a]/70">{pin.place} · {words.byTemplate.replace("{handle}", pin.handle)}</p>
                <a href={pin.href} className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-bold text-[#13221a] underline decoration-[#13221a]/30 underline-offset-4 hover:decoration-[#13221a]">
                    {words.open}
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                </a>
            </div>
        </div>
    );

    const pinButton = (pin: HomeArkPinView, compact: boolean) => (
        <button
            type="button"
            aria-expanded={open === pin.animalId}
            aria-label={pin.alt}
            onClick={() => setOpen((value) => (value === pin.animalId ? null : pin.animalId))}
            onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setOpen(pin.animalId);
            }}
            className="flex min-h-10 max-w-[14rem] items-center gap-1.5 rounded-full bg-[#f4f1e8] py-1 pl-1 pr-3 text-[#13221a] shadow-[0_6px_18px_rgba(0,0,0,0.4)] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300 motion-reduce:transition-none"
        >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pin.thumb} alt="" width={64} height={64} loading="lazy" decoding="async" draggable={false} className={`shrink-0 select-none rounded-full object-cover ${compact ? "h-7 w-7" : "h-8 w-8"}`} />
            <span className="truncate text-[12px] font-bold leading-none">{pin.animal}</span>
        </button>
    );

    if (onWorld) {
        return (
            <div ref={rootRef} data-capture-media="" className={`pointer-events-none absolute inset-0 ${open ? "z-30" : "z-0"}`}>
                {placed.map((pin) => {
                    // The open pin holds still while its card is read (its animal walks on; the pin catches up on close).
                    // It stays open until another pin, a tap elsewhere or Escape: a pin moving out from under a resting
                    // mouse must not snatch the card away.
                    if (open === pin.animalId && held.current?.id !== pin.animalId) held.current = {id: pin.animalId, spot: spots[pin.animalId]};
                    const spot = open === pin.animalId && held.current ? held.current.spot : spots[pin.animalId];
                    return (
                        <div
                            key={pin.animalId}
                            className={`pointer-events-auto absolute flex -translate-x-1/2 -translate-y-full flex-col items-center pb-1 transition-[left,top] duration-150 ease-linear motion-reduce:transition-none ${open === pin.animalId ? "z-20" : ""}`}
                            style={{left: `${spot.x * 100}%`, top: `${spot.y * 100}%`}}
                        >
                            {open === pin.animalId ? card(pin, spot.y < 0.45 ? "below" : "above", spot.x < 0.15 ? "start" : spot.x > 0.85 ? "end" : "middle") : null}
                            {pinButton(pin, false)}
                            {/* The stem down to the animal. */}
                            <span aria-hidden="true" className="h-3 w-0.5 bg-[#f4f1e8] shadow-[0_2px_6px_rgba(0,0,0,0.4)]" />
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary-400 ring-2 ring-[#f4f1e8]" />
                        </div>
                    );
                })}
            </div>
        );
    }

    // Before the live world: one row of the same pins, "Aboard now".
    return (
        <div
            ref={rootRef}
            data-capture-media=""
            className={`absolute inset-x-0 top-[4.25rem] ${open ? "z-30" : "z-0"} mx-auto w-full max-w-[86rem] px-4 md:top-[4.75rem] md:px-8`}
        >
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/80 [text-shadow:0_1px_6px_rgba(0,0,0,0.6)] sm:text-[11px]">{words.aboard}</p>
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:max-w-[46rem] [&::-webkit-scrollbar]:hidden">
                {pins.map((pin) => (
                    <li key={pin.animalId} className="relative shrink-0" onPointerLeave={(event) => {
                        if (event.pointerType === "mouse") setOpen((value) => (value === pin.animalId ? null : value));
                    }}>
                        {pinButton(pin, true)}
                        {open === pin.animalId ? <div className="[@media(max-width:767px)]:hidden">{card(pin, "below", "start")}</div> : null}
                    </li>
                ))}
            </ul>
            {/* On a phone the row scrolls sideways (a card inside it would be cut off): the open pin's card shows under the row. */}
            {open ? (
                <div className="relative z-10 mt-1 h-0 md:hidden">
                    {pins.filter((pin) => pin.animalId === open).map((pin) => <div key={pin.animalId}>{card(pin, "flow")}</div>)}
                </div>
            ) : null}
        </div>
    );
}
