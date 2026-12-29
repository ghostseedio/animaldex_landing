"use client";

import {FormEvent, RefObject, useEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import {QuizAnimal, QuizResult, WildProfileRole, quizQuestions, scoreQuiz} from "@/data/what-animal-am-i-quiz";
import {WILD_PROFILE_INTERVIEW_PATH, type whatAnimalAmIPage} from "@/data/what-animal-am-i-page";
import {fillAnswers} from "@/lib/page-answers-words";

type QuizCopy = typeof whatAnimalAmIPage.quiz;
/** The words this quiz writes itself (`waaiQuestionLabel`, `waaiYouAre*`, `waaiArtworkAlt`): the page sends only those. */
type QuizWords = Record<string, string>;

const STORAGE_KEY = "animaldex:what-animal-quiz:v1";

function readStoredAnswers(): Record<string, string> | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") {
            return null;
        }
        const answers = parsed as Record<string, string>;
        const complete = quizQuestions.every((question) =>
            question.answers.some((answer) => answer.id === answers[question.id])
        );
        return complete ? answers : null;
    } catch {
        return null;
    }
}

function writeStoredAnswers(answers: Record<string, string> | null) {
    try {
        if (answers) {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
        } else {
            window.localStorage.removeItem(STORAGE_KEY);
        }
    } catch {
        // Storage is a convenience only; the quiz works without it.
    }
}

function AnimalLinks({animal, copy}: {animal: QuizAnimal; copy: QuizCopy}) {
    return (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm md:text-base">
            <Link href={`/animals/${animal.pageSlug ?? animal.slug}`} underline className="text-primary-200 hover:text-primary-100">
                {copy.speciesLinkLabel}: {animal.name}
            </Link>
            <Link href={`/animal-powers/${animal.slug}`} underline className="text-primary-200 hover:text-primary-100">
                {copy.lessonLinkLabel}
            </Link>
        </div>
    );
}

const ROLE_ACCENTS: Record<WildProfileRole, string> = {
    origin: "text-primary-200",
    apex: "text-amber-300",
    active: "text-violet-300"
};

