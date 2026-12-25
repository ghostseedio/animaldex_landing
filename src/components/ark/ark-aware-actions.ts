"use client";

/**
 * ARK-AWARE, what each chip does (SPEC section 1, "Chips"), for the chips under the animal's own line (the host's strip and the chat's
 * thread) and under a chat reply (`done.aware`): one place, so the strip and the chat behave the same.
 *
 *   send     the person's own message to the animal (the normal order path), with the animal they tapped when the chip names one;
 *   client   slow / turn_back: the guide's own controls when this page has them (else nothing); guide_to: start guiding toward that animal;
 *   insist   "Do it anyway": the server's "Okay… if you say so." as the animal's line, the warning quiet for 30 minutes;
 *   lesson   a Warmup in the moment (the chat's own questions, or the strip's), a step accepted the normal way;
 *   skip     "Not now": the server is told, the chips go.
 */

import {
    awareHearBody,
    awareInsistBody,
    awareKeepBody,
    awareSkipBody,
    decodeAwareHear,
    decodeAwareInsist,
    type AwareChip,
    type AwareChipAction,
    type AwareKeepLine,
    awareChipAction
} from "@/lib/ark-aware";
import {awareNow, noteAwareOrder, type AwareChatSink, type AwareFocus} from "@/components/ark/ark-aware-store";
import {browserCardRpc} from "@/lib/ark-cards/reads";
import {supportPeril} from "@/lib/ark-cards/peril";
import {emitAnimalVoice} from "@/lib/ark/animal-voice";

type Fetcher = typeof fetch;

/** One call to the page's own `/api/ark/aware`; null on any failure. */
export async function postAware(body: Record<string, unknown>, fetcher: Fetcher = fetch): Promise<unknown> {
    try {
        const response = await fetcher("/api/ark/aware", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body), cache: "no-store"});
        return response.ok ? await response.json() as unknown : null;
    } catch {
        return null;
    }
}

export async function awareSkip(captureId: string, topic: string, fetcher?: Fetcher): Promise<void> {
    await postAware(awareSkipBody(captureId, topic), fetcher);
}

/** "Do it anyway": the animal's line, or null. */
export async function awareInsist(captureId: string, about: string, fetcher?: Fetcher): Promise<string | null> {
    return decodeAwareInsist(await postAware(awareInsistBody(captureId, about), fetcher));
}

/** What the person said out loud against a question's choices: the choice's index, or null (not an answer). */
export async function awareHear(captureId: string, said: string, choices: readonly string[], question: string, fetcher?: Fetcher): Promise<number | null> {
    return decodeAwareHear(await postAware(awareHearBody(captureId, said, choices, question), fetcher), choices.length);
}

/** Keeps a question and its answer with the chat; not reached, the same lines (the same ids) are sent again, twice at most. */
export async function awareKeep(captureId: string, lines: readonly AwareKeepLine[], fetcher?: Fetcher, waits: readonly number[] = [2_000, 8_000]): Promise<void> {
    const body = awareKeepBody(captureId, lines);
    for (let tries = 0; (await postAware(body, fetcher)) === null && tries < waits.length; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, waits[tries]));
    }
}

/** The step accepted the normal way (the page's `/api/app/steps`, `accept_animal_step_v1`). */
export async function awareAcceptStep(stepId: string, fetcher: Fetcher = fetch): Promise<boolean> {
    try {
        const response = await fetcher("/api/app/steps", {method: "POST", headers: {"Content-Type": "application/json", Accept: "application/json"}, body: JSON.stringify({action: "accept", stepId})});
        if (!response.ok) return false;
        const payload = await response.json().catch(() => null) as {ok?: unknown} | null;
        return payload?.ok === true;
    } catch {
        return false;
    }
}

