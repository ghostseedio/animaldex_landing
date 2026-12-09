"use client";

/**
 * Talk's animal switcher (3.4 round 3, R8): on a phone the chat header's menu button no longer opens the app's side
 * menu (gone: the tab bar carries the places) but this list of their animals, each with its alive tag (R3), the open
 * one marked. A tap puts that animal's conversation in the tab. A slide-over from the left, square and opaque, as the
 * old menu was; Escape or a tap past it closes it. With many animals, a field to find one.
 */

import {useEffect, useRef, useState} from "react";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {CompanionRow} from "@/app/[locale]/(authenticated)/app/companions/companion-row";
import type {CompanionsChatEntry} from "@/app/[locale]/(authenticated)/app/companions/companions-chat";
import type {CompanionWords} from "@/lib/companion-bond";

/** With more animals than fit a phone screen, a field to find one. */
const SEARCH_FROM = 9;

export default function AnimalSwitcher({entries, currentId, lifeCaptureIdFor, words, locale, onPick, onClose}: {
    entries: CompanionsChatEntry[];
    currentId: string | null;
    /** The card whose alive tag a row shows (the one they talk through). */
    lifeCaptureIdFor: (entry: CompanionsChatEntry) => string | null;
    words: CompanionWords;
    locale: string;
    onPick: (speciesProfileId: string) => void;
    onClose: () => void;
}) {
    const nav = words.ark.appNav;
    const panelRef = useRef<HTMLDivElement | null>(null);
    const [query, setQuery] = useState("");
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("keydown", onKey);
            window.setTimeout(() => previous?.focus?.(), 0);
        };
    }, [onClose]);
    const needle = query.trim().toLowerCase();
    const shown = needle
        ? entries.filter(({row, line}) => row.displayName.toLowerCase().includes(needle) || row.animal.toLowerCase().includes(needle) || (line.text ?? "").toLowerCase().includes(needle))
        : entries;
    return (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={nav.yourAnimals} data-testid="animal-switcher">
            <button type="button" aria-label={nav.close} className="absolute inset-0 bg-black/70" onClick={onClose} />
            <div
                ref={panelRef}
                tabIndex={-1}
                className="absolute inset-y-0 left-0 flex w-[86vw] max-w-[340px] flex-col border-r border-white/10 bg-[#0b0b0b] pt-[env(safe-area-inset-top,0px)] shadow-[12px_0_40px_rgba(0,0,0,0.45)] outline-none"
            >
                <div className="flex h-14 shrink-0 items-center gap-2 pl-4 pr-2">
                    <h2 className="min-w-0 flex-1 truncate font-display text-[20px] font-bold leading-6 text-white">{nav.yourAnimals}</h2>
                    <button type="button" onClick={onClose} aria-label={nav.close} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white backdrop-blur-xl transition-colors hover:bg-white/15" data-testid="animal-switcher-close">
                        <AppIcon name="close" className="h-4 w-4" />
                    </button>
                </div>
                {entries.length >= SEARCH_FROM ? (
                    <div className="shrink-0 px-4 pb-2">
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={nav.searchAnimals}
                            aria-label={nav.searchAnimals}
                            className="h-11 w-full border border-white/10 bg-white/[0.06] px-4 text-[15px] text-white outline-none placeholder:text-white/40 focus:border-primary-400/60"
                            data-testid="animal-switcher-search"
                        />
                    </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                    {shown.map((entry) => (
                        <CompanionRow
                            key={entry.row.speciesProfileId}
                            row={entry.row}
                            line={entry.line}
                            time={entry.time}
                            locale={locale}
                            words={words}
                            href={null}
                            onSelect={() => onPick(entry.row.speciesProfileId)}
                            isCurrent={entry.row.speciesProfileId === currentId}
                            lifeCaptureId={lifeCaptureIdFor(entry)}
                            compact
                        />
                    ))}
                    {needle && shown.length === 0 ? <p className="px-4 pt-4 text-[15px] text-white/60">{nav.nothingMatches}</p> : null}
                </div>
            </div>
        </div>
    );
}
