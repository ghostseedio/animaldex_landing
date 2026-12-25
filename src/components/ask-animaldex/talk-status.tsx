"use client";

/**
 * How its lesson and its life on the Ark stand (TALK-WEB; `talk-kinds.ts`), in the conversation where the chat opens and once more where a
 * part of the lesson was done. The app draws it: it is no message, so it is not kept, not sent to the animal and never read aloud.
 */

import type {ReactNode} from "react";
import NextChipIcon from "@/components/ask-animaldex/next-chip-icon";
import {fillWords} from "@/lib/companion-bond";
import type {TalkArkState, TalkKindsWords, TalkStatusAt} from "@/lib/talk-kinds";

const ARK_WORD: Record<TalkArkState, keyof TalkKindsWords> = {weak: "arkWeak", growing: "arkGrowing", strong: "arkStrong", own: "arkOwn", safe: "arkSafe"};
const LINE = "flex min-h-[44px] max-w-full flex-col items-start justify-center text-start text-[13px] font-semibold leading-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300";

export default function TalkStatus({status, words, locale, lessonLine, onArk}: {
    status: Pick<TalkStatusAt, "lesson" | "ark">;
    words: TalkKindsWords;
    locale: string;
    /** Wraps the first line in the button that opens the lesson's information; null where the chat has none to open. */
    lessonLine: ((line: ReactNode, className: string) => ReactNode) | null;
    /** Opens the Ark on this animal. */
    onArk: () => void;
}) {
    const {lesson, ark} = status;
    if (!lesson && !ark) return null;
    const number = (value: number) => {
        try {
            return new Intl.NumberFormat(locale).format(value);
        } catch {
            return String(value);
        }
    };
    const line = lesson ? (
        <span className="flex max-w-full flex-wrap items-center gap-x-1.5 text-[#FF9F0A]">
            <NextChipIcon type="lesson" />
            <span>{words.itsLesson}</span>{" "}
            <span aria-hidden="true" className="flex items-center gap-1 px-0.5">
                {lesson.parts.map((done, index) => (
                    <span key={index} className={`h-2 w-2 rounded-full border border-[#FF9F0A] ${done || lesson.mastered ? "bg-[#FF9F0A]" : "opacity-60"}`} data-done={done || lesson.mastered ? "1" : "0"} />
                ))}
            </span>
            {/* Its own direction: "1 of 5" stays in order in a right-to-left chat while its words are still English. */}
            <bdi>{lesson.mastered ? words.mastered : fillWords(words.partsDone, {done: number(lesson.done), total: number(lesson.of)})}</bdi>
        </span>
    ) : null;
    return (
        <div className="flex flex-col items-start" data-testid="talk-status">
            {line ? (lessonLine ? lessonLine(line, LINE) : <p className={LINE}>{line}</p>) : null}
            {ark ? (
                <button type="button" onClick={onArk} className={LINE} data-testid="talk-status-ark" data-state={ark.state}>
                    <span className="flex max-w-full items-center gap-1.5 text-white">
                        <NextChipIcon type="ark" />
                        <bdi className="min-w-0 break-words">{words[ARK_WORD[ark.state]]}</bdi>
                    </span>{" "}
                    {ark.text ? <span className="block max-w-full break-words ps-[17px] font-normal text-ink-300">{ark.text}</span> : null}
                </button>
            ) : null}
        </div>
    );
}
