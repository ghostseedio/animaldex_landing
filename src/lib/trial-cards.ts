import {frequencyOf, type AnimalTrialEntry} from "@/data/animal-behaviours";
import {fillTrials, type PageTrialsWords} from "@/lib/page-trials-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {decodeTrialMotionCaptionRow, trialMotionCaptionLanguage, translatedTrialMotionCaptions} from "@/lib/trial-motion/captions";
import {parseTrialStoryboard, trialMotionCaptions} from "@/lib/trial-motion/storyboard";

/**
 * One card of /animal-trials, in words. The Trial's drawing (its storyboard, about 1.3 KB of moves and poses) is left
 * out: the browser reads a page's drawings from /api/animal-trials/motion/<page> when it is about to show them.
 * Server only: it reads the Trials' data file.
 */
export type TrialCardRow = {
    /** The Trial's key in that file. */
    key: string;
    /** The animal's picture, and its page as well unless `pageSlug` names another. */
    slug: string;
    pageSlug?: string;
    title: string;
    frequency: string;
    /** "Namaqua Sandgrouse · Feathered Water" */
    animal: string;
    ask: string | null;
    benefit: string | null;
    /** "About 10 minutes", "Difficulty 2 of 5" */
    facts: string[];
    /** The drawing's captions in the reader's language: the Trial in three short steps. Empty without a drawing. */
    steps: string[];
};

/** A species has one Trial a tempo, so the two together name it. */
export function trialCardKey(trial: Pick<AnimalTrialEntry, "slug" | "frequency">) {
    return `${trial.slug}-${trial.frequency}`;
}

export function trialCardRow(trial: AnimalTrialEntry, locale: string, words: PageTrialsWords): TrialCardRow {
    const storyboard = parseTrialStoryboard(trial.motionStoryboard);
    // /id pages show the snapshot's Indonesian captions, only while they were translated from exactly this storyboard's.
    const translated = trialMotionCaptionLanguage(locale) === "id"
        ? translatedTrialMotionCaptions(
            storyboard,
            decodeTrialMotionCaptionRow({source_captions: trial.motionCaptionsId?.sourceCaptions, captions: trial.motionCaptionsId?.captions})
        )
        : null;
    const pageSlug = originalAnimalSlug(trial.slug);

    return {
        key: trialCardKey(trial),
        slug: trial.slug,
        ...(pageSlug === trial.slug ? {} : {pageSlug}),
        title: trial.title,
        frequency: frequencyOf(trial.frequency),
        animal: trial.principleName ? `${trial.species} · ${trial.principleName}` : trial.species,
        ask: trial.instructions ?? trial.objective,
        benefit: trial.userBenefit,
        facts: [
            trial.estimatedMinutes ? fillTrials(words.cardMinutes, {minutes: trial.estimatedMinutes}) : "",
            fillTrials(words.cardDifficulty, {difficulty: trial.difficulty}),
            trial.completionCount > 0 ? fillTrials(words.cardCompleted, {count: trial.completionCount.toLocaleString(locale)}) : ""
        ].filter(Boolean),
        steps: storyboard ? translated ?? trialMotionCaptions(storyboard) : []
    };
}
