"use client";

/**
 * "Your answers" (the owner, 26 December 2026): what the person answered when this animal asked its lesson's question in the chat, on
 * their own card under its lesson. The animal's question, their words, the day; the newest one, older ones behind "Show more". Private
 * to them: row level security answers the same signed-in person only. None, or not read: nothing stands here.
 */

import {useCallback, useEffect, useState} from "react";
import {useParams} from "next/navigation";
import {DmMenu} from "@/app/[locale]/(authenticated)/app/messages/_components/dm-ui";
import {decodeLessonAnswers, shownLessonAnswers, type LessonAnswer} from "@/lib/lesson-answers";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

export type LessonAnswerWords = {yourAnswers: string; showMore: string; showLess: string; delete: string; more: string};

async function rpc(name: string, args: Record<string, string>): Promise<{data: unknown} | null> {
    try {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return null;
        const {data, error} = await supabase.rpc(name, args);
        return error ? null : {data};
    } catch {
        return null;
    }
}

export default function LessonAnswers({captureId, words}: {captureId: string; words: LessonAnswerWords}) {
    const locale = useParams<{locale?: string}>()?.locale;
    const [answers, setAnswers] = useState<LessonAnswer[]>([]);
    const [showsAll, setShowsAll] = useState(false);
    const [menu, setMenu] = useState<{id: string; x: number; y: number} | null>(null);

    // A failed read leaves what stands here.
    const read = useCallback(async () => {
        const answer = await rpc("animal_lesson_answers_v1", {p_capture: captureId});
        const rows = answer ? decodeLessonAnswers(answer.data) : null;
        if (rows) setAnswers(rows);
    }, [captureId]);
    useEffect(() => { void read(); }, [read]);

    const remove = async (id: string) => {
        setAnswers((current) => current.filter((item) => item.id !== id));
        // Not deleted: it stands here again.
        if (!await rpc("delete_animal_lesson_answer_v1", {p_id: id})) await read();
    };

    if (answers.length === 0) return null;
    return (
        <div className="flex flex-col" data-testid="lesson-answers">
            <h4 className="text-[13px] font-semibold leading-4 text-white/60">{words.yourAnswers}</h4>
            <ul className="flex flex-col divide-y divide-white/[0.08]">
                {shownLessonAnswers(answers, showsAll).map((item) => (
                    <li key={item.id} className="flex items-start gap-2 py-2">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <p className="break-words text-[13px] leading-5 text-white/60">{item.question}</p>
                            <p className="whitespace-pre-line break-words text-base leading-6 text-white">{item.answer}</p>
                            <p className="text-[13px] leading-4 text-white/40">{new Intl.DateTimeFormat(locale, {dateStyle: "medium"}).format(item.answeredAt)}</p>
                        </div>
                        <button
                            type="button"
                            aria-label={words.more}
                            aria-haspopup="menu"
                            className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-lg text-white/60"
                            onClick={(event) => {
                                const at = event.currentTarget.getBoundingClientRect();
                                setMenu({id: item.id, x: at.right - 220, y: at.bottom});
                            }}
                        >
                            <span aria-hidden="true">⋯</span>
                        </button>
                    </li>
                ))}
            </ul>
            {answers.length > 1 ? (
                <button type="button" aria-expanded={showsAll} onClick={() => setShowsAll(!showsAll)} className="flex min-h-11 items-center text-left text-sm font-semibold text-white/60">
                    {showsAll ? words.showLess : words.showMore}
                </button>
            ) : null}
            {menu ? (
                <DmMenu
                    items={[{kind: "action", label: words.delete, destructive: true, onSelect: () => void remove(menu.id)}]}
                    anchor={{x: menu.x, y: menu.y}}
                    label={words.more}
                    onClose={() => setMenu(null)}
                />
            ) : null}
        </div>
    );
}