function RoleCard({role, animal, copy, words}: {role: Exclude<WildProfileRole, "origin">; animal: QuizAnimal; copy: QuizCopy; words: QuizWords}) {
    return (
        <article className="flex flex-col gap-4 rounded-lg border border-line-300 bg-surface-900/70 p-5 sm:flex-row sm:items-start md:p-6">
            <SpeciesArtworkImage
                slug={animal.slug}
                imageFile={animal.artworkFile}
                alt={fillAnswers(words.waaiArtworkAlt, {name: animal.name})}
                className="h-20 w-20 shrink-0 rounded-md border border-line-300"
                sizes="80px"
            />
            <div className="flex min-w-0 flex-col gap-2">
                <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${ROLE_ACCENTS[role]}`}>
                    {copy.roles[role].label} · {copy.roles[role].meaning}
                </p>
                <h4 className="font-display text-2xl font-bold text-white">{animal.name}</h4>
                <p className="text-sm font-semibold text-primary-100">{animal.archetype}</p>
                <p className="text-base leading-7 text-ink-300">{animal.oneLiner}</p>
                <AnimalLinks animal={animal} copy={copy} />
            </div>
        </article>
    );
}

function ResultCard({
    result,
    copy,
    words,
    onRetake,
    headingRef
}: {
    result: QuizResult;
    copy: QuizCopy;
    words: QuizWords;
    onRetake: () => void;
    headingRef: RefObject<HTMLHeadingElement>;
}) {
    const {origin, apex, active} = result;

    return (
        <div className="flex flex-col gap-5" aria-live="polite">
            <article className="overflow-hidden rounded-lg border border-primary-300/40 bg-surface-900/80">
                <div className="grid gap-0 md:grid-cols-[minmax(0,18rem)_1fr]">
                    <SpeciesArtworkImage
                        slug={origin.slug}
                        imageFile={origin.artworkFile}
                        alt={fillAnswers(words.waaiArtworkAlt, {name: origin.name})}
                        className="aspect-[4/3] w-full border-b border-line-300 md:aspect-auto md:min-h-[18rem] md:border-b-0 md:border-r"
                        sizes="(min-width: 768px) 18rem, 100vw"
                    />
                    <div className="flex flex-col gap-4 p-5 md:p-8">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">
                            {copy.resultEyebrow} · {copy.roles.origin.label}
                        </p>
                        <h3
                            ref={headingRef}
                            tabIndex={-1}
                            className="font-display text-3xl font-bold leading-tight text-white focus:outline-none md:text-5xl"
                        >
                            {fillAnswers(/^[AEIOU]/.test(origin.name) ? words.waaiYouAreAn : words.waaiYouAreA, {name: origin.name})}
                        </h3>
                        <p className="text-base font-semibold text-primary-100 md:text-lg">
                            {origin.archetype} <span className="font-normal text-ink-300">— {copy.roles.origin.meaning.toLowerCase()}</span>
                        </p>
                        <p className="text-base leading-7 text-ink-200 md:text-lg md:leading-8">{origin.read}</p>
                        <AnimalLinks animal={origin} copy={copy} />
                    </div>
                </div>
            </article>

            <div className="grid gap-4 lg:grid-cols-2">
                <RoleCard role="apex" animal={apex} copy={copy} words={words} />
                <RoleCard role="active" animal={active} copy={copy} words={words} />
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={onRetake}
                    className="inline-flex min-h-[3rem] items-center justify-center rounded-full border border-primary-200/30 px-6 font-display text-sm font-bold uppercase tracking-[0.12em] text-primary-200 transition-colors hover:border-primary-200/60 hover:bg-primary-400/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-200"
                >
                    {copy.retakeLabel}
                </button>
            </div>

            <div className="rounded-lg border border-line-300 bg-gradient-to-br from-primary-500/14 via-surface-900 to-canvas-900 p-5 text-center md:p-8">
                <h3 className="font-display text-2xl font-bold text-white md:text-3xl">{copy.fullProfileTitle}</h3>
                <p className="mx-auto mt-3 max-w-3xl text-base leading-7 text-ink-200 md:text-lg">{copy.fullProfileDescription}</p>
                <div className="mt-6 flex flex-col items-center gap-4">
                    <Link
                        href={WILD_PROFILE_INTERVIEW_PATH}
                        className="inline-flex min-h-[3rem] items-center justify-center rounded-full bg-primary-400 px-6 font-display text-sm font-bold uppercase tracking-[0.12em] text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-200"
                    >
                        {copy.fullProfileWebLabel}
                    </Link>
                    <p className="text-sm text-ink-300">{copy.fullProfileAppLabel}</p>
                    <StoreLinks variant="text" className="!mt-0" />
                </div>
            </div>
        </div>
    );
}

/** What the ten questions and their forty answers look like, said once on the list. */
const questionsLook = [
    "flex flex-col gap-4",
    "[&_fieldset]:rounded-lg [&_fieldset]:border [&_fieldset]:bg-surface-900/70 [&_fieldset]:p-4 md:[&_fieldset]:p-6",
    "[&_legend+p]:text-xs [&_legend+p]:font-semibold [&_legend+p]:uppercase [&_legend+p]:tracking-[0.18em] [&_legend+p]:text-primary-200",
    "[&_h3]:mt-2 [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-white md:[&_h3]:text-2xl",
    "[&_h3+div]:mt-4 [&_h3+div]:grid [&_h3+div]:gap-2 sm:[&_h3+div]:grid-cols-2",
    "[&_label]:block [&_label]:cursor-pointer [&_input]:sr-only",
    "[&_label>span]:flex [&_label>span]:h-full [&_label>span]:min-h-[3rem] [&_label>span]:items-center [&_label>span]:gap-3 [&_label>span]:rounded-md [&_label>span]:border [&_label>span]:border-line-300 [&_label>span]:bg-canvas-950/35 [&_label>span]:px-4 [&_label>span]:py-3 [&_label>span]:text-base [&_label>span]:leading-6 [&_label>span]:text-ink-200 [&_label>span]:transition-colors",
    "[&_label>span:hover]:border-primary-200/50 [&_label>span:hover]:text-white",
    "[&_input:checked+span]:border-primary-300 [&_input:checked+span]:bg-primary-500/15 [&_input:checked+span]:text-white",
    "[&_input:focus-visible+span]:outline [&_input:focus-visible+span]:outline-2 [&_input:focus-visible+span]:outline-offset-2 [&_input:focus-visible+span]:outline-primary-200",
    // The ring before each answer, with a dot in the chosen one.
    "[&_i]:grid [&_i]:h-5 [&_i]:w-5 [&_i]:shrink-0 [&_i]:place-items-center [&_i]:rounded-full [&_i]:border [&_i]:border-line-300 [&_input:checked+span>i]:border-primary-300",
    "[&_input:checked+span>i]:before:h-2.5 [&_input:checked+span>i]:before:w-2.5 [&_input:checked+span>i]:before:rounded-full [&_input:checked+span>i]:before:bg-primary-300 [&_input:checked+span>i]:before:content-['']"
].join(" ");

export default function WhatAnimalQuiz({copy, words}: {copy: QuizCopy; words: QuizWords}) {
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [result, setResult] = useState<QuizResult | null>(null);
    const [showHint, setShowHint] = useState(false);
    // "result" moves focus to the result heading, "quiz" back to the quiz
    // heading; restoring a saved result on load moves nothing.
    const [focusTarget, setFocusTarget] = useState<"result" | "quiz" | null>(null);
    const resultHeadingRef = useRef<HTMLHeadingElement>(null);
    const quizHeadingRef = useRef<HTMLHeadingElement>(null);

    const answeredCount = quizQuestions.filter((question) => answers[question.id]).length;
    const total = quizQuestions.length;

    useEffect(() => {
        const stored = readStoredAnswers();
        if (stored) {
            setAnswers(stored);
            setResult(scoreQuiz(stored));
        }
    }, []);

    useEffect(() => {
        const target = focusTarget === "result" ? resultHeadingRef.current : focusTarget === "quiz" ? quizHeadingRef.current : null;
        if (!target) {
            return;
        }
        const reduceMotion = typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({behavior: reduceMotion ? "auto" : "smooth", block: "start"});
        target.focus({preventScroll: true});
        setFocusTarget(null);
    }, [focusTarget, result]);

    function choose(questionId: string, answerId: string) {
        setAnswers((current) => ({...current, [questionId]: answerId}));
    }

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const firstMissing = quizQuestions.find((question) => !answers[question.id]);
        if (firstMissing) {
            setShowHint(true);
            const input = document.getElementById(`quiz-${firstMissing.id}-${firstMissing.answers[0].id}`);
            input?.focus();
            return;
        }
        setShowHint(false);
        setResult(scoreQuiz(answers));
        writeStoredAnswers(answers);
        setFocusTarget("result");
    }

    function retake() {
        setAnswers({});
        setResult(null);
        setShowHint(false);
        writeStoredAnswers(null);
        setFocusTarget("quiz");
    }

    return (
        <section id="quiz" aria-labelledby="quiz-title" className="scroll-mt-24 border-t border-line-300 pt-8">
            <div className="mb-6 max-w-4xl">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">{copy.eyebrow}</p>
                <h2
                    id="quiz-title"
                    ref={quizHeadingRef}
                    tabIndex={-1}
                    className="mt-2 scroll-mt-24 font-display text-3xl font-bold text-white focus:outline-none md:text-5xl"
                >
                    {copy.title}
                </h2>
                <p className="mt-3 text-lg leading-8 text-ink-200 md:text-xl">{copy.description}</p>
            </div>

            {result ? (
                <ResultCard result={result} copy={copy} words={words} onRetake={retake} headingRef={resultHeadingRef} />
            ) : (
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                    <ol className={questionsLook}>
                        {quizQuestions.map((question, questionIndex) => {
                            const missing = showHint && !answers[question.id];
                            return (
                                <li key={question.id}>
                                    <fieldset className={missing ? "border-primary-300/70" : "border-line-300"}>
                                        <legend className="sr-only">
                                            {fillAnswers(words.waaiQuestionLegend, {number: questionIndex + 1, total, prompt: question.prompt})}
                                        </legend>
                                        <p aria-hidden="true">{fillAnswers(words.waaiQuestionLabel, {number: questionIndex + 1, total})}</p>
                                        <h3 aria-hidden="true">{question.prompt}</h3>
                                        <div>
                                            {question.answers.map((answer) => {
                                                const inputId = `quiz-${question.id}-${answer.id}`;
                                                return (
                                                    <label key={answer.id} htmlFor={inputId}>
                                                        <input
                                                            id={inputId}
                                                            type="radio"
                                                            name={question.id}
                                                            value={answer.id}
                                                            checked={answers[question.id] === answer.id}
                                                            onChange={() => choose(question.id, answer.id)}
                                                        />
                                                        <span><i aria-hidden="true" />{answer.label}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                </li>
                            );
                        })}
                    </ol>

                    {/* Clear of the floating Ask AnimalDex launcher (bottom-5, ~3rem tall). */}
                    <div className="sticky bottom-[5.25rem] z-10 flex flex-col gap-3 rounded-lg border border-line-300 bg-canvas-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <p className="text-sm text-ink-200">
                                <strong className="text-white">{answeredCount}/{total}</strong> {copy.answeredLabel}
                            </p>
                            <div
                                role="progressbar"
                                aria-label={copy.progressLabel}
                                aria-valuemin={0}
                                aria-valuemax={total}
                                aria-valuenow={answeredCount}
                                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-800"
                            >
                                <div
                                    className="h-full rounded-full bg-primary-400 transition-[width] duration-300"
                                    style={{width: `${(answeredCount / total) * 100}%`}}
                                />
                            </div>
                            {showHint && answeredCount < total ? (
                                <p role="alert" className="text-sm text-primary-100">{copy.incompleteHint}</p>
                            ) : null}
                        </div>
                        <button
                            type="submit"
                            className="inline-flex min-h-[3rem] shrink-0 items-center justify-center rounded-full bg-primary-400 px-6 font-display text-sm font-bold uppercase tracking-[0.12em] text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-200"
                        >
                            {copy.submitLabel}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
}
