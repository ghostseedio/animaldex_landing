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
/** The address of each animal's picture, by its slug: the page knows them, the browser need not ask. */
type QuizPictures = Record<string, string>;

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
        <p className="flex flex-wrap gap-x-5 gap-y-2 [&_a]:py-1">
            <Link href={`/animals/${animal.pageSlug ?? animal.slug}`} className="link">{copy.speciesLinkLabel}: {animal.name}</Link>
            <Link href={`/animal-powers/${animal.slug}`} className="link">{copy.lessonLinkLabel}</Link>
        </p>
    );
}

type RoleCardProps = {role: Exclude<WildProfileRole, "origin">; animal: QuizAnimal; copy: QuizCopy; words: QuizWords; pictures: QuizPictures};

function RoleCard({role, animal, copy, words, pictures}: RoleCardProps) {
    return (
        <article className="flex items-start gap-4 border-t border-white/10 pt-5">
            <SpeciesArtworkImage
                slug={animal.slug}
                src={pictures[animal.slug]}
                alt={fillAnswers(words.waaiArtworkAlt, {name: animal.name})}
                className="h-[96px] w-[96px] shrink-0 rounded-control bg-white/[0.06]"
                sizes="96px"
            />
            <div className="flex min-w-0 flex-col gap-1.5">
                <p className="label">{copy.roles[role].label} · {copy.roles[role].meaning}</p>
                <h4 className="part-title-sm">{animal.name}</h4>
                <p className="font-semibold text-white">{animal.archetype}</p>
                <p className="leading-7 text-ink-200">{animal.oneLiner}</p>
                <AnimalLinks animal={animal} copy={copy} />
            </div>
        </article>
    );
}

function ResultCard({
    result,
    copy,
    words,
    pictures,
    onRetake,
    headingRef
}: {
    result: QuizResult;
    copy: QuizCopy;
    words: QuizWords;
    pictures: QuizPictures;
    onRetake: () => void;
    headingRef: RefObject<HTMLHeadingElement>;
}) {
    const {origin, apex, active} = result;

    return (
        <div className="mt-6 flex flex-col gap-10" aria-live="polite">
            <article className="grid items-center gap-x-12 gap-y-5 md:grid-cols-2">
                <SpeciesArtworkImage
                    slug={origin.slug}
                    src={pictures[origin.slug]}
                    alt={fillAnswers(words.waaiArtworkAlt, {name: origin.name})}
                    className="aspect-[4/3] w-full rounded-control bg-white/[0.06]"
                    sizes="(min-width: 768px) 45vw, 100vw"
                />
                <div className="flex flex-col items-start gap-3">
                    <p className="label">{copy.resultEyebrow} · {copy.roles.origin.label}</p>
                    <h3 ref={headingRef} tabIndex={-1} className="page-title scroll-mt-24 focus:outline-none">
                        {fillAnswers(/^[AEIOU]/.test(origin.name) ? words.waaiYouAreAn : words.waaiYouAreA, {name: origin.name})}
                    </h3>
                    <p className="text-lg font-semibold text-white">
                        {origin.archetype} <span className="font-normal text-ink-300">— {copy.roles.origin.meaning.toLowerCase()}</span>
                    </p>
                    <p className="max-w-xl text-lg leading-8 text-ink-200">{origin.read}</p>
                    <AnimalLinks animal={origin} copy={copy} />
                </div>
            </article>

            <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
                <RoleCard role="apex" animal={apex} copy={copy} words={words} pictures={pictures} />
                <RoleCard role="active" animal={active} copy={copy} words={words} pictures={pictures} />
            </div>

            <button type="button" onClick={onRetake} className="btn btn-second self-start">{copy.retakeLabel}</button>

            <div className="flex max-w-3xl flex-col items-start">
                <h3 className="part-title">{copy.fullProfileTitle}</h3>
                <p className="part-intro">{copy.fullProfileDescription}</p>
                <Link href={WILD_PROFILE_INTERVIEW_PATH} className="btn btn-main mt-5">{copy.fullProfileWebLabel}</Link>
                <p className="mt-5 text-[0.9375rem] text-ink-300">{copy.fullProfileAppLabel}</p>
                <StoreLinks variant="text" className="!mt-1 !justify-start [&>a]:!px-0 [&>a]:mr-4" />
            </div>
        </div>
    );
}

