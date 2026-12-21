"use client";

/**
 * ANIMAL-POST, the receiving side (owner idea 2026-12-19; contract `animal-post/CONTRACT.md`): a note a friend's animal carried to the
 * person's own animal's chat (`animal_messages` kind `ark_post`). Drawn like an Ark story ("From the Ark", opening Ark Lite on the
 * friend) with the friend's icon and its label ("Lenny's Great Egret" / "a Great Egret friend"), and under the message:
 * "Reply through <my animal>" (a small composer; the animal says it in its own words), "Reply yourself" (Direct messages, only when both
 * people allowed it; the first time, a question), and "Report" (with "Also block"). Every word of the answer is the server's; these are
 * only the client's own lines.
 */

import React, {useEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {arkLiteHref} from "@/lib/ark-capture-lives";
import {arkMessageAge} from "@/lib/ark-snap";
import {fillWords} from "@/lib/companion-bond";
import type {ArkPostWords} from "@/lib/ark-animal-post-words";
import {
    ANIMAL_POST_NOTE_MAX,
    animalPostActions,
    animalPostFriendLabel,
    animalPostNoteState,
    animalPostSendProblem,
    type AnimalPostFriend
} from "@/lib/ark-animal-post";
import {
    directAnimalPost,
    noteAnimalPostDirectAnswered,
    noteAnimalPostReported,
    reportAnimalPost,
    sendAnimalPost,
    setAnimalPostSettings,
    useAnimalPostMeta
} from "@/components/ask-animaldex/use-animal-post";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const ACCENT_BUTTON = `inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold leading-4 text-primary-400 disabled:opacity-50 ${FOCUS}`;
const QUIET_BUTTON = `inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/12 px-3.5 text-[12px] font-semibold leading-4 text-ink-200 transition-colors hover:text-white disabled:opacity-50 ${FOCUS}`;

/** The friend's round icon, or a plain disc where it has none. */
export function AnimalPostFriendIcon({friend, size = 22}: {friend: Pick<AnimalPostFriend, "iconUrl">; size?: number}) {
    return friend.iconUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={friend.iconUrl} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 rounded-full bg-white/10 object-cover" style={{width: size, height: size}} />
    ) : (
        <span aria-hidden="true" className="inline-block shrink-0 rounded-full bg-white/10" style={{width: size, height: size}} />
    );
}

const ARK_ICON = (
    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 14h18l-2.2 4.2a2 2 0 0 1-1.8 1.1H7a2 2 0 0 1-1.8-1.1L3 14Z" />
        <path d="M7 14V9.5h10V14" />
        <path d="M12 9.5V5.5M10 5.5h4" />
    </svg>
);

/**
 * "From the Ark" and the friend (its icon and who it belongs to), over a carried message. Asking the server for the friend is brief;
 * until it answers (or without an answer) the label shows alone, as an Ark story's does.
 */
export function AnimalPostLabel({messageId, fromArk, words, createdAt = null, locale = "en", moment = null}: {
    messageId: string | null;
    fromArk: string;
    words: ArkPostWords;
    /** When the message came (ISO): "· 2 hours ago" after the friend (iOS `ArkAnimalPostLabel`, owner 2026-12-21). */
    createdAt?: string | null;
    locale?: string;
    /** The reader's "a moment ago" (under 45 s). */
    moment?: string | null;
}) {
    const meta = useAnimalPostMeta(messageId);
    const friend = meta?.friend ?? null;
    const age = arkMessageAge(createdAt, locale, Date.now(), moment);
    return (
        <div className="mb-1 flex flex-wrap items-center gap-1.5 pl-9" data-testid="animal-post-label" data-kind="ark_post">
            <Link
                href={arkLiteHref(friend?.animalId ?? null)}
                className="inline-flex h-[22px] items-center gap-1 rounded-full bg-primary-400/12 px-2 text-[0.66rem] font-black uppercase tracking-[0.06em] text-primary-200 ring-1 ring-primary-400/25 transition-colors hover:bg-primary-400/20"
            >
                {ARK_ICON}
                {fromArk}
            </Link>
            {friend ? (
                <span className="inline-flex min-h-[22px] max-w-full items-center gap-1.5 rounded-full bg-white/[0.07] py-0.5 pl-0.5 pr-2.5 text-[0.72rem] font-bold text-white/85 ring-1 ring-white/10" data-testid="animal-post-friend">
                    <AnimalPostFriendIcon friend={friend} />
                    <span className="min-w-0 truncate">{animalPostFriendLabel(friend, words)}</span>
                </span>
            ) : null}
            {age ? <span className="text-[0.72rem] font-semibold text-white/55" data-testid="animal-post-age">{`· ${age}`}</span> : null}
        </div>
    );
}

