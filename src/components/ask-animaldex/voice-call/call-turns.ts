/**
 * What becomes of the words said on a call. Most are a turn of the chat. An answer to a question that waits in the chat (a Warmup's, or
 * a yes or no to what the animal offered) is taken there, as a typed one is, and the call says what comes next.
 */

import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import type {CallAsk, CallAskTurn, CallStop} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {CallTurnFailure} from "@/lib/ask-animaldex/call-turn-failure";
import {withoutFirstHalf, withUnanswered} from "@/lib/ask-animaldex/call-retry";
import {createAskMessage} from "@/lib/ask-animaldex/thread";

/** An answer that was taken: what the animal says next, the message that goes to it (the Warmup's result), or why it could not be checked. */
export type CallTaken = {say: string} | {send: string} | {problem: string};

/** Asked with each thing said on a call: null, it is no answer to anything (an ordinary message). */
export type CallHear = (said: string, turn: {
    /** False once they went on speaking: nothing is taken, the whole of it is heard again. */
    alive: () => boolean;
    /** The answer stands from here on: words said after it are the next turn. */
    taken: () => void;
    /** The halves these words hold (`AskMessage.joins`). */
    joins: string[];
}) => Promise<CallTaken | null>;

export type CallSend = (question: string, options?: {
    onCallEvent?: (frame: Record<string, unknown>) => void;
    onCallConnection?: CallAskTurn["onConnection"];
    joins?: readonly string[];
}) => Promise<string | null>;

type CallChat = {
    threadKey: string;
    send: CallSend;
    stop: (keepText?: string, unanswered?: boolean) => void;
    /** Their words are an order to the animal they guide: the typed path. */
    asText?: (() => boolean) | null;
    hear?: CallHear | null;
};

/** One call's turns; `chat` is read at each step, so they always use the chat as it is now. */
export function createCallTurns(chat: () => CallChat): {ask: CallAsk; cancelAsk: (how: CallStop) => void} {
    // The turn whose words are being held against a waiting question.
    let hearing: {wentOn: boolean; closed: boolean} | null = null;
    // The start of what they are saying that was taken as an answer already, and what came of it.
    let already = "";
    let outcome: Promise<CallTaken | null> | null = null;

    const ask: CallAsk = async (words, onEvent, turn) => {
        let said = words;
        let first: Promise<CallTaken | null> | null = null;
        if (turn.wentOn && already && said.startsWith(already)) {
            said = said.slice(already.length).trim();
            first = outcome;
        } else {
            already = "";
            outcome = null;
        }
        let joins: string[] = [];
        const {threadKey} = chat();
        if (turn.wentOn && !first) {
            const rest = withoutFirstHalf(askSessionStore.messages(threadKey));
            joins = rest.joins;
            askSessionStore.replace(threadKey, rest.thread);
        }
        const send = (question: string) => {
            const options = {onCallConnection: turn.onConnection, ...(joins.length > 0 ? {joins} : {})};
            // (A guided animal: its person's words are an order: the typed path, whose reply is then spoken whole.)
            if (chat().asText?.()) return chat().send(question, options);
            return chat().send(question, {...options, onCallEvent: onEvent});
        };
        const go = (taken: CallTaken) => {
            if ("problem" in taken) throw new CallTurnFailure(taken.problem, false);
            return "say" in taken ? taken.say : send(taken.send);
        };

        const now = {wentOn: false, closed: false};
        hearing = now;
        let taken: CallTaken | null = null;
        try {
            if (first) {
                // They spoke on while an answer was being checked: its result goes with what they said.
                const before = await first;
                if (before && "send" in before) said = said ? `${before.send} ${said}` : before.send;
                else if (!said) taken = before;
            } else {
                const hear = chat().hear;
                if (hear) {
                    outcome = hear(said, {alive: () => !now.wentOn, taken: () => { already = words; }, joins}).catch(() => null);
                    taken = await outcome;
                }
            }
        } finally {
            if (hearing === now) hearing = null;
        }
        if (now.wentOn) return null;
        outcome = null;
        already = "";
        if (now.closed) {
            // The call was closed meanwhile: an answer counts, anything else stays as their question, with "Try again".
            if (taken && "send" in taken) void chat().send(taken.send);
            if (!taken && said) {
                const thread = askSessionStore.messages(threadKey);
                askSessionStore.replace(threadKey, [...withUnanswered([...thread, createAskMessage("user", said, {call: true, joins})])]);
            }
            return null;
        }
        if (taken) return go(taken);
        return said ? send(said) : null;
    };

    /** The turn in flight stops: what the animal had said stays in the thread; before it spoke, the question alone (`CallStop`). */
    const cancelAsk = (how: CallStop) => {
        if (hearing) {
            if (how === "taken back") hearing.wentOn = true;
            else hearing.closed = true;
            hearing = null;
            return;
        }
        const {threadKey, stop} = chat();
        if (how !== "keeps") {
            stop(undefined, how === "unanswered");
            const now = askSessionStore.messages(threadKey);
            const left = how === "unanswered" ? withUnanswered(now) : now;
            if (left !== now) askSessionStore.replace(threadKey, [...left]);
            return;
        }
        const thread = askSessionStore.messages(threadKey);
        const replying = [...thread].reverse().find((message) => message.role === "assistant" && message.status === "streaming");
        stop(replying?.text);
    };

    return {ask, cancelAsk};
}
