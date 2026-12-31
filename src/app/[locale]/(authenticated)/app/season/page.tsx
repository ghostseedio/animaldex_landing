import type {Metadata} from "next";
import {notFound} from "next/navigation";
import * as React from "react";
import {SeasonNotReached} from "@/components/season/season-failed";
import SeasonScreen from "@/components/season/season-screen";
import {loadSeasonWords, seasonDeps} from "@/data/season";
import {loadArkWeek} from "@/lib/ark-week/on";
import {readSeason} from "@/lib/season";
import {askSeason} from "@/lib/season-route";

export const dynamic = "force-dynamic";

/** (In the React that Next brings along, but not yet in the types this site has for it.) */
const {cache} = React as unknown as {cache: <Ask extends () => unknown>(ask: Ask) => Ask};

/** One question for the title and for the page. An answer nobody here can read counts as none. */
const ask = cache(async () => {
    // (Opening the week here is how the server knows that this person can see it on the web. Before the function is there, nothing changes.)
    if (await loadArkWeek()) await askSeason(seasonDeps(), "season_web_v1", {});
    const heard = await askSeason(seasonDeps(), "season_v1", {p_full: true});
    return readSeason(heard.value) ? heard : {...heard, value: null};
});

type Props = {params: {locale: string}};

/** Its name stands in the title only for somebody who has an answer; everybody else gets the title of any page that is not there. */
export async function generateMetadata({params}: Props): Promise<Metadata> {
    const {value, failed} = await ask();
    if (!value && !failed) notFound();
    return value ? {title: (await loadSeasonWords(params.locale)).title} : {};
}

/**
 * "Last one standing". Off, signed out, not for them, or not there yet: the page answers as if it did not exist, and nothing in it says
 * otherwise.
 */
export default async function SeasonRoute({params}: Props) {
    const [{value, failed}, words] = await Promise.all([ask(), loadSeasonWords(params.locale)]);
    if (failed) return <SeasonNotReached words={{loadFailed: words.loadFailed, tryAgain: words.tryAgain}} />;
    if (!value) notFound();
    return <SeasonScreen raw={value} words={words} language={params.locale} />;
}
