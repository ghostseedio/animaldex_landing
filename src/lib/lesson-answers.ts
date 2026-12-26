/** "Your answers" on the person's own card: the rows of `animal_lesson_answers_v1`, newest first (the chat's side: `ask-animaldex/lesson-answers.ts`). */
export type LessonAnswer = {id: string; question: string; answer: string; answeredAt: Date};

/** Null for anything but a list (a server without them); a row that cannot be read is left out. */
export function decodeLessonAnswers(data: unknown): LessonAnswer[] | null {
    if (!Array.isArray(data)) return null;
    return data.flatMap((row: Record<string, unknown> | null) => {
        const text = (name: string) => (typeof row?.[name] === "string" ? (row[name] as string).trim() : "");
        const answeredAt = new Date(text("answered_at"));
        return text("id") && text("question") && text("answer") && Number.isFinite(answeredAt.getTime())
            ? [{id: text("id"), question: text("question"), answer: text("answer"), answeredAt}]
            : [];
    });
}

/** The newest, or all of them. */
export function shownLessonAnswers(answers: LessonAnswer[], all: boolean): LessonAnswer[] {
    return all ? answers : answers.slice(0, 1);
}
