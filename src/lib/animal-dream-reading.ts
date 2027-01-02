/**
 * "What does it mean to dream about or encounter a wild <animal>?" — dreams
 * and real sightings read the same way here. Answered from the animal's
 * own AnimalDex principle, expression, core lesson and best-for qualities, so
 * every species page with a principle (≈2,400) carries a distinct reading in
 * its Animal Power section. Phrasing rotates deterministically by slug so the
 * pages don't repeat one template sentence.
 *
 * Framing: a reflective reading tied to real behaviour, never a prediction.
 */

import type {SpeciesEntry} from "@/data/species";
import {animalInSentence} from "@/lib/animal-name";
import {besidesLesson} from "@/lib/lesson-lines";
import {withArticle} from "@/lib/with-article";

// Not "domestic_parent": that marks the wild ancestor (rock pigeon, European rabbit).
const KEPT_IDENTITY_KINDS = new Set(["breed", "cross_breed"]);
const KEPT_HABITAT = /\b(no wild (population|habitat)|^kept (on|in)\b|domestic (home|environment|grazing))/i;

/**
 * Pets, livestock and aquarium hybrids — animals you meet, not meet "in the
 * wild". Deliberately strict: native-range's domestic test matches "cat" and
 * "dog" inside names, which would catch bobcats and African wild dogs.
 */
export function isKeptAnimal(entry: SpeciesEntry) {
    return entry.slug.startsWith("domestic-")
        || /domestic/i.test(entry.analysis.category)
        || KEPT_IDENTITY_KINDS.has(entry.databaseSource?.identityKind ?? "")
        || KEPT_HABITAT.test(entry.analysis.habitat.trim());
}

export type DreamReadingInput = {
    slug: string;
    name: string;
    principle: string;
    principleExpression?: string | null;
    coreLesson: string;
    motto?: string | null;
    bestFor: string[];
    /** Pets and livestock are met, not met "in the wild". */
    domesticated?: boolean;
};

export type DreamScenarioReading = {title: string; reading: string};

export type DreamReading = {
    question: string;
    answer: string;
    goodOrBad: string;
    scenarios: DreamScenarioReading[];
    note: string;
};

