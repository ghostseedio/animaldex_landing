"use client";

/**
 * One Companions row (polish pass, DESIGN.md section 1): the animal as its
 * icon art at 48 in a circle, a neon ring only when something needs you; the
 * name (bold while unread); exactly one line under it; on the right the time
 * and the unread dot. A link to its chat on the tab's roster, or, in the
 * switcher of the tab's chat (the owner, 2026-11-06), a button that puts that
 * animal's conversation in the tab, the open one marked with a neon edge.
 */

import Link from "@/app/[locale]/_components/link";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AskAnimalFace, AskWalkIcon} from "@/components/ask-animaldex/ask-messenger";
import {talkRelativeTime} from "@/lib/ask-animaldex/talk";
import {fillWords, type CompanionWords} from "@/lib/companion-bond";
import {rosterNeed, type rosterLine} from "@/lib/companion-roster";
import type {CompanionSetting} from "@/lib/companion-cards";
import type {CompanionTabRow} from "@/lib/companion-rows";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import ArkLifeTag from "@/components/ark/ark-life-tag";

export const NEON = "#A7F432";

/** "yesterday", in the reader's language, from the browser (the roster has no words of its own for it). */
export function yesterdayWord(locale: string): string {
    try {
        return new Intl.RelativeTimeFormat(locale, {numeric: "auto"}).format(-1, "day");
    } catch {
        return "";
    }
}

