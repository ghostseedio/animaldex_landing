"use client";

/**
 * What the person could say next to their own animal, in the conversation under its last words (TALK-WEB; the rules are `talk-kinds.ts`).
 * Orange with the book is its lesson, the quiet one with the ship is the Ark; a screen reader hears the word before the idea. The one
 * recommended is filled, orange for the lesson and the site's green for the Ark, with dark words.
 * While the person types the row is out of sight and out of reach, and keeps its place.
 */

import TalkSign from "@/components/ask-animaldex/talk-sign";
import {askNextOpensPlace, type AskNext} from "@/lib/ask-animaldex/next-chip";
import type {TalkIdea, TalkKind, TalkKindsWords, TalkRowItem} from "@/lib/talk-kinds";

const LOOK: Record<TalkKind, string> = {
    lesson: "bg-[#FF9F0A]/[0.14] text-[#FF9F0A] group-hover/idea:bg-[#FF9F0A]/[0.22]",
    ark: "bg-white/[0.05] text-white group-hover/idea:bg-white/10 group-active/idea:bg-white/[0.14]"
};

const FILLED: Record<TalkKind, string> = {
    lesson: "bg-[#FF9F0A] text-canvas-950 group-hover/idea:bg-[#FF9F0A]/90 group-active/idea:bg-[#FF9F0A]/80",
    ark: "bg-primary-400 text-canvas-950 group-hover/idea:bg-primary-300 group-active/idea:bg-primary-500"
};

export default function TalkIdeas({items, held, words, onIdea, onNext, className = ""}: {
    items: readonly TalkRowItem[];
    held: boolean;
    words: TalkKindsWords;
    onIdea: (idea: TalkIdea) => void;
    onNext: (next: AskNext) => void;
    className?: string;
}) {
    if (items.length === 0) return null;
    return (
        <div className={`flex flex-wrap gap-x-2 ${held ? "invisible" : ""} ${className}`} aria-hidden={held ? true : undefined} data-testid="talk-ideas">
            {items.map((item) => {
                const text = "idea" in item ? item.idea.text : item.next.label;
                return (
                    <button
                        key={"idea" in item ? `idea-${item.idea.id}-${text}` : `next-${item.next.type}`}
                        type="button"
                        onClick={() => ("idea" in item ? onIdea(item.idea) : onNext(item.next))}
                        // 44 px to tap, the lighter look inside.
                        className="group/idea inline-flex min-h-[44px] max-w-full items-center rounded-chip text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
                        data-testid={"idea" in item ? "talk-idea" : "chat-next-chip"}
                        data-kind={item.kind}
                        data-recommended={item.recommended ? "1" : undefined}
                    >
                        <span className={`inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-chip px-3 py-2 text-[14px] font-semibold leading-5 transition-colors ${(item.recommended ? FILLED : LOOK)[item.kind]}`}>
                            <TalkSign kind={item.kind} filled={item.recommended} />
                            <span className="min-w-0 break-words"><span className="sr-only">{words[item.kind]}: </span>{text}</span>
                            {"next" in item && askNextOpensPlace(item.next.type) ? <span aria-hidden="true" className="rtl:-scale-x-100">↗</span> : null}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
