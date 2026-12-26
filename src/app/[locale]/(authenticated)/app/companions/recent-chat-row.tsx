"use client";

/**
 * One chat in the side menus (Recents, "Gone" and the search; the owner, 2026-12-26): the animal's picture, the newest message
 * of either side on one line, and how long ago it was said. Unread: the message bold and the time green, quiet for a muted
 * animal. Before the first message: the animal's name. What it says aloud starts with the name.
 */

import {NEON} from "@/app/[locale]/(authenticated)/app/companions/companion-row";
import {AskAnimalFace} from "@/components/ask-animaldex/ask-messenger";
import {useMinuteNow} from "@/components/companions/use-minute-now";
import {fillWords, type CompanionWords} from "@/lib/companion-bond";
import {agoShort, type RosterLocalLast} from "@/lib/companion-roster";
import type {CompanionTabRow} from "@/lib/companion-rows";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

type Props = {
    row: Pick<CompanionTabRow, "displayName" | "slug" | "unreadCount" | "muted">;
    /** The message shown (`rosterMessage`); null: none yet. */
    said: RosterLocalLast;
    locale: string;
    words: CompanionWords;
    onSelect: () => void;
    /** The animal whose chat is open: chrome under it, a neon edge. */
    isCurrent?: boolean;
};

export function RecentChatRowView({row, said, locale, words, onSelect, isCurrent = false, now}: Props & {/** Null until the page is in the browser: no time then. */ now: number | null}) {
    const unread = row.unreadCount > 0;
    const ago = said && now !== null ? agoShort(said.at, now, locale) : null;
    const green = unread && !row.muted;
    return (
        <button
            type="button"
            onClick={onSelect}
            aria-current={isCurrent ? "true" : undefined}
            aria-label={[row.displayName, unread ? fillWords(words.tab.unread, {n: row.unreadCount}) : null, said?.text, ago].filter(Boolean).join(", ")}
            className={`relative flex min-h-[52px] w-full items-center gap-2.5 px-4 py-2 text-left transition-colors duration-150 ease-spring hover:bg-white/[0.04] active:bg-white/[0.07] ${isCurrent ? "bg-[#12351C]" : ""}`}
            data-testid="recent-chat-row"
        >
            {isCurrent ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{backgroundColor: NEON}} /> : null}
            <AskAnimalFace url={row.slug ? getSpeciesImageRoute(row.slug) : null} size={28} className={unread ? "ring-[1.5px] ring-primary-400/80" : ""} />
            {/* (The message has its own direction: an Arabic one is cut at its own end.) */}
            <span dir="auto" className={`min-w-0 flex-1 truncate text-[16px] leading-5 ${unread ? "font-bold text-white" : said ? "text-white/85" : "font-semibold text-white"}`}>{said?.text ?? row.displayName}</span>
            {ago ? (
                <span
                    className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-bubble-tight px-1.5 text-[11px] font-bold leading-none tabular-nums ${green ? "" : "bg-white/[0.08] text-white/65"}`}
                    style={green ? {color: NEON, backgroundColor: "rgb(167 244 50 / 0.12)"} : undefined}
                    data-testid="recent-chat-ago"
                >
                    {ago}
                </span>
            ) : null}
        </button>
    );
}

export function RecentChatRow(props: Props) {
    return <RecentChatRowView {...props} now={useMinuteNow()} />;
}
