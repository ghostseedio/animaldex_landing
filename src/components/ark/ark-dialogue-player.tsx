"use client";

/**
 * One overheard conversation (ark-talk-others DESIGN §6, §7.2): always
 * readable, and heard line by line once its voices exist. The first listener
 * asks for the voices and everyone hears them after. A sheet over the Ark on
 * a phone, a window on a wide screen.
 */

import {useCallback, useEffect, useRef, useState} from "react";
import Link from "next/link";
import {usePathname, useRouter} from "next/navigation";
import {createPortal} from "react-dom";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {arkIconUrl} from "@/ark-scene/placeholder-icon";
import {useDialoguePlayer} from "@/components/ark/use-dialogue-player";
import {
    arkDialogueArtSlug,
    arkDialogueAskable,
    arkDialogueHeading,
    arkDialoguePlayable,
    arkDialoguePrice,
    arkDialogueRefusal,
    arkDialogueSpeakerNames,
    decodeArkDialogue,
    decodeArkDialogueQuote,
    decodeArkDialogueUnlock,
    type ArkDialogue,
    type ArkDialogueQuote,
    type ArkDialogueWords
} from "@/lib/ark-dialogue";
import {getLocalePath} from "@/lib/site";

const POLL_MS = 3000;
const POLLS = 30;

async function readJson(url: string, init?: RequestInit): Promise<{status: number; body: Record<string, unknown> | null}> {
    try {
        const response = await fetch(url, {cache: "no-store", ...init});
        return {status: response.status, body: await response.json().catch(() => null)};
    } catch {
        return {status: 0, body: null};
    }
}

