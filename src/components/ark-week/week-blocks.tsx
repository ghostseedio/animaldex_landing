import type {ReactNode} from "react";
import SeasonSign, {LESSON} from "@/components/season/season-signs";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {weekRules, weekTells} from "@/lib/ark-week/how";
import type {ArkWeekWords} from "@/lib/ark-week/words";
import type {SeasonWords} from "@/lib/season-words";

/** What How it works and the Ark's page both say about the week: what counts, what an animal can be told, and the official rules. */

type Words = {words: ArkWeekWords; season: SeasonWords};

const LEAF = "M12 21.2C5 16.6 1.6 13 1.6 8.7C1.5 6.12 3.21 3.82 5.71 3.17C8.21 2.52 10.83 3.7 12 6C13.17 3.7 15.79 2.52 18.29 3.17C20.79 3.82 22.5 6.12 22.4 8.7C22.4 13 19 16.6 12 21.2Z";
export const Clover = ({size = 28}: {size?: number}) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
        {[45, 135, 225, 315].map((turn) => <path key={turn} d={LEAF} transform={`translate(12 10.6) rotate(${turn}) scale(.42) translate(-12 -21.8)`} />)}
        <path d="M12 11.4c.5 4 2.3 7.4 5.2 10.1" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
    </svg>
);
const Bubble = () => (
    <svg viewBox="0 0 24 24" width={26} height={26} fill="currentColor" aria-hidden="true">
        <path d="M4.6 3.2h14.8A2.6 2.6 0 0 1 22 5.8v8.8a2.6 2.6 0 0 1-2.6 2.6h-6.7l-4.7 4.1c-.6.5-1.4.1-1.4-.6v-3.5h-2A2.6 2.6 0 0 1 2 14.6V5.8a2.6 2.6 0 0 1 2.6-2.6Z" />
    </svg>
);

const LIST = "divide-y divide-white/10 border-y border-white/10";

function SignRow({picture, end, isQuiet = false, children}: {picture: ReactNode; end?: ReactNode; isQuiet?: boolean; children: ReactNode}) {
    return (
        <li className={`flex min-h-[3.25rem] items-center gap-[16px] py-2 text-[1.0625rem] font-semibold leading-6 ${isQuiet ? "text-ink-300" : "text-white"}`}>
            <span className="grid w-[36px] shrink-0 place-items-center">{picture}</span>
            <span className="min-w-0 flex-1">{children}</span>
            {end}
        </li>
    );
}

/** What decides how long one lasts, and what does not: said plainly, because elsewhere the app shows stars and Credits. */
export function WeekCounts({words, season}: Words) {
    const row = (word: string, counts: boolean, picture: ReactNode) => (
        <SignRow
            picture={picture}
            isQuiet={!counts}
            end={(
                <span className="flex shrink-0 items-center">
                    <svg viewBox="0 0 16 16" width={18} height={18} className={counts ? "text-[rgb(var(--c-primary-text-400))]" : "text-ink-400"} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {counts ? <path d="m3 8.6 3.2 3.2L13 4.8" /> : <><circle cx="8" cy="8" r="6" /><path d="m3.8 3.8 8.4 8.4" /></>}
                    </svg>
                    <span className="sr-only">: {counts ? season.counts : season.doesNotCount}</span>
                </span>
            )}
        >
            {word}
        </SignRow>
    );
    return (
        <ul className={LIST}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {row(season.itsKind, true, <img src={speciesPictureSrc("red-fox")} alt="" width={36} height={36} loading="lazy" decoding="async" />)}
            {row(words.itsLevel, true, <SeasonSign name="lesson" size={24} className={LESSON} />)}
            {row(words.youTell, true, <Bubble />)}
            {row(words.luck, true, <Clover />)}
            {row(season.itsStars, false, <SeasonSign name="star" size={24} />)}
            {row(season.hearts, true, <SeasonSign name="heart" size={24} />)}
        </ul>
    );
}

export const WeekTells = ({words}: Pick<Words, "words">) => (
    <ul className={LIST}>{weekTells(words).map(({sign, say}) => <SignRow key={sign} picture={<SeasonSign name={sign} size={24} />}>{say}</SignRow>)}</ul>
);

export const WeekRules = ({words, season}: Words) => (
    <ul className="flex list-disc flex-col gap-2 pl-5">{weekRules(words, season).map((rule) => <li key={rule}>{rule}</li>)}</ul>
);
