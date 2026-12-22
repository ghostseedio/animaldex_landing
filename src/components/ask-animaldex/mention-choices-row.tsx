"use client";

/**
 * Under the animal's reply to a bare @mention (SHOWCASE, owner 2026-12-19; the web port of iOS `AnimalChatMentionChoicesRow`): what it
 * could do about that animal. A quiet distance line when the Ark measured it ("≈120 m · ~2 min", or too far), then "Tell me about it" and
 * the pair's real orders as chips (`ark-mention-choices.ts`). A tap sends the words with the mention; the order path does the rest.
 * Drawn by the thread under the newest finished reply only.
 */

import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {mentionChoiceId, mentionChoicesReachLine, type MentionChoice, type MentionChoices} from "@/lib/ark-mention-choices";

function PinIcon({off}: {off: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.4" />
            {off ? <path d="m4 4 16 16" /> : null}
        </svg>
    );
}

function BubbleIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-ink-300" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.4a.6.6 0 0 1-1-.5V16A2.5 2.5 0 0 1 4 13.5Z" />
        </svg>
    );
}

function PawIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-primary-300" fill="currentColor" aria-hidden="true">
            <ellipse cx="6.5" cy="10" rx="2" ry="2.6" />
            <ellipse cx="10.5" cy="5.8" rx="2" ry="2.6" />
            <ellipse cx="15.5" cy="5.8" rx="2" ry="2.6" />
            <ellipse cx="19" cy="10" rx="2" ry="2.6" />
            <path d="M12.8 11c3 0 5.6 3.3 5.6 5.8 0 2-1.6 3-3.4 3-1 0-1.7-.5-2.2-.5s-1.2.5-2.2.5c-1.8 0-3.4-1-3.4-3 0-2.5 2.6-5.8 5.6-5.8Z" />
        </svg>
    );
}

export default function MentionChoicesRow({choices, onPick}: {choices: MentionChoices; onPick: (choice: MentionChoice) => void}) {
    const words = useMatchWords();
    const line = mentionChoicesReachLine(choices, {tooFar: words.mentionReachTooFar, walk: words.mentionReachWalk, near: words.mentionReachNear});
    return (
        <div className="flex w-full flex-col items-start gap-1.5" data-testid="mention-choices">
            {line ? (
                <p className="flex items-center gap-1.5 text-[11px] font-medium leading-4 text-ink-400" data-testid="mention-choices-reach">
                    <PinIcon off={choices.reach?.ok === false} />
                    {line}
                </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
                {choices.choices.map((choice) => {
                    const label = choice.kind === "tell" ? words.mentionChoiceTell : choice.text;
                    return (
                        <button
                            key={mentionChoiceId(choice)}
                            type="button"
                            onClick={() => onPick(choice)}
                            className="inline-flex min-h-8 max-w-full items-center gap-[5px] rounded-full border border-white/10 bg-white/[0.06] px-[11px] text-left text-[11px] font-semibold leading-4 text-white transition-colors hover:border-primary-300/40 hover:bg-white/10 active:bg-white/[0.14]"
                            data-testid={`mention-choice-${mentionChoiceId(choice)}`}
                        >
                            {choice.kind === "tell" ? <BubbleIcon /> : <PawIcon />}
                            <span className="min-w-0 break-words">{label}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
