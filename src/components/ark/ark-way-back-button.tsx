"use client";

/**
 * The way back with a Trial, on a dead animal's bar (`lib/ark-way-back.ts`): the orange button and its line, only when the server says
 * so. Read when the bar comes up, when a Trial with this animal was answered, and when the page comes back to the front.
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {useRouter} from "next/navigation";
import {arkLivesStore, useAppLocale} from "@/components/ark/ark-life-tag";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import TalkSign from "@/components/ask-animaldex/talk-sign";
import type {ArkCaptureLife} from "@/lib/ark-capture-lives";
import {createArkWayBackReader, onArkWayBack, takeArkWayBackInChat, type ArkWayBack, type ArkWayBackTrial} from "@/lib/ark-way-back";
import {getLocalePath} from "@/lib/site";

/** The animal's own words in its chat, kept with the thread. */
export async function sayInCardChat(captureId: string, said: string): Promise<void> {
    const [{askSessionStore}, {askThreadKey, createAskMessage}] = await Promise.all([
        import("@/components/ask-animaldex/ask-session-store"),
        import("@/lib/ask-animaldex/thread")
    ]);
    const key = askThreadKey({scope: "species", captureId});
    askSessionStore.replace(key, [...askSessionStore.messages(key), createAskMessage("assistant", said)]);
}

export type ArkWayBackChat = {
    /** Takes the Trial as the open step; why it could not, in words, or null. */
    takeTrial: (trial: ArkWayBackTrial) => Promise<string | null>;
    /** Its Trial is open already: its card stands in the chat. */
    showStep: (stepId: string) => void;
    /** Pressed on the card: taken as soon as the way back is read. */
    takeNow: boolean;
    onTaken: () => void;
};

export default function ArkWayBackButton({captureId, className, chat = null, onOpenChat, onRevived}: {
    captureId: string;
    /** The shape of the bar's own buttons. */
    className: string;
    /** In the animal's chat; elsewhere the button opens that chat first. */
    chat?: ArkWayBackChat | null;
    onOpenChat?: () => void;
    onRevived: (life: ArkCaptureLife | null) => void;
}) {
    const [way, setWay] = useState<ArkWayBack | null>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const router = useRouter();
    const locale = useAppLocale();
    const ask = useAskAnimalDex();
    const latest = useRef({chat, onRevived});
    latest.current = {chat, onRevived};
    const readRef = useRef<() => void>(() => undefined);

    useEffect(() => {
        const reader = createArkWayBackReader({
            captureId,
            onChange: setWay,
            onBack: (life, said) => {
                void sayInCardChat(captureId, said);
                if (life) arkLivesStore()?.put(life);
                else {
                    arkLivesStore()?.forget(captureId);
                    arkLivesStore()?.request(captureId);
                }
                latest.current.onRevived(life);
            }
        });
        const read = () => void reader.read();
        readRef.current = read;
        read();
        const toFront = () => {
            if (document.visibilityState === "visible") read();
        };
        document.addEventListener("visibilitychange", toFront);
        const stop = onArkWayBack(captureId, read);
        return () => {
            reader.close();
            stop();
            document.removeEventListener("visibilitychange", toFront);
        };
    }, [captureId]);

    const take = useCallback(async (trial: ArkWayBackTrial) => {
        const here = latest.current.chat;
        if (!here) {
            onOpenChat?.();
            if (takeArkWayBackInChat(captureId)) return;
            if (ask.subject.captureId?.toLowerCase() === captureId.toLowerCase()) ask.open(undefined, {kind: "wayBack"});
            else router.push(`${getLocalePath(locale, `/app/capture/${captureId}`)}?talk=trial`);
            return;
        }
        setBusy(true);
        setProblem(await here.takeTrial(trial));
        setBusy(false);
        readRef.current();
    }, [ask, captureId, locale, onOpenChat, router]);

    const takeNow = chat?.takeNow ?? false;
    useEffect(() => {
        if (!way) return;
        if (way.kind === "open") latest.current.chat?.showStep(way.stepId);
        if (!takeNow) return;
        latest.current.chat?.onTaken();
        if (way.kind === "button") void take(way.trial);
    }, [way, takeNow, take]);

    if (way?.kind !== "button") return null;
    return (
        <div className="w-full" data-testid="ark-way-back">
            <button
                type="button"
                disabled={busy}
                onClick={() => void take(way.trial)}
                className={`${className} gap-2 border border-[#FF9F0A]/60 text-[#FF9F0A] hover:bg-[#FF9F0A]/10 disabled:opacity-60`}
            >
                <TalkSign kind="lesson" />
                {way.button}
            </button>
            <p className="mt-1.5 text-[13px] leading-5 text-white/55">{problem ?? way.note}</p>
        </div>
    );
}
