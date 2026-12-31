"use client";

/**
 * What this animal can do, on the public Talk chat (docs/rich-chat/SPEC.md,
 * section 4.4): a quiet row of chips under its card, no caption. Its Trials
 * are public, opened in the thread as the animal's own Trials section, a tap
 * on a loop enlarging it in place. Since Nov 1 2026 a public chat sets steps
 * too (web only), so "Your step" says so, unlocked; debates still belong to
 * the app's own animals: one locked chip, one honest line and the one action
 * it needs, the app, where they capture one of their own (an account alone
 * unlocks none: UX pass JRN-6, WEB-19). Talk itself is the message bar under
 * it, not a chip (visual first, no noise, 2026-11-01). Never a modal, never a
 * nag. First of them, since 2026-12-30, the one question every animal can
 * answer: its lesson in the simplest words. It is sent as the person's own.
 */

import {useEffect, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {AskSpecialBubble} from "@/components/ask-animaldex/ask-messenger";
import {AskTrialsSection} from "@/components/ask-animaldex/ask-special";
import TalkSign from "@/components/ask-animaldex/talk-sign";
import {useTrialMotionCaptionLanguage} from "@/components/trial-motion/use-trial-motion-storyboard";
import {rememberStorePlacement} from "@/lib/store-links";
import {talkCapabilityAction} from "@/lib/ask-animaldex/talk";
import {entryHidden} from "@/lib/hidden-entry-points";
import {fillWords, type CompanionWords} from "@/lib/companion-bond";
import type {AnimalTrial} from "@/lib/animal-trials";
import type {TalkCapabilityWords} from "@/lib/ask-animaldex/talk";

type Capability = "trials" | "step" | "app";

export default function TalkCapabilities({
    name,
    animalName,
    faceUrl,
    speciesProfileId,
    signedIn,
    words,
    companionWords,
    appHref,
    onLesson = null,
    trialsHidden = false,
    busy = false,
    onReveal
}: {
    /** As the chat calls it. */
    name: string;
    /** The species, for "Catch a {animal}". */
    animalName: string;
    faceUrl: string | null;
    speciesProfileId: string | null;
    signedIn: boolean;
    words: TalkCapabilityWords;
    companionWords: CompanionWords;
    appHref: string;
    /** Asks for its lesson in simple words. Null where it has none, where it was asked for, or where nothing can be sent. */
    onLesson?: (() => void) | null;
    /** Its Trials were made for a lesson its page no longer has. */
    trialsHidden?: boolean;
    /** An answer is being written: nothing can be sent until it ends. */
    busy?: boolean;
    /** Something opened here: the thread shows it, rather than staying on its newest message. */
    onReveal?: (element: HTMLElement) => void;
}) {
    const [open, setOpen] = useState<Capability | null>(null);
    const captionLanguage = useTrialMotionCaptionLanguage();
    const [trials, setTrials] = useState<AnimalTrial[] | null>(null);
    useEffect(() => setTrials(null), [speciesProfileId]);
    useEffect(() => {
        if (open !== "trials" || trials !== null) return;
        if (!speciesProfileId) {
            setTrials([]);
            return;
        }
        let cancelled = false;
        void fetch(`/api/app/animal-trials?speciesProfileId=${encodeURIComponent(speciesProfileId)}${captionLanguage ? `&lang=${captionLanguage}` : ""}`, {
            headers: {Accept: "application/json"}
        })
            .then((response) => (response.ok ? response.json() : null))
            .then((payload: {trials?: AnimalTrial[]} | null) => {
                if (!cancelled) setTrials(payload && Array.isArray(payload.trials) ? payload.trials : []);
            })
            .catch(() => {
                if (!cancelled) setTrials([]);
            });
        return () => {
            cancelled = true;
        };
    }, [open, trials, speciesProfileId, captionLanguage]);

    const toggle = (capability: Capability) => setOpen((current) => (current === capability ? null : capability));
    const rootRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (open && rootRef.current) onReveal?.(rootRef.current);
    }, [open, onReveal]);
    const viewer = {signedIn};
    /** Debates' one action: the app, where they capture one of their own. */
    const appPanel = () => {
        talkCapabilityAction("debates", viewer);
        return (
            <div className="mx-auto flex max-w-[30rem] flex-col items-center gap-2 px-4 pt-3 text-center" data-testid="talk-capability-app-panel">
                <p className="text-[13px] leading-5 text-ink-200">{fillWords(words.capDebatesInApp, {animal: name})}</p>
                <Link
                    href={appHref}
                    onClick={() => rememberStorePlacement("page_talk")}
                    className="inline-flex min-h-9 items-center rounded-full bg-primary-400 px-4 text-xs font-black text-canvas-950 transition-colors hover:bg-primary-300 active:bg-primary-500"
                >
                    {words.getApp}
                </Link>
            </div>
        );
    };

    const trialAction = {label: words.getApp, href: appHref, note: fillWords(words.catchForTrials, {animal: animalName})};

    return (
        <div ref={rootRef} className="flex scroll-mt-3 flex-col pt-2" data-testid="talk-capabilities">
            {/* One scrolling row of starter chips under the contact card (DESIGN.md section 3), never a second line. */}
            <div className="-mx-4 overflow-x-auto [scrollbar-width:none]" role="group" aria-label={fillWords(words.capabilities, {name})}>
                {/* (Centred by its margins: a centred flex row that is too wide would lose its first chip on the left.) */}
                <div className="flex w-max gap-1.5 px-4 sm:mx-auto">
                    {onLesson ? <CapabilityChip icon={<TalkSign kind="lesson" />} label={words.capLesson} onClick={onLesson} disabled={busy} testId="talk-capability-lesson" /> : null}
                    {trialsHidden ? null : <CapabilityChip icon={<FlagIcon />} label={fillWords(words.capTrials, {animal: name})} pressed={open === "trials"} onClick={() => toggle("trials")} testId="talk-capability-trials" />}
                    {trialsHidden ? null : <CapabilityChip icon={<StepIcon />} label={words.capStep} pressed={open === "step"} onClick={() => toggle("step")} testId="talk-capability-step" />}
                    {/* 3.4 R9: Debates hidden (nobody used them); the chip and its app panel go with them. */}
                    {entryHidden("debates") ? null : <CapabilityChip icon={<LockIcon />} label={words.capDebates} quiet pressed={open === "app"} onClick={() => toggle("app")} title={words.locked} testId="talk-capability-app" />}
                </div>
            </div>
            {open === "step" ? (
                <p className="mx-auto max-w-[30rem] px-4 pt-3 text-center text-[13px] leading-5 text-ink-200" data-testid="talk-capability-step-panel">
                    {fillWords(words.capStepHere, {animal: name})}
                </p>
            ) : null}
            {open === "app" ? appPanel() : null}
            {open === "trials" ? (
                // Its Trials, as the animal's own section, under its card.
                <div className="pt-4" data-testid="talk-trials">
                    <AskSpecialBubble avatarUrl={faceUrl}>
                        {trials !== null && trials.length === 0 ? (
                            <p className="text-[13px] leading-5 text-white/70">{words.noTrials}</p>
                        ) : (
                            <AskTrialsSection
                                name={name}
                                words={companionWords}
                                trials={trials}
                                currentFrequency={null}
                                working={null}
                                problem={null}
                                disabled={false}
                                onPick={() => undefined}
                                publicAction={trialAction}
                            />
                        )}
                    </AskSpecialBubble>
                </div>
            ) : null}
        </div>
    );
}

