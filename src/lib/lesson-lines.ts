/** What a line says, whatever its spaces, its case and the mark at its end. */
const said = (line: string | null | undefined): string => (line ?? "").replace(/\s+/g, " ").trim().replace(/[\s.!?…]+$/, "").toLowerCase();

/**
 * A line that stands beside an animal's lesson (its expression), or null where the lesson says it already. Since 2 January 2027
 * about 1,500 animals have one clear sentence in both fields: whoever puts the two together asks here, so that nobody reads it twice.
 */
export function besidesLesson(line: string | null | undefined, lesson: string | null | undefined): string | null {
    const words = said(line);
    return words && !said(lesson).includes(words) ? line!.trim() : null;
}

/** The lines of a list that do not stand in another one on the same page. */
export function linesBeside(lines: readonly string[], shown: readonly string[]): string[] {
    const told = new Set(shown.map(said));
    return lines.filter((line) => !told.has(said(line)));
}

/** The sentences of a text. ("20.6 kilometers" and "St. Lucia" end none. No look-behind: this file is part of pages for older phones too.) */
const sentencesOf = (text: string): string[] => text.replace(/\s+/g, " ").trim()
    .replace(/([.!?]["”’')]*) (?=["“‘'(]?[\p{Lu}\d])/gu, (all, end: string, at: number, whole: string) => /(?:^|[ ("“])\p{Lu}\p{L}{0,2}\.$/u.test(whole.slice(0, at + 1)) ? all : `${end}\n`)
    .split("\n").filter(Boolean);

/**
 * A text without what stands elsewhere on the same page: sentences at its end fall away. Where one before that does, nothing of it
 * is left, because what follows leans on it ("Nobody has measured it"). Short ones, "Nobody knows why.", are no repetition.
 */
export function withoutRepeats(text: string, elsewhere: readonly (string | null | undefined)[]): string {
    const told = new Set(elsewhere.flatMap((other) => sentencesOf(other ?? "")).map(said));
    const sentences = sentencesOf(text);
    const again = sentences.map((sentence) => sentence.split(" ").length > 3 && told.has(said(sentence)));
    const first = again.indexOf(true);
    if (first < 0) return sentences.join(" ");
    return again.slice(first).every(Boolean) ? sentences.slice(0, first).join(" ") : "";
}

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);

/** Whether two short texts tell one story: more than a third of the words of the shorter one are in the other, and at least four. */
export function tellOneStory(one: string, other: string): boolean {
    const [few, many] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.size - b.size);
    const shared = Array.from(few).filter((word) => many.has(word)).length;
    return shared > 3 && shared > few.size / 3;
}
