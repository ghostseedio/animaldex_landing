import type {CallSpokenWord} from "@/lib/ask-animaldex/call-events";

/** A line said without a sound (the call screen before there is a call): when each word falls, at the pace of calm speech. */
export function silentSpeech(line: string): CallSpokenWord[] {
    let at = 0.25;
    return line.split(/\s+/).filter(Boolean).map((text) => {
        const start = at;
        const end = start + 0.14 + 0.045 * text.length;
        at = end + (/[.,!?;:]$/.test(text) ? 0.28 : 0.05);
        return {text, start, end};
    });
}

/** How loud it would be at that moment, for the model's mouth: open and shut with each word's beats; silent between them and after. */
export function silentSpeechDecibels(words: readonly CallSpokenWord[], seconds: number | null): number {
    const word = seconds === null ? undefined : words.find(({start, end}) => start <= seconds && seconds < end);
    if (!word || seconds === null) return -120;
    const beats = Math.max(1, Math.round(word.text.length / 3));
    return -46 + 30 * Math.abs(Math.sin(Math.PI * beats * (seconds - word.start) / (word.end - word.start)));
}
