"use client";

/**
 * "@ Mention" (the owner's request 2026-12-18, iOS first; the web-match pass 2026-12-19; contract CONTRACT-MENTIONS): a card's bottom
 * bar and a Discover post carry the button. A tap asks which of the person's own animals should do the mentioning (one animal: its
 * chat opens at once), then opens that animal's chat in the Talk tab with `@Token ` in the message bar and ideas under it. Sending goes
 * through the ordinary Orders flow. The picker has a search, built like the side menu's (name, nickname and kind, accents and case
 * ignored; ten matches); with nothing typed the animals aboard the Ark come first, with a small Ark glyph.
 */

import {useRouter} from "next/navigation";
import {useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode} from "react";
import {useAppShellChrome, useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {AskAnimalFace} from "@/components/ask-animaldex/ask-messenger";
import {useArkLifeStatuses} from "@/components/ark/use-ark-lives-for";
import {COMPANIONS_SWITCH_EVENT, useCompanionRoster, type CompanionRosterEntry} from "@/components/companions/use-companion-roster";
import {mentionFallbackHints, type ArkMention} from "@/lib/ark-mention";
import {setPendingMention} from "@/lib/ark-mention-handoff";
import {CHAT_LIST_LIMIT, chatSearchEntries, rankChatSearch} from "@/lib/chat-list-order";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {rememberCompanion} from "@/lib/companions-opening";
import {getLocalePath} from "@/lib/site";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {trackEvent} from "@/lib/analytics";

/** The animal on the card or post a mention started on. */
export type MentionSubject = {
    mention: ArkMention;
    /** "Luna the Gray Wolf", as the card names it. */
    displayName: string;
};

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function AtIcon() {
    return (
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10" cy="10" r="3.2" />
            <path d="M13.2 7.2v4.1a2 2 0 0 0 4 0V10a7.2 7.2 0 1 0-2.8 5.7" />
        </svg>
    );
}

function Glyph() {
    return (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 14h18l-2.5 5h-13Z" />
            <path d="M7 14v-4h10v4M12 10V5m0 0 4 2.5" />
        </svg>
    );
}

/** The card's second bottom button: quiet, so Talk stays the one that leads (half the width each). */
export function MentionBarButton({onClick, className = ""}: {onClick: () => void; className?: string}) {
    const words = useMatchWords();
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={words.mention}
            className={`inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-[14px] border border-white/12 bg-white/[0.06] px-4 text-[15px] font-black leading-none text-primary-300 transition-colors hover:bg-white/10 active:bg-white/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 ${className}`}
            data-testid="card-mention"
        >
            <AtIcon />
            <span className="min-w-0 truncate">{words.mention}</span>
        </button>
    );
}

type Candidate = {entry: CompanionRosterEntry; aboard: boolean};