/** Wild in neon, the others quiet (only wild is coloured: wild-vs-captive; iOS `settingChip`): 11 bold in a 20 tall capsule. */
function SettingChip({setting, text}: {setting: CompanionSetting; text: string}) {
    const wild = setting === "wild";
    return (
        <span
            className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full px-[7px] text-[11px] font-bold leading-none ${wild ? "" : "bg-white/[0.08] text-white/65"}`}
            style={wild ? {color: NEON, backgroundColor: "rgb(167 244 50 / 0.12)"} : undefined}
            data-testid="companion-row-setting"
            data-setting={setting}
        >
            {text}
        </span>
    );
}

/**
 * One row, 64 tall, 16 inset: the art, then the text column with the
 * hairline under it (the separator starts at the text, never under the art).
 */
export function CompanionRow({row, href, line, time, locale, words, onSelect, isCurrent = false, compact = false, lifeCaptureId = null, setting = null}: {
    row: CompanionTabRow;
    href: string | null;
    line: ReturnType<typeof rosterLine>;
    time: number | null;
    locale: string;
    words: CompanionWords;
    /** In the switcher: a tap puts this animal's chat in the tab. */
    onSelect?: () => void;
    /** The animal whose chat is open: chrome under it, a neon edge. */
    isCurrent?: boolean;
    /** The side menu's row (the owner, 2026-12-18): the face small, the name alone, the Ark glyph, no line, no time. */
    compact?: boolean;
    /**
     * The compact row's alive tag (3.4 round 3, R3/R8: Talk's animal switcher and every list of their animals): the
     * card whose life it shows (the one they talk through); none while the server has not answered or has no read.
     */
    lifeCaptureId?: string | null;
    /** Where the card was captured (owner 2026-12-21, iOS `CompanionRowView.setting`): a small Wild, Zoo, Pet or Farm chip after the name in the side menu's Recents; null draws none. */
    setting?: CompanionSetting | null;
}) {
    const lifeWords = useArkLifeWords();
    const unread = row.unreadCount > 0;
    if (compact && onSelect) {
        // The side menu's and the search's row (owner 2026-12-18, as iOS): the animal's name alone, no last line, lesson or step
        // under it; its Ark life is the glyph with no words (its word is the glyph's label); unread is the weight and the dot.
        return (
            <button
                type="button"
                onClick={onSelect}
                aria-current={isCurrent ? "true" : undefined}
                className={`relative flex min-h-[52px] w-full items-center gap-2.5 px-4 py-2 text-left transition-colors duration-150 ease-spring hover:bg-white/[0.04] active:bg-white/[0.07] ${isCurrent ? "bg-[#12351C]" : ""}`}
                data-testid="companion-row"
            >
                {isCurrent ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{backgroundColor: NEON}} /> : null}
                <AskAnimalFace url={row.slug ? getSpeciesImageRoute(row.slug) : null} size={28} className={unread ? "ring-[1.5px] ring-primary-400/80" : ""} />
                <span className={`min-w-0 truncate text-[16px] leading-5 text-white ${setting ? "" : "flex-1"} ${unread ? "font-bold" : "font-semibold"}`}>
                    {row.displayName}
                    {unread ? <span className="sr-only">{`, ${fillWords(words.tab.unread, {n: row.unreadCount})}`}</span> : null}
                </span>
                {setting ? <SettingChip setting={setting} text={{wild: lifeWords.tileWild, zoo: lifeWords.tileZoo, pet: lifeWords.tilePet, farm: lifeWords.tileFarm}[setting]} /> : null}
                {setting ? <span aria-hidden="true" className="min-w-0 flex-1" /> : null}
                {lifeCaptureId ? <ArkLifeTag captureId={lifeCaptureId} locale={locale} compact iconOnly interactive={false} showHearts={false} /> : null}
                {unread ? <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{backgroundColor: row.muted ? "rgb(255 255 255 / 0.35)" : NEON}} /> : null}
            </button>
        );
    }
    const needsYou = rosterNeed(row) !== null;
    const body = (
        <>
            <AskAnimalFace url={row.slug ? getSpeciesImageRoute(row.slug) : null} size={48} className={needsYou ? "ring-2 ring-primary-400/80" : ""} />
            <span className="flex h-full min-w-0 flex-1 items-center gap-3 border-b border-white/[0.08] pr-4">
                <span className="min-w-0 flex-1">
                    {/* The time sits on the name's baseline (baselines aligned across a row, DESIGN.md section 4). */}
                    <span className="flex items-baseline gap-2">
                        <span className={`min-w-0 flex-1 truncate text-[17px] leading-6 text-white ${unread ? "font-bold" : "font-semibold"}`}>{row.displayName}</span>
                        {time !== null ? (
                            <span className="shrink-0 text-[11px] leading-4 text-white/40">{talkRelativeTime(time, {locale, yesterday: yesterdayWord(locale)})}</span>
                        ) : null}
                    </span>
                    <span
                        className={`mt-0.5 flex items-center gap-1 text-[13px] leading-[18px] ${
                            line.neon ? "font-semibold text-primary-300" : line.kind === "power" || line.kind === "hello" ? "text-white/40" : unread ? "text-white/85" : "text-white/60"
                        }`}
                        data-testid={`companion-line-${line.kind}`}
                    >
                        {line.kind === "step" ? <AskWalkIcon className="h-3.5 w-3.5" /> : null}
                        <span className="min-w-0 truncate">{line.text}</span>
                    </span>
                    {/* What the dot and the ring say, for a screen reader. */}
                    <span className="sr-only">
                        {unread ? `, ${fillWords(words.tab.unread, {n: row.unreadCount})}` : ""}
                        {row.muted ? `, ${words.tab.muted}` : ""}
                    </span>
                </span>
                {unread ? (
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{backgroundColor: row.muted ? "rgb(255 255 255 / 0.35)" : NEON}} />
                ) : null}
            </span>
        </>
    );
    // Hover is a wash, no scale (DESIGN.md section 1); a press darkens it a step.
    // 72 tall, as the app's rows (design pass, 2026-11-06).
    const className = "flex h-[72px] items-center gap-3 pl-4 transition-colors duration-150 ease-spring hover:bg-white/[0.04] active:bg-white/[0.07] md:pl-5";
    if (onSelect) {
        return (
            <button
                type="button"
                onClick={onSelect}
                aria-current={isCurrent ? "true" : undefined}
                className={`${className} relative w-full text-left ${isCurrent ? "bg-[#12351C]" : ""}`}
                data-testid="companion-row"
            >
                {isCurrent ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{backgroundColor: NEON}} /> : null}
                {body}
            </button>
        );
    }
    return href
        ? <Link href={href} className={className} data-testid="companion-row">{body}</Link>
        : <div className={className} data-testid="companion-row">{body}</div>;
}