type Mode = null | "reply" | "consent" | "report" | "explain" | "sent";

/**
 * Under a carried message: Reply through <my animal> · Reply yourself · Report. Draws nothing without the server's meta (the feature is
 * off for this person, or the message is not a carried one), and nothing once it was reported.
 */
export function AnimalPostActions({messageId, captureId, name, words, onOpenDirect, onReported}: {
    messageId: string | null;
    /** The person's own card: the animal that carries the answer. */
    captureId: string | null;
    /** My animal's name, for "Reply through {name}". */
    name: string;
    words: ArkPostWords;
    /** Opens the Direct messages thread with this person. */
    onOpenDirect: (userId: string) => void;
    /** After a report (optional: the thread itself reads the kept answer and says "You reported this message."). */
    onReported?: (messageId: string) => void;
}) {
    const meta = useAnimalPostMeta(messageId);
    const [mode, setMode] = useState<Mode>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [note, setNote] = useState("");
    const fieldRef = useRef<HTMLTextAreaElement | null>(null);
    useEffect(() => {
        if (mode === "reply") fieldRef.current?.focus();
    }, [mode]);

    if (!meta || !messageId) return null;
    const actions = animalPostActions(meta);
    if (!actions.report && !actions.reply && !actions.direct) return null;
    const noteState = animalPostNoteState(note);
    const open = (next: Mode) => {
        setProblem(null);
        setMode(mode === next ? null : next);
    };

    const sendReply = async () => {
        if (!noteState.canSend || busy || !captureId) return;
        setBusy(true);
        setProblem(null);
        const result = await sendAnimalPost({captureId, replyTo: meta.postId, note: noteState.text});
        setBusy(false);
        if (result.ok) {
            setNote("");
            setMode("sent");
            return;
        }
        const reason = animalPostSendProblem(result, words, name);
        setProblem(reason.kind === "off" ? words.failed : reason.text);
    };

    const replyYourself = async () => {
        if (actions.direct === "explain") return open("explain");
        if (actions.direct === "consent") return open("consent");
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const outcome = await directAnimalPost(messageId);
        setBusy(false);
        if (outcome.kind === "open") onOpenDirect(outcome.userId);
        else if (outcome.kind === "consent") setMode("consent");
        else if (outcome.kind === "theirs_off") setMode("explain");
        else setProblem(words.failed);
    };

    const answerConsent = async (allowed: boolean) => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const settings = await setAnimalPostSettings({directOk: allowed});
        if (!settings) {
            setBusy(false);
            setProblem(words.failed);
            return;
        }
        noteAnimalPostDirectAnswered(allowed);
        if (!allowed) {
            setBusy(false);
            setMode(null);
            return;
        }
        // Retried at once: the thread opens when their person allowed it too.
        const outcome = await directAnimalPost(messageId);
        setBusy(false);
        if (outcome.kind === "open") {
            setMode(null);
            onOpenDirect(outcome.userId);
        } else if (outcome.kind === "theirs_off") setMode("explain");
        else setProblem(words.failed);
    };

    // iOS's two menu items: "Report" and "Report and block".
    const report = async (block: boolean) => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const done = await reportAnimalPost(messageId, block);
        setBusy(false);
        if (!done) {
            setProblem(words.failed);
            return;
        }
        noteAnimalPostReported(messageId);
        onReported?.(messageId);
    };

    return (
        <div className="mt-1.5 flex flex-col gap-2 pl-9" data-testid="animal-post-actions">
            <div className="flex flex-wrap gap-2">
                {actions.reply && captureId && mode !== "sent" ? (
                    <button type="button" onClick={() => open("reply")} aria-expanded={mode === "reply"} className={ACCENT_BUTTON} data-testid="animal-post-reply-through">
                        {fillWords(words.replyThrough, {name})}
                    </button>
                ) : null}
                {actions.direct ? (
                    <button type="button" onClick={() => void replyYourself()} disabled={busy} className={QUIET_BUTTON} aria-disabled={actions.direct === "explain"} data-testid="animal-post-reply-yourself">
                        {words.replyYourself}
                    </button>
                ) : null}
                {actions.report ? (
                    <button type="button" onClick={() => open("report")} aria-expanded={mode === "report"} className={QUIET_BUTTON} data-testid="animal-post-report">
                        {words.report}
                    </button>
                ) : null}
            </div>

            {mode === "reply" ? (
                <form
                    className="flex flex-col gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void sendReply();
                    }}
                >
                    <textarea
                        ref={fieldRef}
                        value={note}
                        rows={3}
                        maxLength={ANIMAL_POST_NOTE_MAX}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder={words.notePlaceholder}
                        aria-label={words.notePlaceholder}
                        disabled={busy}
                        className="w-full resize-none border border-white/12 bg-white/[0.05] px-3 py-2.5 text-[15px] leading-6 text-white outline-none transition-colors placeholder:text-white/35 focus:border-primary-300/50"
                    />
                    <p className="text-[11px] leading-4 text-ink-400">{fillWords(words.willSay, {name})}</p>
                    <div className="flex items-center gap-2">
                        <button type="submit" disabled={!noteState.canSend || busy} className={ACCENT_BUTTON} data-testid="animal-post-send">
                            {busy ? words.sending : words.send}
                        </button>
                        <button type="button" onClick={() => open("reply")} disabled={busy} className={QUIET_BUTTON}>{words.cancel}</button>
                        <span className="ml-auto text-[11px] tabular-nums text-ink-400" aria-hidden="true">{noteState.length}/{ANIMAL_POST_NOTE_MAX}</span>
                    </div>
                </form>
            ) : null}

            {mode === "sent" ? <p className="text-[13px] font-semibold leading-5 text-primary-200" role="status" data-testid="animal-post-sent">{fillWords(words.sent, {name})}</p> : null}

            {mode === "consent" ? (
                <div className="flex flex-col gap-2 border border-white/10 bg-white/[0.03] px-3.5 py-3" role="group" aria-label={words.directTitle} data-testid="animal-post-consent">
                    <p className="text-sm font-semibold text-white">{words.directTitle}</p>
                    <p className="text-xs leading-5 text-ink-300">{words.directBody}</p>
                    <div className="flex gap-2">
                        <button type="button" onClick={() => void answerConsent(true)} disabled={busy} className={ACCENT_BUTTON}>{words.directAllow}</button>
                        <button type="button" onClick={() => void answerConsent(false)} disabled={busy} className={QUIET_BUTTON}>{words.directNotNow}</button>
                    </div>
                </div>
            ) : null}

            {mode === "explain" ? <p className="text-xs leading-5 text-ink-300" role="status" data-testid="animal-post-theirs-off">{words.directTheirsOff}</p> : null}

            {mode === "report" ? (
                <div className="flex flex-col gap-2 border border-white/10 bg-white/[0.03] px-3.5 py-3" role="group" aria-label={words.reportTitle} data-testid="animal-post-report-panel">
                    <p className="text-sm font-semibold text-white">{words.reportTitle}</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => void report(false)} disabled={busy} className={ACCENT_BUTTON} data-testid="animal-post-report-only">{words.report}</button>
                        <button type="button" onClick={() => void report(true)} disabled={busy} className={ACCENT_BUTTON} data-testid="animal-post-report-block">{words.reportBlock}</button>
                        <button type="button" onClick={() => setMode(null)} disabled={busy} className={QUIET_BUTTON}>{words.cancel}</button>
                    </div>
                </div>
            ) : null}

            {problem ? <p className="text-xs font-semibold leading-5 text-amber-300" role="alert" data-testid="animal-post-problem">{problem}</p> : null}
        </div>
    );
}

/** The reported note's place in the thread: one quiet line with a flag (iOS `ArkAnimalPostHiddenLine`). */
export function AnimalPostReportedLine({text}: {text: string}) {
    return (
        <p className="flex items-center gap-1.5 pl-9 pt-2.5 text-[12px] leading-4 text-white/45" data-testid="animal-post-reported">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
            {text}
        </p>
    );
}
