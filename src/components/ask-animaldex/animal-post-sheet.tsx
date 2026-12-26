"use client";

/**
 * ANIMAL-POST, the sending side (owner idea 2026-12-19; contract `animal-post/CONTRACT.md`): "Send a message through <Name>" in the
 * person's own animal's chat. A sheet in the chat's panel: the friends their animal could write to (icon and who they belong to; one
 * with an unread note from them waits, disabled), then a short note (280 characters) that the animal says in its own words. When the
 * person has not turned on "Animals can carry messages for me", the sheet offers that switch first. Every refusal is told kindly, with
 * the server's own sentence where it sends one.
 */

import React, {useEffect, useRef, useState} from "react";
import {fillWords} from "@/lib/companion-bond";
import type {ArkPostWords} from "@/lib/ark-animal-post-words";
import {
    ANIMAL_POST_NOTE_MAX,
    animalPostFriendLabel,
    animalPostLeftToday,
    animalPostNoteState,
    animalPostSendProblem,
    type AnimalPostFriendRow,
    type AnimalPostFriends,
    type AnimalPostSettings
} from "@/lib/ark-animal-post";
import {AnimalPostFriendIcon} from "@/components/ask-animaldex/animal-post-block";
import {sendAnimalPost, setAnimalPostSettings} from "@/components/ask-animaldex/use-animal-post";
import {AnimalPostSwitch} from "@/components/ask-animaldex/animal-post-settings";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const ACCENT_BUTTON = `inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-primary-400 px-5 text-sm font-black text-black transition-colors hover:bg-primary-300 disabled:opacity-50 ${FOCUS}`;
const QUIET_BUTTON = `inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/12 px-4 text-sm font-semibold text-ink-200 transition-colors hover:text-white disabled:opacity-50 ${FOCUS}`;