/** Whatever a chip needs from the place it is drawn in. */
export type AwareChipContext = {
    captureId: string;
    /** The line the chip is under (null: under a chat reply). */
    line: {id: string; topic: string; insist?: string} | null;
    /** The own-card chat, when one is mounted. */
    sink: AwareChatSink | null;
    /** The animal says something short (in the chat's thread, else the strip). */
    say: (text: string) => void;
    /** The chips are used: they go. */
    done: () => void;
    /** A Warmup in the strip (no chat in the way). */
    startQuiz: (speciesProfileId: string) => void;
    /** A small celebration, and the card's level read again. */
    celebrate: () => void;
    /** The chat is not open: open it with this as the first thing sent. */
    openChat: (ask: string, tappedAnimalId?: string | null) => void;
    /** The person's own animal and the page that guides it (when `guide_to` has no guide on this page). */
    guideTo: (animalId: string) => void;
    fetcher?: Fetcher;
};

/** Carries out one chip. Never throws: a chip that cannot do its thing just goes. */
export async function runAwareChip(context: AwareChipContext, chip: AwareChip): Promise<void> {
    const action = awareChipAction(chip);
    if (!action) {
        context.done();
        return;
    }
    try {
        await carryOut(context, action);
    } catch {
        // the chip is used all the same
    }
    context.done();
}

async function carryOut(context: AwareChipContext, action: AwareChipAction): Promise<void> {
    switch (action.type) {
        case "send":
            // AWARE-FIX: an order chip's act goes with its words (`order_act`): the chat takes the order path from it.
            noteAwareOrder(action.orderAct ?? null);
            if (context.sink) context.sink.send(action.text, action.tappedAnimalId ?? null);
            else context.openChat(action.text, action.tappedAnimalId ?? null);
            return;
        case "support": {
            // "You've got this" on the open peril (CONTRACT-PERIL 3.6); the peril card updates itself.
            const rpc = await browserCardRpc();
            if (rpc) await supportPeril(rpc, context.captureId, action.perilK);
            return;
        }
        case "slow":
            awareNow().guide?.slow?.();
            return;
        case "turn_back":
            awareNow().guide?.turnBack?.();
            return;
        case "guide_to":
            context.guideTo(action.animalId);
            return;
        case "insist": {
            const text = await awareInsist(context.captureId, action.about, context.fetcher);
            if (text) context.say(text);
            return;
        }
        case "warmup":
            if (context.sink && context.sink.visible() && context.sink.warmup(action.speciesProfileId)) return;
            context.startQuiz(action.speciesProfileId);
            return;
        case "step":
            if (await awareAcceptStep(action.stepId, context.fetcher)) context.celebrate();
            return;
        case "skip":
            if (context.line) await awareSkip(context.captureId, context.line.topic, context.fetcher);
            return;
        default:
            return;
    }
}

/**
 * The animal's mouth and bubble for a line it says by itself: the talk events a reply sends (the bubbles over its head read them), then
 * quiet once its words are said. `focus`: the Ark's own mouth too, where no chat panel is there to move it.
 */
export function awareTalk(slug: string | null, speciesProfileId: string | null, text: string, focus: AwareFocus | null = null): void {
    const subject = {slug, speciesProfileId};
    const ms = Math.min(9000, 700 + text.length * 55);
    emitAnimalVoice({kind: "talking", active: true, ...subject});
    emitAnimalVoice({kind: "text", chunk: text, ...subject});
    try {
        const scene = focus?.scene() as {setTalking?: (talking: {slug: string; animalId: string; active: boolean} | null) => void; talkText?: (chunk: string) => void} | null | undefined;
        if (scene && focus?.modelSlug && !awareNow().chat) {
            scene.setTalking?.({slug: focus.modelSlug, animalId: focus.animalId, active: true});
            scene.talkText?.(text);
            window.setTimeout(() => scene.setTalking?.(null), ms);
        }
    } catch {
        // the line's card is its bubble
    }
    window.setTimeout(() => emitAnimalVoice({kind: "talking", active: false, ...subject}), ms);
}
