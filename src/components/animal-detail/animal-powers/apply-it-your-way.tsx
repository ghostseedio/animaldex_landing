"use client";

import {useCallback, useMemo, useState} from "react";
import {
    type AnimalPower,
    type PowerApplicationResult,
    OFFERED_APPLICATION_DOMAINS,
    POWER_APPLICATION_LIMITS,
    applicationDomainShortlist,
    powerRefusalMessage
} from "@/lib/animal-powers";
import {type SystemDynamicsDomain, domainDisplayTitle} from "@/lib/system-dynamics";
import type {AnimalTrial} from "@/lib/animal-trials";
import {journalAskBrief, journalAskKey, journalAskSuggestions} from "@/lib/animal-trial-ask";
import {AskTrialBridge, useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import {
    type AttachedEvidence,
    EvidencePicker,
    useAttachedEvidence
} from "@/components/animal-detail/animal-powers/power-evidence";
import {fillProfileWords, type PageProfileWords} from "@/lib/page-profile-words";
import {usePageProfileWords} from "@/lib/page-profile-words-context";
/**
 * The written route to a fused Power, ported from iOS `ApplyItYourWayView`:
 * pick where in your life it applies, say what you actually did, and a
 * reviewer decides whether that is this Power's pattern.
 *
 * Since AnimalDex 3.2 an animal's own Power is earned with the animal, one
 * step at a time in its chat (docs/your-step/SPEC.md), so this is no longer a
 * route to it. Fused Powers keep it until they are redone as steps (section
 * 6), minus the locks: whatever the reviewer says, it can be edited and sent
 * again.
 */

const NEON = "#A7F432";
const ORANGE = "#FB923C";

function Band({accent = NEON, children}: {accent?: string; children: React.ReactNode}) {
    return (
        <section
            className="relative flex flex-col gap-2.5 border-b border-white/[0.08] bg-white/[0.03] px-5 py-5"
            style={{boxShadow: `inset 3px 0 0 ${accent}8C`}}
        >
            {children}
        </section>
    );
}

function Eyebrow({children, color}: {children: React.ReactNode; color?: string}) {
    return (
        <p className="text-[10px] font-black uppercase tracking-[0.12em]" style={{color: color ?? "rgba(255,255,255,0.4)"}}>
            {children}
        </p>
    );
}

/** Sends one application to a fused Power's route. Resolves with the verdict, or the code and copy of a refusal. */
export type ApplicationSubmitter = (submission: {
    domain: string;
    account: string;
    evidence: AttachedEvidence;
}) => Promise<
    | {ok: true; result: PowerApplicationResult}
    | {ok: false; status: number; code: string; error: string}
>;

export default function ApplyItYourWay({
    power,
    trial = null,
    onFinished,
    onClose,
    submitApplication,
    words: wordsProp
}: {
    /** The page's `pageProfile` words; else the page's provider, else English. */
    words?: PageProfileWords;
    power: AnimalPower;
    /** The Trial this writing stands in for; null on the Power page. */
    trial?: AnimalTrial | null;
    /**
     * Called with the result once the reviewer has answered, so the caller can
     * refresh the earned state it is showing.
     */
    onFinished: (result: PowerApplicationResult, power: AnimalPower | null) => void;
    onClose: () => void;
    /** Where the application goes: the fused Power's route. */
    submitApplication: ApplicationSubmitter;
}) {
    const providedWords = usePageProfileWords();
    const words = wordsProp ?? providedWords;
    const [selectedDomain, setSelectedDomain] = useState<SystemDynamicsDomain | null>(null);
    const [account, setAccount] = useState("");
    const [isWorking, setIsWorking] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [result, setResult] = useState<PowerApplicationResult | null>(null);
    const [showsAllDomains, setShowsAllDomains] = useState(false);
    /** The server said this Power is already held, so another write-up is not accepted. */
    const [earnedLocally, setEarnedLocally] = useState(false);
    const {open: openAsk} = useAskAnimalDex();
    const {
        evidence,
        setEvidence,
        isPreparing: isPreparingEvidence,
        attach: attachEvidence
    } = useAttachedEvidence(setErrorMessage);

    const trimmed = account.trim();
    const hasEnough = trimmed.length >= POWER_APPLICATION_LIMITS.minCharacters;
    const isApproved = result?.verdict === "approved";
    const isRevisable = result?.verdict === "needs_more";
    const holdsPower = power.isEarned || earnedLocally || isApproved;
    const journalDomain = selectedDomain ?? power.suggestedDomains[0] ?? "HUMAN_BEHAVIOR";
    const journalDomainTitle = domainDisplayTitle(journalDomain);

    // The shortlist, then everything, once More is tapped. A domain the person
    // already picked is always visible, so collapsing cannot hide their choice.
    const visibleDomains = useMemo(() => {
        if (showsAllDomains) return OFFERED_APPLICATION_DOMAINS;
        const shortlist = applicationDomainShortlist(power);
        if (selectedDomain && !shortlist.includes(selectedDomain)) shortlist.push(selectedDomain);
        return shortlist;
    }, [power, selectedDomain, showsAllDomains]);

    const submit = useCallback(async () => {
        if (!selectedDomain) return;
        if (!evidence) {
            setErrorMessage(powerRefusalMessage("evidence_required"));
            return;
        }
        setIsWorking(true);
        setErrorMessage(null);
        try {
            const outcome = await submitApplication({domain: selectedDomain, account: trimmed, evidence});
            if (!outcome.ok) {
                // Already held: nothing to send again, and nothing was spent.
                if (outcome.code === "already_earned") {
                    setEarnedLocally(true);
                    return;
                }
                setErrorMessage(outcome.error);
                return;
            }
            setResult(outcome.result);
            onFinished(outcome.result, null);
        } catch {
            setErrorMessage(words.applySendFailed);
        } finally {
            setIsWorking(false);
        }
    }, [evidence, onFinished, selectedDomain, submitApplication, trimmed, words.applySendFailed]);

    const actionTitle = holdsPower
        ? words.applyActionDone
        : !selectedDomain
            ? words.applyActionPick
            : result ? words.applyActionAgain : words.applyActionSend;
    const isDisabled = holdsPower
        ? false
        : isWorking || isPreparingEvidence || !selectedDomain || !hasEnough || !evidence;
    const needsEvidenceHint = !holdsPower && Boolean(selectedDomain) && hasEnough && !evidence;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={words.applyTitle}
            className="fixed inset-0 z-[59] flex flex-col bg-black"
        >
            <header className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3">
                <span className="text-[10px] font-black uppercase tracking-[0.13em] text-white/55">{words.applyTitle}</span>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={words.close}
                    className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-white"
                >
                    ✕
                </button>
            </header>

            {/* While this sheet is open, Ask AnimalDex helps with the writing. */}
            <AskTrialBridge
                trialContext={journalAskBrief({power, trial, domainTitle: journalDomainTitle})}
                trialKey={journalAskKey(power.speciesProfileId, trial)}
                name={trial?.speciesDisplayName ?? power.speciesDisplayName}
            />

            <div className="min-h-0 flex-1 overflow-y-auto">
                <section className="flex flex-col gap-2 border-b border-white/[0.08] bg-white/[0.025] px-5 pb-[22px] pt-[18px]">
                    <Eyebrow color={NEON}>{power.speciesDisplayName}</Eyebrow>
                    <h2 className="font-display text-3xl font-black leading-tight text-white">{power.principleName}</h2>
                    {power.coreLesson ? (
                        <p className="text-sm leading-6 text-white/60">{power.coreLesson}</p>
                    ) : null}
                    {trial ? (
                        <>
                            <p className="mt-1 text-sm font-semibold leading-6 text-white">{trial.title}</p>
                            <p className="text-[10px] text-white/40">{words.applyWriteInstead}</p>
                        </>
                    ) : null}
                </section>

                {holdsPower && !(isApproved && result) ? (
                    <Band>
                        <span aria-hidden="true" className="text-3xl" style={{color: NEON}}>✓</span>
                        <Eyebrow color={NEON}>{words.applyAlreadyEarned}</Eyebrow>
                        <p className="text-sm leading-6 text-white">{words.applyAlreadyEarnedBody}</p>
                    </Band>
                ) : isApproved && result ? (
                    <Band>
                        <span aria-hidden="true" className="text-3xl" style={{color: NEON}}>✓</span>
                        <Eyebrow color={NEON}>{words.applyPowerEarned}</Eyebrow>
                        <p className="text-2xl font-bold text-white">{power.principleName}</p>
                        {/* The grader's own quote, handed back. Being told the
                            specific thing you did is the whole reward; "approved"
                            is not. */}
                        {result.quotedAction ? (
                            <p className="text-sm font-semibold leading-6 text-white">“{result.quotedAction}”</p>
                        ) : null}
                        <p className="text-xs leading-5 text-white/60">{result.reason}</p>
                        <p className="text-[10px] text-white/40">
                            {fillProfileWords(words.applyDiscovered, {animal: power.speciesDisplayName})}
                        </p>
                    </Band>
                ) : (
                    <>
                        {/* Six choices and a More, not a wall of eighteen. */}
                        <Band>
                            <Eyebrow>{words.applyWhere}</Eyebrow>
                            <div className="flex flex-wrap gap-2">
                                {visibleDomains.map((domain) => {
                                    const selected = selectedDomain === domain;
                                    return (
                                        <button
                                            key={domain}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() => setSelectedDomain(selected ? null : domain)}
                                            className={`min-h-9 rounded-full px-3 text-xs ${selected ? "font-bold text-black" : "bg-black/25 font-medium text-white/60"}`}
                                            style={selected ? {backgroundColor: NEON} : undefined}
                                        >
                                            {domainDisplayTitle(domain)}
                                        </button>
                                    );
                                })}
                            </div>
                            {!showsAllDomains ? (
                                <button
                                    type="button"
                                    onClick={() => setShowsAllDomains(true)}
                                    aria-label={words.applyShowAll}
                                    className="inline-flex min-h-8 w-fit items-center gap-1.5 text-xs font-bold"
                                    style={{color: NEON}}
                                >
                                    {words.applyMore} <span aria-hidden="true">▾</span>
                                </button>
                            ) : null}
                        </Band>

                        {/* Help with the writing itself: how to journal it, what
                            to include, an example in the chosen area. */}
                        <section className="relative flex flex-col gap-3 border-b border-white/[0.08] bg-white/[0.03] px-5 py-5" style={{boxShadow: `inset 3px 0 0 ${NEON}8C`}}>
                            <div className="flex items-center gap-2">
                                <span aria-hidden="true" className="text-xs" style={{color: NEON}}>✦</span>
                                <Eyebrow color={NEON}>{words.applyAskEyebrow}</Eyebrow>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {journalAskSuggestions(journalDomainTitle, trial).map((suggestion) => (
                                    <button
                                        key={suggestion.title}
                                        type="button"
                                        data-ask-open=""
                                        onClick={() => openAsk(suggestion.prompt)}
                                        className="min-h-9 rounded-full border border-white/10 bg-black/25 px-3 text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white"
                                    >
                                        {suggestion.title}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                data-ask-open=""
                                onClick={() => openAsk()}
                                className="flex min-h-11 w-full items-center justify-between border border-white/10 bg-black/25 px-4 text-left text-sm text-white/55"
                            >
                                {words.applyAskHow}
                                <span aria-hidden="true" className="font-black" style={{color: NEON}}>→</span>
                            </button>
                        </section>

                        {selectedDomain ? (
                            <Band>
                                <Eyebrow>{words.applyWhatDidYouDo}</Eyebrow>
                                {/* The prompt asks for the one thing, not for
                                    reflection. People write what they are asked for,
                                    and an account with no action in it cannot be
                                    approved however sincere it is. */}
                                <p className="text-sm leading-6 text-white">{words.applyOneThing}</p>
                                <textarea
                                    value={account}
                                    onChange={(event) => setAccount(event.target.value.slice(0, POWER_APPLICATION_LIMITS.maxCharacters))}
                                    maxLength={POWER_APPLICATION_LIMITS.maxCharacters}
                                    rows={7}
                                    aria-label={words.applyWhatDidYouDo}
                                    className="min-h-[160px] w-full resize-y border border-primary-400/30 bg-black/25 p-2.5 text-sm leading-6 text-white outline-none"
                                />
                                <div className="flex items-center justify-between gap-3">
                                    <span className={`text-[10px] ${hasEnough ? "text-white/40" : "text-orange-400"}`}>
                                        {hasEnough
                                            ? fillProfileWords(words.applyCharacters, {count: trimmed.length})
                                            : fillProfileWords(words.applyAtLeast, {count: POWER_APPLICATION_LIMITS.minCharacters})}
                                    </span>
                                    <span className="text-[10px] text-white/40">{words.applyPosts}</span>
                                </div>
                            </Band>
                        ) : null}

                        {selectedDomain ? (
                            <Band>
                                <Eyebrow>{words.applyAddMedia}</Eyebrow>
                                <p className="text-sm leading-6 text-white">
                                    {words.applyAddMediaBody}
                                </p>
                                <EvidencePicker
                                    evidence={evidence}
                                    onRemove={() => setEvidence(null)}
                                    onPick={(file) => void attachEvidence(file)}
                                    isPreparing={isPreparingEvidence}
                                    disabled={isWorking}
                                />
                            </Band>
                        ) : null}

                        {result ? (
                            <Band accent={isRevisable ? NEON : ORANGE}>
                                <Eyebrow color={isRevisable ? NEON : ORANGE}>{isRevisable ? words.applyAlmost : words.applyNotYet}</Eyebrow>
                                <p className="text-sm leading-6 text-white">{result.reason}</p>
                                {/* Nothing is locked: saying so is what stops people
                                    writing defensively. */}
                                <p className="text-[10px] text-white/60">{words.applyEditFree}</p>
                            </Band>
                        ) : null}
                    </>
                )}

                <div className="h-6" />
            </div>

            <div className="border-t border-white/[0.08] bg-black/80 px-[18px] py-3 backdrop-blur">
                {errorMessage ? (
                    <p className="mb-2 text-center text-[10px] text-orange-400">{errorMessage}</p>
                ) : needsEvidenceHint ? (
                    <p className="mb-2 text-center text-[10px] text-white/60">{words.applyAddMediaHint}</p>
                ) : null}
                <button
                    type="button"
                    onClick={() => {
                        if (holdsPower) onClose();
                        else void submit();
                    }}
                    disabled={isDisabled}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full text-base font-black text-black/90 disabled:cursor-not-allowed"
                    style={{backgroundColor: isDisabled ? "rgba(255,255,255,0.14)" : NEON}}
                >
                    {isWorking ? "…" : null}
                    {actionTitle}
                </button>
            </div>
        </div>
    );
}