export default function AnimalPostSheet({captureId, name, words, data, onSettings, onSent, onClose, onOff, placement = "panel"}: {
    /** The person's own card, whose animal carries the note. */
    captureId: string;
    /** Its name: "Send a message through {name}". */
    name: string;
    words: ArkPostWords;
    /** The friends read (`friends_v1`) the entry was drawn from. */
    data: AnimalPostFriends;
    /** A switch was turned on here: the page's copy of the settings follows. */
    onSettings: (settings: AnimalPostSettings) => void;
    /** A note went to this friend (their animal's id): the page's copy of the list follows. */
    onSent: (animalId: string) => void;
    onClose: () => void;
    /** The server said `off`: the whole feature goes. */
    onOff: () => void;
    placement?: "panel" | "page";
}) {
    const [settings, setSettings] = useState(data.settings);
    const [friends, setFriends] = useState<AnimalPostFriendRow[]>(data.friends);
    const [picked, setPicked] = useState<AnimalPostFriendRow | null>(null);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [sent, setSent] = useState(false);
    const fieldRef = useRef<HTMLTextAreaElement | null>(null);
    useEffect(() => {
        if (picked) fieldRef.current?.focus();
    }, [picked]);

    const title = fillWords(words.menuSend, {name});
    const left = animalPostLeftToday(settings);
    const noteState = animalPostNoteState(note);

    const turnOn = async (enabled: boolean) => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const next = await setAnimalPostSettings({enabled});
        setBusy(false);
        if (!next) {
            setProblem(words.failed);
            return;
        }
        setSettings(next);
        onSettings(next);
    };

    const send = async () => {
        if (!picked || !noteState.canSend || busy) return;
        setBusy(true);
        setProblem(null);
        const result = await sendAnimalPost({captureId, toAnimalId: picked.animalId, note: noteState.text});
        setBusy(false);
        if (result.ok) {
            setSent(true);
            setNote("");
            // That friend's person has not read it yet, so they wait now; and today's count is one up.
            setFriends((current) => current.map((friend) => (friend.animalId === picked.animalId ? {...friend, waiting: true} : friend)));
            setSettings((current) => ({...current, sentToday: current.sentToday + 1}));
            onSent(picked.animalId);
            return;
        }
        const reason = animalPostSendProblem(result, words, name);
        if (reason.kind === "off") {
            onOff();
            return;
        }
        if (reason.kind === "enable") {
            // The switch was off after all (turned off elsewhere): back to the first step.
            setSettings((current) => ({...current, enabled: false}));
            setPicked(null);
        }
        setProblem(reason.text);
    };

    return (
        <div
            className={`${placement === "panel" ? "absolute pb-[var(--chat-foot,0px)]" : "fixed"} inset-0 z-[70] flex flex-col justify-end bg-canvas-950/70`}
            onClick={busy ? undefined : onClose}
            data-testid="animal-post-sheet"
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className={`flex max-h-[85%] w-full flex-col border-t border-white/12 bg-canvas-900 pb-5 ${placement === "page" ? "mx-auto max-w-lg sm:mb-[max(1.5rem,10vh)] sm:border" : ""}`}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                    if (event.key === "Escape" && !busy) {
                        event.stopPropagation();
                        onClose();
                    }
                }}
            >
                <div className="flex h-12 shrink-0 items-center gap-3 border-b border-white/[0.08] px-4">
                    <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-white">{title}</h2>
                    <button type="button" onClick={onClose} disabled={busy} className="text-sm font-semibold text-ink-300 transition-colors hover:text-white disabled:opacity-40">
                        {words.close}
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    {sent ? (
                        <div className="flex flex-col items-start gap-3 px-4 pt-4">
                            <p className="text-sm font-semibold leading-6 text-primary-200" role="status" data-testid="animal-post-sheet-sent">{fillWords(words.sent, {name})}</p>
                            <button type="button" onClick={onClose} className={QUIET_BUTTON}>{words.close}</button>
                        </div>
                    ) : !settings.enabled ? (
                        // The first step: the switch that lets animals carry messages at all.
                        <div className="flex flex-col gap-2 pt-1" data-testid="animal-post-enable">
                            <div className="border-b border-white/10">
                                <AnimalPostSwitch title={words.enableTitle} detail={words.enableSheetDetail} value={false} disabled={busy} onChange={(value) => void turnOn(value)} />
                            </div>
                            {problem ? <p className="px-4 text-xs font-semibold leading-5 text-amber-300" role="alert">{problem}</p> : null}
                        </div>
                    ) : picked ? (
                        <form
                            className="flex flex-col gap-2 px-4 pt-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void send();
                            }}
                        >
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                                <AnimalPostFriendIcon friend={picked} size={28} />
                                <span className="min-w-0 truncate">{animalPostFriendLabel(picked, words)}</span>
                            </div>
                            <textarea
                                ref={fieldRef}
                                value={note}
                                rows={4}
                                maxLength={ANIMAL_POST_NOTE_MAX}
                                onChange={(event) => setNote(event.target.value)}
                                placeholder={words.notePlaceholder}
                                aria-label={words.notePlaceholder}
                                disabled={busy}
                                className="w-full resize-none border border-white/12 bg-white/[0.05] px-3.5 py-3 text-[15px] leading-6 text-white outline-none transition-colors placeholder:text-white/35 focus:border-primary-300/50"
                            />
                            <p className="text-xs leading-5 text-ink-400">{fillWords(words.willSay, {name})}</p>
                            {problem ? <p className="text-xs font-semibold leading-5 text-amber-300" role="alert" data-testid="animal-post-problem">{problem}</p> : null}
                            <div className="flex items-center gap-2 pt-1">
                                <button type="submit" disabled={!noteState.canSend || busy} className={ACCENT_BUTTON} data-testid="animal-post-sheet-send">
                                    {busy ? words.sending : words.send}
                                </button>
                                <button type="button" onClick={() => { setPicked(null); setProblem(null); }} disabled={busy} className={QUIET_BUTTON}>{words.cancel}</button>
                                <span className="ml-auto text-[11px] tabular-nums text-ink-400" aria-hidden="true">{noteState.length}/{ANIMAL_POST_NOTE_MAX}</span>
                            </div>
                        </form>
                    ) : (
                        <div className="flex flex-col gap-1 pt-3">
                            {friends.length === 0 ? (
                                <p className="px-4 pb-2 text-sm leading-6 text-ink-300" data-testid="animal-post-no-friends">{fillWords(words.noFriends, {name})}</p>
                            ) : (
                                <>
                                    <p className="px-4 pb-1 text-xs font-bold uppercase tracking-[0.06em] text-ink-400">{words.pickFriend}</p>
                                    <ul className="flex flex-col">
                                        {friends.map((friend) => (
                                            <li key={friend.animalId} className="border-b border-white/[0.06] last:border-b-0">
                                                <button
                                                    type="button"
                                                    disabled={friend.waiting || left === 0}
                                                    onClick={() => { setPicked(friend); setProblem(null); }}
                                                    className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors enabled:hover:bg-white/[0.04] disabled:opacity-55 ${FOCUS}`}
                                                    data-testid="animal-post-friend-row"
                                                >
                                                    <AnimalPostFriendIcon friend={friend} size={36} />
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-semibold text-white">{animalPostFriendLabel(friend, words)}</span>
                                                        {friend.waiting ? <span className="block text-[11px] leading-4 text-ink-400">{words.waiting}</span> : null}
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                            {left === 0 ? (
                                <p className="px-4 pt-2 text-xs font-semibold leading-5 text-amber-300">{words.dailyLimit}</p>
                            ) : friends.length > 0 ? (
                                <p className="px-4 pt-2 text-[11px] leading-4 text-ink-400" data-testid="animal-post-left">{fillWords(words.leftToday, {n: left})}</p>
                            ) : null}
                            {friends.some((friend) => friend.waiting) ? <p className="px-4 text-[11px] leading-4 text-ink-400">{words.waitingNote}</p> : null}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