function lowerFirst(text: string) {
    return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function sentence(text: string) {
    const trimmed = text.trim();
    return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** Stable small hash so a slug always gets the same phrasing. */
function pick<T>(slug: string, salt: number, options: T[]): T {
    let hash = salt;
    for (const character of slug) {
        hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    }
    return options[hash % options.length];
}

export function buildDreamQuestion(name: string, domesticated = false) {
    const animal = animalInSentence(name);
    return `What does it mean to dream about or encounter ${withArticle(domesticated ? animal : `wild ${animal}`)}?`;
}

export function buildAnimalDreamReading(input: DreamReadingInput): DreamReading {
    const {slug, name} = input;
    const domesticated = input.domesticated === true;
    const animal = animalInSentence(name);
    const a = withArticle(animal);
    const wildA = domesticated ? a : `a wild ${animal}`;
    const principle = input.principle.trim();
    // The answer tells the lesson, once. What stands below it only calls the lesson by its name.
    const expression = besidesLesson(input.principleExpression, input.coreLesson);
    const lesson = sentence(input.coreLesson);
    const qualities = input.bestFor.map((quality) => quality.trim().toLowerCase()).filter(Boolean);
    const first = qualities[0] ?? principle.toLowerCase();
    const second = qualities[1] ?? first;
    const third = qualities[2] ?? second;
    // Quoted inside a sentence, so without its own full stop.
    const motto = input.motto?.trim().replace(/\.$/, "");
    const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

    const opener = pick(slug, 1, [
        `Dreaming about ${wildA}, or coming across one, usually points to ${first} and ${second}: the qualities the ${animal} lives by.`,
        `${capital(wildA)}, whether in a dream or in front of you, tends to show up when ${first} or ${second} is on your mind.`,
        `Meeting ${wildA}, asleep or awake, is often a nudge toward ${first}, the quality the ${animal} is built around.`
    ]);
    const principleLine = expression
        ? `In AnimalDex, the ${animal}'s principle is ${principle}: ${lowerFirst(sentence(expression))}`
        : `In AnimalDex, the ${animal}'s principle is “${principle}”.`;
    const answer = `${opener} ${principleLine} Read the moment through its core lesson: ${lesson}`;

    const goodOrBad = pick(slug, 2, [
        `Mostly a prompt rather than a warning. A calm ${animal} suggests ${first} you already have; a threatening one suggests ${first} put to the test or pushed too far.`,
        `It depends on how the ${animal} behaved. Calm or close by, it reads as ${second} within reach; aggressive or fleeing, it points to ${first} you are resisting.`,
        `Neither good nor bad on its own. How the ${animal} acts matters: at ease, it reflects ${first}; hostile, it flags ${first} out of balance.`
    ]);

    const scenarios: DreamScenarioReading[] = [
        {
            title: domesticated ? `Meeting ${a} in real life` : `Spotting ${a} in the wild`,
            reading: pick(slug, 7, [
                `A real encounter is the plainest version of the sign: notice what the ${animal} was doing. ${expression ? `${sentence(expression)} ` : ""}Worth borrowing today: ${first}.`,
                `Coming across ${a} in person asks for attention more than interpretation. Watch it for a minute; the ${animal}'s lesson is “${principle}”.`,
                `If ${a} crosses your path, take it as a cue to look at where ${first} fits your day. ${motto ? `Its AnimalDex motto: "${motto}${/[!?]$/.test(motto) ? "" : "."}"` : `The ${animal}'s lesson: “${principle}”.`}`
            ])
        },
        {
            title: `${capital(a)} that keeps appearing`,
            reading: pick(slug, 8, [
                `Seeing the ${animal} again and again, in dreams or outside, suggests ${first} is a theme you have not settled yet.`,
                `${capital(a)} that keeps turning up points to ${second} you keep circling back to. The repetition is the message.`,
                `Repeated sightings of ${a} usually mean that its lesson, “${principle}”, is still open.`
            ])
        },
        {
            title: `Dreaming of being chased by ${a}`,
            reading: pick(slug, 3, [
                `Being chased suggests you are avoiding what the ${animal} stands for, “${principle}”. Ask what you keep postponing that needs ${first}.`,
                `A chase often means a demand for ${first} is catching up with you. The ${animal}'s lesson, “${principle}”, is the part you may be running from.`,
                `If the ${animal} pursues you, look at where life asks you for ${second} and you step away instead.`
            ])
        },
        {
            title: `Dreaming that ${a} attacks you`,
            reading: pick(slug, 4, [
                `An attack points to ${first} turned against you: someone using it on you, or your own ${first} overused until it costs you.`,
                `When the ${animal} attacks, the dream may be about pressure: ${second} or ${third} applied too hard, by you or by someone close to you.`,
                `An aggressive ${animal} can mirror a conflict where ${first} turned into a weapon rather than a strength.`
            ])
        },
        {
            title: `A calm or friendly ${animal}`,
            reading: pick(slug, 5, [
                `A relaxed ${animal} near you, in a dream or in person, reads as readiness: ${principle} is available to you now${motto ? `, as its motto puts it, "${motto}"` : ""}.`,
                `A calm ${animal} suggests you have made peace with ${first} and can use it without force.`,
                `Meeting a peaceful ${animal} is usually encouraging: ${second} and ${third} are within reach.`
            ])
        },
        {
            title: `A dead or injured ${animal}`,
            reading: pick(slug, 6, [
                `A dead or injured ${animal}, dreamed or found, can mark ${first} you have let lapse, or a phase built on ${principle} coming to an end.`,
                `Seeing the ${animal} hurt may point to ${second} left behind for too long. Ask what it would take to bring that back.`,
                `An injured ${animal} often reflects ${first} under strain; rest and repair come before pushing again.`
            ])
        }
    ];

    return {
        question: buildDreamQuestion(name, domesticated),
        answer,
        goodOrBad,
        scenarios,
        note: domesticated
            ? `These readings are reflective prompts drawn from how the ${animal} really lives, not predictions.`
            : `These readings are reflective prompts drawn from how the ${animal} really lives, not predictions. If you meet one in the wild, watch from a distance and leave it undisturbed.`
    };
}
