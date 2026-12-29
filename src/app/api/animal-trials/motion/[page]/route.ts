import {NextResponse} from "next/server";
import {animalTrials} from "@/data/animal-behaviours";
import {animalTrialsPagination, parsePageParam} from "@/data/hub-pagination";
import {trialCardKey} from "@/lib/trial-cards";

/**
 * The drawings of one page of /animal-trials: each Trial's storyboard by the key its card carries
 * (src/lib/trial-cards.ts). Kept out of the page itself, where they were most of its weight and no reader's words.
 * Made once with the site, from the committed snapshot.
 */
export const dynamic = "force-static";
/** A page past the end is not made, so it leaves no file behind. */
export const dynamicParams = false;

const pageCount = animalTrialsPagination.pageCount(animalTrials.length);

export function generateStaticParams() {
    return Array.from({length: pageCount}, (_, index) => ({page: String(index + 1)}));
}

export function GET(_request: Request, {params}: {params: {page: string}}) {
    const page = parsePageParam(params.page);
    if (!page || page > pageCount) return NextResponse.json({error: "No such page."}, {status: 404});

    const drawings = Object.fromEntries(animalTrialsPagination.slice(animalTrials, page)
        .filter((trial) => trial.motionStoryboard)
        .map((trial) => [trialCardKey(trial), trial.motionStoryboard]));
    return NextResponse.json(drawings, {
        headers: {"Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"}
    });
}