export default function ArkDialoguePlayer({id, locale, words, hear, onClose}: {
    id: string;
    locale: string;
    words: ArkDialogueWords;
    /** Opened by "Hear it": start by itself if the browser lets it. */
    hear: boolean;
    onClose: () => void;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const [dialogue, setDialogue] = useState<ArkDialogue | null>(null);
    const [failed, setFailed] = useState(false);
    const [quote, setQuote] = useState<ArkDialogueQuote | "signin" | null>(null);
    const [asking, setAsking] = useState(false);
    const [waiting, setWaiting] = useState<"no" | "yes" | "long">("no");
    const [refusal, setRefusal] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const requestId = useRef<string | null>(null);
    const wantsSound = useRef(hear);
    const panel = useRef<HTMLDivElement | null>(null);
    const {status, line, word, play, pause} = useDialoguePlayer(dialogue);

    const load = useCallback(async () => {
        const {body} = await readJson(`/api/ark/dialogues/${encodeURIComponent(id)}`);
        const read = body?.available ? decodeArkDialogue(body.data) : null;
        if (read) setDialogue(read);
        return read;
    }, [id]);

    useEffect(() => {
        let live = true;
        setFailed(false);
        load().then((read) => live && !read && setFailed(true));
        return () => {
            live = false;
        };
    }, [load, attempt]);

    // The price of the voices, only for one that has none yet.
    const askable = dialogue ? arkDialogueAskable(dialogue) : false;
    useEffect(() => {
        if (!askable) return;
        let live = true;
        readJson(`/api/ark/dialogues/${encodeURIComponent(id)}/voice`).then(({status: code, body}) => {
            if (!live) return;
            if (code === 401) setQuote("signin");
            else if (body?.available) setQuote(decodeArkDialogueQuote(body.data));
        });
        return () => {
            live = false;
        };
    }, [askable, id]);

    // Being voiced: read it again until the clips are there.
    const voicing = dialogue?.voiceState === "voicing";
    useEffect(() => {
        if (!voicing) {
            setWaiting("no");
            return;
        }
        setWaiting("yes");
        let polls = 0;
        const timer = window.setInterval(() => {
            polls += 1;
            if (polls >= POLLS) {
                window.clearInterval(timer);
                setWaiting("long");
                return;
            }
            void load();
        }, POLL_MS);
        return () => window.clearInterval(timer);
    }, [voicing, load]);

    const playable = dialogue ? arkDialoguePlayable(dialogue) : false;
    useEffect(() => {
        if (!playable || !wantsSound.current) return;
        wantsSound.current = false;
        play();
    }, [playable, play]);

    const unlock = async () => {
        if (quote === "signin") {
            router.push(getLocalePath(locale, `/account?next=${encodeURIComponent(pathname)}`));
            return;
        }
        setAsking(true);
        setRefusal(null);
        // One id until the server answers, so a second tap or a retry is one unlock.
        requestId.current ??= crypto.randomUUID();
        const {status: code, body} = await readJson(`/api/ark/dialogues/${encodeURIComponent(id)}/voice`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({requestId: requestId.current})
        });
        const answer = body?.available ? decodeArkDialogueUnlock(body.data) : null;
        setAsking(false);
        if (code === 401) {
            setQuote("signin");
            return;
        }
        if (!answer) {
            setRefusal(words.failed);
            return;
        }
        requestId.current = null;
        if (!answer.ok) {
            setRefusal(arkDialogueRefusal(answer.reason, words));
            return;
        }
        wantsSound.current = true;
        setDialogue((now) => now && {...now, voiceState: answer.voiceState ?? "voicing"});
        if (answer.voiceState === "voiced") void load();
    };

    // Escape closes this and nothing under it; the page behind does not scroll.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        const before = document.activeElement as HTMLElement | null;
        panel.current?.focus();
        return () => {
            window.removeEventListener("keydown", onKey, true);
            before?.focus?.();
        };
    }, [onClose]);

    useEffect(() => {
        if (line < 0) return;
        panel.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({block: "nearest", behavior: "smooth"});
    }, [line]);

    // In the Ark's full screen only what is inside its frame is drawn.
    const frame = typeof document === "undefined" ? null : document.fullscreenElement ?? document.body;
    if (!frame) return null;
    // Who is who: "Your Great Egret", "Great Egret · Sam", "another Great Egret", "a wild Great Egret", so two of one kind never read as one.
    const pair = dialogue ? arkDialogueHeading(dialogue, words) : words.title;
    const names: Partial<Record<"a" | "b", string>> = dialogue ? arkDialogueSpeakerNames(dialogue, words) : {};
    const button = "w-full bg-primary-400 px-4 py-3 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300 disabled:opacity-60";

    return createPortal(
        // A portal's events still climb React's tree: they stop here, so the card underneath never acts on them.
        <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 sm:items-center"
            onClick={(event) => {
                event.stopPropagation();
                onClose();
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
        >
            <div
                ref={panel}
                role="dialog"
                aria-modal="true"
                aria-label={pair}
                tabIndex={-1}
                data-ark-dialogue={dialogue?.voiceState ?? "loading"}
                onClick={(event) => event.stopPropagation()}
                className="flex max-h-[88dvh] w-full flex-col border-t border-white/10 bg-canvas-950 text-ink-100 outline-none sm:max-h-[80dvh] sm:max-w-[34rem] sm:border"
            >
                <header className="flex items-start gap-3 border-b border-white/10 px-4 py-3">
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[15px] font-bold leading-snug text-white">{pair}</h2>
                        {dialogue ? (
                            <p className="mt-0.5 text-[12px] leading-snug text-ink-300">
                                {dialogue.overheard ? words.labelOverheard : words.labelEvent}
                                {playable && dialogue.lines.some((one) => one.backupVoice) ? <span className="ml-1.5 whitespace-nowrap text-ink-400">· {words.backupVoice}</span> : null}
                            </p>
                        ) : null}
                    </div>
                    <button type="button" onClick={onClose} aria-label={words.close} className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center text-ink-200 hover:text-white">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                </header>

                <ol className="min-h-0 flex-1 overflow-y-auto">
                    {dialogue ? dialogue.lines.map((one, index) => (
                        <li key={one.n} data-line={index} data-speaker={one.speaker} data-mine={one.who.mine ? "" : undefined} aria-current={index === line && status === "playing" ? "true" : undefined} className={`flex gap-3 px-4 py-2.5 transition-colors ${index === line && status !== "done" ? "bg-white/[0.06]" : one.who.mine ? "bg-primary-300/[0.07]" : one.speaker === "b" ? "bg-white/[0.025]" : ""}`}>
                            <span aria-hidden="true" className={`h-10 w-10 shrink-0 rounded-full ${one.who.mine ? "ring-2 ring-primary-300" : ""}`}>
                                <ArkSpeciesIcon src={arkIconUrl(arkDialogueArtSlug(one.species))} size={40} className="h-10 w-10 object-contain" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className={`text-[11px] font-bold uppercase tracking-wide ${one.speaker === "a" ? "text-primary-300" : "text-[#9fb0ff]"}`}>{names[one.speaker] ?? one.species}</p>
                                <p lang="en" className="text-[15px] leading-6">
                                    {index === line && status !== "done" && one.words.length
                                        ? one.words.map((token, at) => (
                                            <span key={at} data-lit={at === word ? "" : undefined} className={at === word ? "text-primary-300" : undefined}>{at ? " " : ""}{token.text}</span>
                                        ))
                                        : one.text}
                                </p>
                            </div>
                        </li>
                    )) : (
                        <li className="px-4 py-8 text-center text-sm text-ink-300">
                            {failed ? (
                                <>
                                    <span className="block">{words.loadFailed}</span>
                                    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-3 border border-white/15 px-4 py-2 font-semibold text-ink-100 hover:text-white">{words.tryAgain}</button>
                                </>
                            ) : words.loading}
                        </li>
                    )}
                </ol>

                {dialogue ? (
                    <footer className="space-y-2 border-t border-white/10 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                        {dialogue.lesson ? (
                            <p className="text-[13px] leading-snug text-ink-200">
                                <span className="font-bold text-white">{words.lesson}: </span>
                                <span lang="en">{dialogue.lesson}</span>
                            </p>
                        ) : null}
                        {playable ? (
                            <button type="button" onClick={status === "playing" ? pause : play} className={button}>
                                {status === "playing" ? words.pause : status === "done" ? words.again : words.play}
                            </button>
                        ) : voicing ? (
                            <p role="status" className="py-2 text-center text-sm text-ink-200">{waiting === "long" ? words.stillMaking : words.making}</p>
                        ) : askable && (quote === "signin" || quote?.available) ? (
                            <>
                                <button type="button" onClick={unlock} disabled={asking} className={button} data-ark-dialogue-unlock="">
                                    {quote === "signin" ? words.signIn : quote.voiced ? words.hearIt : `${words.hearIt} · ${arkDialoguePrice(quote, words)}`}
                                </button>
                                {quote !== "signin" && !quote.voiced ? <p className="text-center text-[12px] text-ink-400">{words.unlockNote}</p> : null}
                            </>
                        ) : null}
                        {refusal ? <p role="alert" className="text-center text-[13px] text-ink-100">{refusal}</p> : null}
                        <p className="text-center">
                            <Link href={getLocalePath(locale, "/ark/overheard")} className="text-[12.5px] font-semibold text-ink-300 underline-offset-4 hover:text-white hover:underline">{words.more}</Link>
                        </p>
                    </footer>
                ) : null}
            </div>
        </div>,
        frame
    );
}
