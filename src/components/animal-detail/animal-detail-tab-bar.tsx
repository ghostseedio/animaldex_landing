"use client";

import type {KeyboardEvent} from "react";

/**
 * `learn | stats | play` on a species page; `about | bond | battle` on a card
 * (docs/companion-loop/SPEC.md, phase 3). In 3.2 the card's `battle` tab is
 * Stats (docs/debates/SPEC.md): About · Bond · Stats on your own card, About ·
 * Stats on anyone else's; the id stays so old `?tab=battle` links land.
 */
export type AnimalDetailTab = "learn" | "stats" | "play" | "about" | "bond" | "battle";

export type AnimalDetailLayout = "compact" | "wide";

const LABELS: Record<AnimalDetailTab, string> = {
    learn: "Learn",
    stats: "Stats",
    play: "Play",
    about: "About",
    bond: "Bond",
    battle: "Stats"
};

const DEFAULT_TABS: AnimalDetailTab[] = ["learn", "stats", "play"];

function TabIcon({tab, className}: {tab: AnimalDetailTab; className: string}) {
    if (tab === "bond") {
        return (
            <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" strokeLinejoin="round" />
            </svg>
        );
    }
    if (tab === "learn" || tab === "about") {
        return (
            <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 3.5h8l4 4V21H6z" strokeLinejoin="round" />
                <path d="M14 3.5v4h4M9 12h6M9 16h6" strokeLinecap="round" />
            </svg>
        );
    }
    if (tab === "stats" || tab === "battle") {
        return (
            <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 19h18M5 16l4-5 3 3 6-8 2 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        );
    }
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M7.5 8h9a4.5 4.5 0 0 1 4.4 3.6l.7 3.6A2.7 2.7 0 0 1 18.9 18c-.9 0-1.7-.5-2.2-1.2L16 16H8l-.7.8C6.8 17.5 6 18 5.1 18a2.7 2.7 0 0 1-2.7-2.8l.7-3.6A4.5 4.5 0 0 1 7.5 8Z" strokeLinejoin="round" />
            <path d="M7 11.5v2M6 12.5h2M15.5 11.5h.01M17.5 13.5h.01" strokeLinecap="round" />
        </svg>
    );
}

export default function AnimalDetailTabBar({
    value,
    onChange,
    labels,
    tabs = DEFAULT_TABS,
    layout = "compact",
    panelId
}: {
    value: AnimalDetailTab;
    onChange: (value: AnimalDetailTab) => void;
    labels?: Partial<Record<AnimalDetailTab, string>>;
    /** Which tabs, in order. */
    tabs?: AnimalDetailTab[];
    layout?: AnimalDetailLayout;
    /** Where each tab's panel is: `<panelId>-<tab>`, named by its button, `<panelId>-<tab>-tab`. */
    panelId?: string;
}) {
    const wide = layout === "wide";

    // The tabs are one stop for the Tab key; the arrows move between them.
    function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        const step = {ArrowRight: 1, ArrowLeft: -1}[event.key];
        if (!step) return;
        event.preventDefault();
        const next = (tabs.indexOf(value) + step + tabs.length) % tabs.length;
        onChange(tabs[next]);
        (event.currentTarget.children[next] as HTMLElement).focus();
    }

    return (
        <div
            role="tablist"
            aria-label="Animal details"
            onKeyDown={onKeyDown}
            className={`grid ${tabs.length === 2 ? "grid-cols-2" : "grid-cols-3"} gap-px border border-line-300 bg-line-300 ${
                wide ? "lg:w-fit" : ""
            }`}
        >
            {tabs.map((id) => {
                const tab = {id, label: LABELS[id]};
                const active = value === tab.id;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={panelId ? `${panelId}-${id}-tab` : undefined}
                        aria-controls={panelId ? `${panelId}-${id}` : undefined}
                        aria-selected={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onChange(tab.id)}
                        className={`flex min-w-0 items-center justify-center gap-[7px] border-b-2 px-2 py-3 font-semibold transition-colors duration-200 ${
                            wide ? "min-h-[3rem] text-[0.9375rem] leading-5 lg:gap-2.5 lg:px-8" : "text-xs leading-[15px]"
                        } ${
                            active
                                ? "border-primary-400 bg-surface-900 text-white"
                                : "border-transparent bg-black light:bg-surface-800 text-white/[0.55] hover:bg-surface-900/60 hover:text-white/[0.7]"
                        }`}
                    >
                        <TabIcon tab={tab.id} className={wide ? "h-4 w-4 shrink-0" : "h-3 w-3"} />
                        <span className="truncate">{labels?.[tab.id] ?? tab.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