/** What the ten questions and their forty answers look like, said once on the list. */
const questionsLook = [
    "mt-6 grid gap-x-12 gap-y-9 lg:grid-cols-2",
    // (Older Safari drops a margin at the end of a <legend>.)
    "[&_legend]:pb-3 [&_h3]:mt-0.5 [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:leading-7 [&_h3]:text-white",
    "[&_label]:flex [&_label]:min-h-[3.25rem] [&_label]:cursor-pointer [&_label]:items-center [&_label]:gap-3 [&_label]:rounded-control [&_label]:bg-white/[0.06] [&_label]:px-4 [&_label]:py-3 [&_label]:leading-6 [&_label]:text-ink-100 [&_label+label]:mt-2",
    "[&_label:hover]:bg-white/[0.1] [&_label:has(:checked)]:bg-primary-400/15 [&_label:has(:checked)]:shadow-[inset_0_0_0_1.5px_rgb(var(--c-accent))]",
    // The room above it keeps the question in sight when the browser takes a reader to an answer that is missing.
    "[&_input]:h-5 [&_input]:w-5 [&_input]:shrink-0 [&_input]:scroll-mt-44"
].join(" ");

export default function WhatAnimalQuiz({copy, words, pictures}: {copy: QuizCopy; words: QuizWords; pictures: QuizPictures}) {
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [result, setResult] = useState<QuizResult | null>(null);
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

    /** The browser only sends the form when every question has an answer, and shows the first one that has none. */
    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setResult(scoreQuiz(answers));
        writeStoredAnswers(answers);
        setFocusTarget("result");
    }

    function retake() {
        setAnswers({});
        setResult(null);
        writeStoredAnswers(null);
        setFocusTarget("quiz");
    }

    return (
        <section id="quiz" aria-labelledby="quiz-title" className="scroll-mt-24">
            <h2 id="quiz-title" ref={quizHeadingRef} tabIndex={-1} className="part-title scroll-mt-24 focus:outline-none">{copy.title}</h2>
            <p className="part-intro">{copy.description}</p>

            {result ? (
                <ResultCard result={result} copy={copy} words={words} pictures={pictures} onRetake={retake} headingRef={resultHeadingRef} />
            ) : (
                // (`dialog`: sent before the script is there it goes nowhere, and the answers stay.)
                <form method="dialog" onSubmit={handleSubmit} toolname="animal_quiz" tooldescription={copy.description}>
                    <ol className={questionsLook}>
                        {quizQuestions.map((question, questionIndex) => (
                            <li key={question.id}>
                                <fieldset>
                                    <legend>
                                        <span className="label">{fillAnswers(words.waaiQuestionLabel, {number: questionIndex + 1, total})}</span>
                                        <h3>{question.prompt}</h3>
                                    </legend>
                                    {question.answers.map((answer, answerIndex) => (
                                        <label key={answer.id}>
                                            <input
                                                type="radio"
                                                name={question.id}
                                                value={answer.id}
                                                required
                                                checked={answers[question.id] === answer.id}
                                                onChange={() => choose(question.id, answer.id)}
                                                toolparamdescription={answerIndex === 0 ? question.prompt : undefined}
                                            />
                                            {answer.label}
                                        </label>
                                    ))}
                                </fieldset>
                            </li>
                        ))}
                    </ol>

                    <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                        <p className="flex flex-1 flex-col gap-2 text-ink-200 sm:max-w-sm">
                            <span><strong className="text-white">{answeredCount}/{total}</strong> {copy.answeredLabel}</span>
                            <progress
                                aria-label={copy.progressLabel}
                                max={total}
                                value={answeredCount}
                                className="block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-white/10 [&::-moz-progress-bar]:bg-primary-400 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-primary-400"
                            />
                        </p>
                        <button type="submit" className="btn btn-main">{copy.submitLabel}</button>
                    </div>
                </form>
            )}
        </section>
    );
}
