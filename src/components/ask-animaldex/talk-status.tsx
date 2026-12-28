"use client";

/**
 * How its lesson and its life on the Ark stand (TALK-WEB; `talk-kinds.ts`), in the conversation where the chat opens and once more where a
 * part of the lesson was done. The app draws it: it is no message, so it is not kept, not sent to the animal and never read aloud.
 */

import type {ReactNode} from "react";
import TalkSign from "@/components/ask-animaldex/talk-sign";
import SeasonPlace from "@/components/season/season-gate";
import {fillWords, type CompanionWords} from "@/lib/companion-bond";
import {creditsAmount, levelMeans, type TalkGrowth} from "@/lib/talk-growth";
import type {TalkArkState, TalkKindsWords, TalkStatusAt} from "@/lib/talk-kinds";

const ARK_WORD: Record<TalkArkState, keyof TalkKindsWords> = {weak: "arkWeak", growing: "arkGrowing", strong: "arkStrong", own: "arkOwn", safe: "arkSafe"};
const LINE = "flex min-h-[44px] max-w-full flex-col items-start justify-center text-[14px] [text-align:start] font-semibold leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300";

export default function TalkStatus({status, growth, words, locale, lessonLine, onArk}: {
    status: Pick<TalkStatusAt, "lesson" | "ark">;
    /** Its level and what it has earned, on the Ark's line and under it. */
    growth: TalkGrowth;
    words: CompanionWords["ark"];
    locale: string;
    /** Wraps the first line in the button that opens the lesson's information; null where the chat has none to open. */
    lessonLine: ((line: ReactNode, className: string) => ReactNode) | null;
    /** Opens the Ark on this animal. */
    onArk: () => void;
}) {
    const {lesson, ark} = status;
    const talk = words.talk;
    if (!lesson && !ark) return null;
    const number = (value: number) => {
        try {
            return new Intl.NumberFormat(locale).format(value);
        } catch {
            return String(value);
        }
    };
    // Safe, the server's sentence says it whole ("Safe in a zoo"): it is the line, and the word stands only where there is no sentence.
    const whole = ark?.state === "safe" && ark.text !== "" ? ark.text : null;
    const line = lesson ? (
        <>
        <span className="flex max-w-full flex-wrap items-center gap-x-1.5 text-white">
            <TalkSign kind="lesson" />
            <span>{talk.itsLesson}</span>{" "}
            <span aria-hidden="true" className="flex items-center gap-1 px-0.5">
                {lesson.parts.map((done, index) => (
                    <span key={index} className={`h-2 w-2 rounded-full border border-[#FF9F0A] ${done || lesson.mastered ? "bg-[#FF9F0A]" : "opacity-60"}`} data-done={done || lesson.mastered ? "1" : "0"} />
                ))}
            </span>
            {/* Its own direction: "1 of 5" stays in order in a right-to-left chat while its words are still English. */}
            <bdi className="text-ink-300">{lesson.mastered ? talk.mastered : fillWords(talk.partsDone, {done: number(lesson.done), total: number(lesson.of)})}</bdi>
        </span>
        {lesson.mastered ? null : <SeasonPlace at="talk" />}
        </>
    ) : null;
    return (
        <div className="flex flex-col items-start" data-testid="talk-status">
            {line ? (lessonLine ? lessonLine(line, LINE) : <p className={LINE}>{line}</p>) : null}
            {ark ? (
                <button type="button" onClick={onArk} className={LINE} data-testid="talk-status-ark" data-state={ark.state}>
                    <span className="flex max-w-full items-center gap-1.5 text-white">
                        <TalkSign kind="ark" />
                        <bdi className="min-w-0 break-words">{whole ?? talk[ARK_WORD[ark.state]]}</bdi>{" "}
                        {growth.level !== null ? <bdi className="shrink-0 [padding-inline-start:6px] text-ink-300" data-testid="talk-status-level">{fillWords(words.levels.level, {level: number(growth.level)})}</bdi> : null}
                    </span>{" "}
                    {ark.text && !whole ? <span className="block max-w-full break-words [padding-inline-start:22px] font-normal text-ink-300">{ark.text}</span> : null}{" "}
                    {growth.level !== null ? <span className="block max-w-full break-words [padding-inline-start:22px] font-normal text-ink-300">{levelMeans(words.match.perkAloneDetail)}</span> : null}
                </button>
            ) : null}
            {ark && growth.earned !== null ? (
                <p className={LINE} data-testid="talk-status-earned">
                    <span className="flex max-w-full items-center gap-1.5 text-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/images/gifts/credits.webp" alt="" width={16} height={16} className="h-4 w-4 shrink-0" draggable={false} />
                        <bdi className="min-w-0 break-words">{words.match.statusEarned}</bdi>{" "}
                        <bdi className="shrink-0 [padding-inline-start:6px] tabular-nums text-ink-300">{creditsAmount(words.zooWait.now, growth.earned, locale)}</bdi>
                    </span>
                </p>
            ) : null}
        </div>
    );
}