function MentionPicker({subject, onPick, onClose}: {subject: MentionSubject; onPick: (entry: CompanionRosterEntry) => void; onClose: () => void}) {
    const words = useMatchWords();
    const chrome = useAppShellChrome();
    const companionWords = chrome.companionWords ?? COMPANION_WORDS_EN;
    const {entries} = useCompanionRoster(companionWords, true);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const [query, setQuery] = useState("");
    const needle = query.trim();
    const mine = useMemo(() => entries.filter(({row}) => row.captureId && row.captureId.toLowerCase() !== subject.mention.captureId.toLowerCase()), [entries, subject.mention.captureId]);
    const status = useArkLifeStatuses(useMemo(() => mine.map(({row}) => row.captureId), [mine]));
    // The animals aboard the Ark first (alive, or lying up), then the roster's order; the roster is folded once for the search.
    const candidates = useMemo<Candidate[]>(() => {
        const all = mine.map((entry) => ({entry, aboard: ["alive", "recovering"].includes(status(entry.row.captureId) ?? "")}));
        return [...all.filter((candidate) => candidate.aboard), ...all.filter((candidate) => !candidate.aboard)];
    }, [mine, status]);
    const index = useMemo(() => chatSearchEntries(candidates, ({entry}) => ({displayName: entry.row.displayName, animal: entry.row.animal, line: null})), [candidates]);
    const shown = useMemo(() => (needle ? rankChatSearch(index, needle) : candidates.slice(0, 30)), [needle, index, candidates]);
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        panelRef.current?.focus();
        return () => {
            window.setTimeout(() => previous?.focus?.(), 0);
        };
    }, []);
    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
            return;
        }
        if (event.key !== "Tab") return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };
    const title = words.mentionWhich.replace("{name}", subject.displayName);
    return (
        <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/65 sm:items-center" onClick={onClose} role="presentation">
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                onClick={(event) => event.stopPropagation()}
                className="flex max-h-[84svh] w-full max-w-md flex-col border-t border-white/12 bg-[#0b0b0b] pb-[env(safe-area-inset-bottom,0px)] font-sans outline-none sm:border"
                data-testid="mention-picker"
            >
                <div className="flex shrink-0 items-start gap-3 px-5 pb-2 pt-4">
                    <h2 className="min-w-0 flex-1 font-display text-[18px] font-bold leading-6 text-white">{title}</h2>
                    <button type="button" onClick={onClose} aria-label={words.cancel} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15">
                        <AppIcon name="close" className="h-4 w-4" />
                    </button>
                </div>
                {mine.length > 0 ? (
                    <div className="shrink-0 px-4 pb-2">
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={chrome.navWords?.searchAnimals ?? "Search your animals"}
                            aria-label={chrome.navWords?.searchAnimals ?? "Search your animals"}
                            autoComplete="off"
                            className="h-11 w-full rounded-full border border-white/10 bg-white/[0.06] px-4 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-primary-400/60"
                            data-testid="mention-search"
                        />
                    </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {mine.length === 0 ? (
                        <p className="px-6 py-10 text-center text-[15px] leading-6 text-white/65" data-testid="mention-none">{words.mentionNone}</p>
                    ) : (
                        <ul className="m-0 list-none p-0" aria-label={title}>
                            {shown.map(({entry, aboard}) => (
                                <li key={entry.row.speciesProfileId + (entry.row.captureId ?? "")}>
                                    <button
                                        type="button"
                                        onClick={() => onPick(entry)}
                                        className="flex min-h-[56px] w-full items-center gap-3 px-5 py-2 text-left transition-colors hover:bg-white/[0.05] active:bg-white/[0.08]"
                                        data-testid="mention-candidate"
                                    >
                                        <AskAnimalFace url={entry.row.slug ? getSpeciesImageRoute(entry.row.slug) : null} size={32} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[16px] font-semibold leading-5 text-white">{entry.row.displayName}</span>
                                            {entry.row.displayName !== entry.row.animal ? <span className="block truncate text-[13px] leading-[18px] text-white/55">{entry.row.animal}</span> : null}
                                        </span>
                                        {aboard ? (
                                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-200" role="img" aria-label={chrome.words.arkAboard} title={chrome.words.arkAboard}><Glyph /></span>
                                        ) : null}
                                    </button>
                                </li>
                            ))}
                            {needle && shown.length === 0 ? <li className="px-5 py-4 text-[15px] text-white/60" role="status">{chrome.navWords?.nothingMatches ?? "Nothing matches"}</li> : null}
                            {!needle && mine.length > shown.length ? <li className="px-5 py-3 text-[13px] text-white/50">{words.mentionSearchMore}</li> : null}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}

/**
 * The flow for a card or a post: `begin(subject)` is the tap; `picker` is what to render (nothing until it is needed). With one animal of
 * their own it opens that chat at once; with none, the picker says to capture one first.
 */
export function useMentionFlow(): {begin: (subject: MentionSubject) => void; picker: ReactNode} {
    const router = useRouter();
    const locale = useShellLocale();
    const words = useMatchWords();
    const [subject, setSubject] = useState<MentionSubject | null>(null);
    const chrome = useAppShellChrome();
    const companionWords = chrome.companionWords ?? COMPANION_WORDS_EN;
    const {entries} = useCompanionRoster(companionWords, subject !== null);

    const open = useCallback((entry: CompanionRosterEntry, of: MentionSubject) => {
        const row = entry.row;
        trackEvent("mention_animal_picked", {surface: "web"});
        setPendingMention({
            speciesProfileId: row.speciesProfileId,
            captureId: row.captureId,
            opening: {
                mention: of.mention,
                hints: mentionFallbackHints(of.mention.token, {friends: words.mentionFriends, follow: words.mentionFollow, flee: words.mentionFlee})
            }
        });
        rememberCompanion(row.speciesProfileId, Date.now(), {captureId: row.captureId, animal: row.animal, displayName: row.displayName, slug: row.slug});
        // On the Talk tab already, its chat takes the switch itself; anywhere else the tab opens on that animal.
        window.dispatchEvent(new CustomEvent(COMPANIONS_SWITCH_EVENT, {detail: row.speciesProfileId}));
        if (!window.location.pathname.replace(/^\/[a-z]{2}(?=\/)/, "").startsWith("/app/companions")) router.push(getLocalePath(locale, "/app/companions"));
        setSubject(null);
    }, [locale, router, words.mentionFlee, words.mentionFollow, words.mentionFriends]);

    // One animal of their own: its chat opens at once, with no question asked.
    const only = useMemo(() => {
        if (!subject) return null;
        const mine = entries.filter(({row}) => row.captureId && row.captureId.toLowerCase() !== subject.mention.captureId.toLowerCase());
        return mine.length === 1 ? mine[0] : null;
    }, [entries, subject]);
    const openedFor = useRef<MentionSubject | null>(null);
    useEffect(() => {
        if (subject && only && openedFor.current !== subject) {
            openedFor.current = subject;
            open(only, subject);
        }
    }, [subject, only, open]);

    const begin = useCallback((next: MentionSubject) => {
        trackEvent("mention_tapped", {surface: "web", owner: next.mention.owner});
        openedFor.current = null;
        setSubject(next);
    }, []);
    const picker = subject && !only
        ? <MentionPicker subject={subject} onPick={(entry) => open(entry, subject)} onClose={() => setSubject(null)} />
        : null;
    return {begin, picker};
}
