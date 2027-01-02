import "server-only";

/** An animal's chat cards, read from what is already public and kept in this server's memory (`ask-animaldex/cards.ts`). */

import {buildAskSpeciesGrounding} from "@/data/ask-grounding";
import {resolveAskCanonicalSpeciesId} from "@/data/ask-capture-context";
import {getResolvedSpeciesBySlug} from "@/data/database-species-pages";
import {getSpeciesSubtitle} from "@/data/species-subtitles";
import {fetchNewLessonSlugs} from "@/lib/animal-cases-server";
import {decodeAnimalTrial, sortTrials} from "@/lib/animal-trials";
import {buildCardDeck, cardSlug, NO_CARDS, quizAsAsked, type CardDeck, type CardFacts, type QuizQuestion} from "@/lib/ask-animaldex/cards";
import {lessonSlugOfPath} from "@/lib/ask-animaldex/lesson-page";
import {hasNewLesson, withNewLesson} from "@/lib/ask-animaldex/old-lesson";
import {currentAddress} from "@/lib/current-address";
import {fetchLessonCase} from "@/lib/lesson-case";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {originalLessonSlug} from "@/lib/same-animal-pages";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";

const KEPT_MS = 10 * 60_000;
const MOST_KEPT = 500;
const kept = new Map<string, {until: number; deck: Promise<CardDeck>}>();

async function rows(path: string): Promise<Record<string, unknown>[]> {
    const url = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!url || !key) return [];
    try {
        const response = await fetch(`${url}/rest/v1/${path}`, {headers: getSupabaseHeaders(key, {Accept: "application/json"}), cache: "no-store", signal: AbortSignal.timeout(4_000)});
        const body: unknown = response.ok ? await response.json() : null;
        return Array.isArray(body) ? body as Record<string, unknown>[] : [];
    } catch {
        return [];
    }
}

const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;

const firstSentence = (value: string) => value.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? value;

/** The quiz's questions with their right answers: for the server alone (`api/ask/cards`). */
export async function readCardQuiz(slug: string): Promise<QuizQuestion[]> {
    const species = await getResolvedSpeciesBySlug(slug).catch(() => null);
    const id = species?.speciesProfileId ? await resolveAskCanonicalSpeciesId(species.speciesProfileId) : null;
    if (!id || hasNewLesson(await fetchNewLessonSlugs(), slug, species?.slug)) return [];
    const [row] = await rows(`species_training_quizzes?select=questions&species_profile_id=eq.${encodeURIComponent(id)}&limit=1`);
    return (Array.isArray(row?.questions) ? row.questions as Record<string, unknown>[] : []).flatMap((question) => {
        const prompt = text(question?.prompt);
        const choices = Array.isArray(question?.choices) ? question.choices.filter((one): one is string => typeof one === "string") : [];
        const answer = Number(question?.answer);
        return prompt && choices.length > 1 && Number.isInteger(answer) ? [{prompt, choices, answer, explain: text(question.explain)}] : [];
    });
}

async function load(slug: string, path: string): Promise<CardDeck> {
    const grounded = await buildAskSpeciesGrounding(slug);
    if (!grounded) return NO_CARDS;
    const newLessons = await fetchNewLessonSlugs();
    const pageSlug = lessonSlugOfPath(path);
    const species = withNewLesson(grounded, newLessons, pageSlug, slug);
    const lessonSlug = pageSlug ? currentAddress(pageSlug) : originalLessonSlug(species.slug);
    // An animal whose page is ahead of its data has the cards of its page, and no others.
    const behind = species.oldLessonHidden === true;
    const [animalCase, resolved] = await Promise.all([
        fetchLessonCase(lessonSlug, {revalidate: 3600}).catch(() => null),
        getResolvedSpeciesBySlug(slug).catch(() => null)
    ]);
    const id = !behind && species.speciesProfileId ? await resolveAskCanonicalSpeciesId(species.speciesProfileId) : null;
    const [trialRows, subtitle, quiz] = behind ? [[], null, []] as const : await Promise.all([
        id ? rows(`species_trials?select=*&generation_status=eq.ready&species_profile_id=eq.${encodeURIComponent(id)}`) : [],
        getSpeciesSubtitle(species.slug).catch(() => null),
        readCardQuiz(slug).catch(() => [])
    ]);
    const trial = sortTrials(trialRows.map(decodeAnimalTrial).filter((one): one is NonNullable<typeof one> => one !== null))[0];
    const stats = resolved?.databaseSource?.canonicalGameStats as Record<string, unknown> | null | undefined;

    const facts: CardFacts = {
        name: species.name,
        lesson: [species.power?.coreLesson, species.power?.principleName, species.power?.shortMotto].filter(Boolean).join(" "),
        case: animalCase,
        pageHref: isPublishedLessonSlug(lessonSlug) ? `/animal-powers/${lessonSlug}` : null,
        areas: species.systemDynamics?.crossDomain ?? [],
        // (What to do, then one sentence why. Its objective tells the lesson again and is left to the app.)
        trial: trial ? {title: trial.title, text: [trial.instructions, firstSentence(trial.whyThisAnimal)], minutes: trial.estimatedMinutes} : null,
        guide: behind ? [] : [["Eats", species.diet], ["Lives", species.habitat], ["Hunted by", species.predators], ["Sleep", species.sleepPattern], ["Lifespan", species.lifespan]],
        stats: behind || !stats ? [] : (["speed", "size", "intelligence", "dominance", "rarity"] as const).flatMap((key): [string, number][] => {
            const value = Number(stats[key]);
            return Number.isFinite(value) ? [[key[0].toUpperCase() + key.slice(1), Math.round(value)]] : [];
        }),
        subtitle: subtitle ? {title: subtitle.descriptor, story: subtitle.subtitleStory} : null,
        quiz: quizAsAsked(quiz)
    };
    return buildCardDeck(facts);
}

/** The cards of the animal at this address. A table that does not answer leaves its cards out; a failure leaves none. */
export function loadCardDeck(slug: string, path: string): Promise<CardDeck> {
    if (!cardSlug(slug)) return Promise.resolve(NO_CARDS);
    const key = `${slug} ${lessonSlugOfPath(path) ?? ""}`;
    const known = kept.get(key);
    if (known && Date.now() < known.until) return known.deck;
    const deck = load(slug, path).catch((error) => {
        console.warn("[ask-cards] unavailable", error instanceof Error ? error.message.slice(0, 200) : "unknown");
        kept.delete(key);
        return NO_CARDS;
    });
    if (kept.size >= MOST_KEPT) kept.clear();
    kept.set(key, {until: Date.now() + KEPT_MS, deck});
    return deck;
}
