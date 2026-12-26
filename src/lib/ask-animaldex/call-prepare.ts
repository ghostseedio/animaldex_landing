/**
 * What a call does ahead of the answer, as rules (the calls contract's, the same in the apps): when the page asks the server to look
 * things up (`call_prepare`), when the animal's soft "Hmm" plays, and which of its takes the page keeps.
 */

/** Once per turn, at its first word. */
export class CallPrepareRules {
    private asked = false;

    /** A turn was sent: the next one's first word asks again. */
    turnSent(): void {
        this.asked = false;
    }

    firstWord(now: {words: string; muted: boolean; answering: boolean; wentOn: boolean}): boolean {
        // Not while an answer is being written or spoken (that turn isn't finished), and not again when they go on talking.
        if (this.asked || now.muted || now.answering || now.wentOn || !now.words.trim()) return false;
        this.asked = true;
        return true;
    }
}

/** How many words were said, also in languages written without spaces. */
export function callWordCount(words: string): number {
    if (typeof Intl.Segmenter !== "function") return words.split(/\s+/).filter(Boolean).length;
    return Array.from(new Intl.Segmenter(undefined, {granularity: "word"}).segment(words)).filter((part) => part.isWordLike).length;
}

export function humPlays(now: {
    words: string;
    /** A tap on a card or a button, not speech. */
    tapped: boolean;
    muted: boolean;
    reconnecting: boolean;
    answerStarted: boolean;
    /** The server's word on this call; not heard yet is no. */
    humOn: boolean;
    takes: number;
}): boolean {
    return now.humOn && now.takes > 0 && !now.tapped && !now.muted && !now.reconnecting && !now.answerStarted && callWordCount(now.words) >= 3;
}

/** Which take plays: another than last time, when there is more than one. */
export function nextHumTake(takes: number, last: number, random: () => number = Math.random): number {
    if (takes <= 1) return 0;
    if (last < 0 || last >= takes) return Math.floor(random() * takes);
    return (last + 1 + Math.floor(random() * (takes - 1))) % takes;
}

/**
 * "Hmm" as recognizers write it, in the scripts they write it in (the apps' `isHum`: its noises and its hums). Some of these are also a
 * yes, so they are left out only while the animal's own "Hmm" may still be in the room.
 */
const HUMS = new Set([
    "um", "umm", "uh", "uhh", "uhm", "er", "erm", "hm", "hmm", "hmmm", "mm", "mmm", "mhm", "mmhmm", "ah", "ahh", "aah", "eh", "oh", "ooh",
    "ha", "hah", "haha", "hahaha", "heh", "hehe", "ahem", "achoo", "atchoo", "psst", "shh", "shhh", "tsk", "pfft", "ugh",
    "うん", "ん", "んー", "うーん", "ふん", "嗯", "唔", "哼", "음", "흠", "응", "хм", "гм", "мм", "हम्म", "हूं", "हूँ", "हम", "هم", "همم", "امم",
    "อืม", "อือ", "ฮึม", "হুম", "hum", "hem", "ehm"
]);

/** Nothing but such sounds. */
export function isHum(heard: string): boolean {
    const said = heard.toLowerCase().split(/[^\p{L}\p{M}ー]+/u).filter(Boolean);
    return said.length > 0 && said.every((word) => HUMS.has(word));
}

export type CallHumTakes = {voice: string; sample_rate: number; takes: string[]};
export type CallPrepareReply = {prepared?: boolean; hum_on?: boolean; hum?: CallHumTakes} | null;
/** Sends `call_prepare`; null where it was not sent or had no answer. */
export type CallPrepare = (wantsHum: boolean, signal: AbortSignal) => Promise<CallPrepareReply>;

export const CALL_HUMS_KEPT = 60;

/** The keys to let go of, oldest first, so that at most `most` animals stay. */
export function humsToDrop(kept: Array<{key: string; at: number}>, most = CALL_HUMS_KEPT): string[] {
    return [...kept].sort((a, b) => a.at - b.at).slice(0, Math.max(0, kept.length - most)).map((one) => one.key);
}