function CapabilityChip({icon, label, quiet = false, pressed, onClick, disabled = false, title, testId}: {
    icon: ReactNode;
    label: string;
    quiet?: boolean;
    pressed?: boolean;
    onClick: () => void;
    disabled?: boolean;
    title?: string;
    testId?: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-pressed={pressed}
            title={title}
            data-testid={testId}
            className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold leading-4 transition-colors active:opacity-70 disabled:opacity-50 ${
                pressed
                    ? "border-primary-300/55 bg-primary-400/[0.12] text-white"
                    : quiet
                        ? "border-white/10 bg-transparent text-ink-300 hover:border-white/20 hover:text-white"
                        : "border-white/12 bg-white/[0.05] text-white hover:border-primary-300/40 active:bg-white/10"
            }`}
        >
            <span className={`shrink-0 ${quiet ? "text-ink-400" : "text-primary-300"}`}>{icon}</span>
            {label}
        </button>
    );
}

function icon(path: ReactNode) {
    return (
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {path}
        </svg>
    );
}

const FlagIcon = () => icon(<path d="M5 17.5V3m0 1h9l-1.6 3.2L14 10.5H5" />);
const LockIcon = () => icon(<path d="M5.5 9h9v7.5h-9ZM7.5 9V6.5a2.5 2.5 0 0 1 5 0V9" />);
const StepIcon = () => icon(<path d="M3.5 15.5h4v-4h4v-4h5" />);
