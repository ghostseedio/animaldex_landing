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
