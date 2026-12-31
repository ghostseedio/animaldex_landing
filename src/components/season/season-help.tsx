"use client";

/** The question mark: four pictures with a few words each, what does not count, the switch for its notifications, and at the end the rules. */

import {useState, type ReactNode} from "react";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {SeasonCountsBand} from "@/components/season/season-bands";
import {useSeason} from "@/components/season/season-known";
import {Bands, SeasonHearts, SeasonRow, TYPE, type SeasonSay} from "@/components/season/season-parts";
import SeasonSheet from "@/components/season/season-sheet";
import SeasonSign, {GOLD, LESSON, SeasonCrown} from "@/components/season/season-signs";
import {seasonSetQuiet} from "@/components/season/season-store";
import {seasonRules, type SeasonAnimal} from "@/lib/season";

const Page = () => (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 3.5h6.5l5 5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5ZM13.3 3.7v5h5M8.8 13h6.4M8.8 16.5h4.4" />
    </svg>
);

const InShort = ({picture, children}: {picture: ReactNode; children: string}) => (
    <li className="flex items-center gap-4 px-4 py-1 sm:px-6">
        <span className="grid h-[52px] w-[72px] shrink-0 place-items-center text-white">{picture}</span>
        <span className={`text-white ${TYPE.row}`}>{children}</span>
    </li>
);

/** Who runs it, who is in, what it costs, what decides, how it can end, what there is to win. */
function Rules({say: {words, locale}}: {say: SeasonSay}) {
    const {page} = useSeason();
    return <Bands>{seasonRules(words, page ?? {}, locale).map((rule) => <p key={rule} className="px-4 py-4 text-[16px] font-medium leading-[23px] text-white sm:px-6">{rule}</p>)}</Bands>;
}

export default function SeasonHelp({own, say, onClose}: {own: Pick<SeasonAnimal, "slug"> | null; say: SeasonSay; onClose: () => void}) {
    const {words} = say;
    const {quiet, page} = useSeason();
    const [showsRules, setShowsRules] = useState(false);
    return (
        <SeasonSheet
            label={showsRules ? words.officialRules : words.howItWorks}
            title={showsRules ? words.officialRules : words.title}
            closeWord={words.close}
            onClose={onClose}
            back={showsRules ? {word: words.back, onTap: () => setShowsRules(false)} : undefined}
            isTall={false}
            testId="season-help"
        >
            {showsRules ? <Rules say={say} /> : (
                <Bands>
                    <ul className="pb-4 pt-2">
                        <InShort picture={<SeasonSign name="catch" size={36} />}>{words.everyAnimal}</InShort>
                        <InShort picture={<SeasonHearts hearts={1} size={18} words={words} isQuiet />}>{words.threeHearts}</InShort>
                        <InShort picture={<SeasonSign name="lesson" size={34} className={LESSON} />}>{words.lessonHelps}</InShort>
                        <InShort picture={<SeasonCrown size={36} />}>{words.oneIsLeft}</InShort>
                        {page?.gives?.credits.length ? <InShort picture={<SeasonSign name="credits" size={34} className={GOLD} />}>{words.prizesLine}</InShort> : null}
                    </ul>
                    <SeasonCountsBand own={own} say={say} />
                    <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2 sm:px-6">
                        <span className="grid min-w-7 shrink-0 place-items-center text-white"><AppIcon name="bell" className="h-6 w-6" /></span>
                        <span className={`min-w-0 flex-1 text-white ${TYPE.row}`}>{words.notifications}</span>
                        <span className="relative inline-flex shrink-0">
                            <input type="checkbox" role="switch" className="peer sr-only" checked={!quiet} onChange={(event) => void seasonSetQuiet(!event.target.checked)} data-testid="season-notifications" />
                            <span className="h-[31px] w-[51px] rounded-full bg-white/[0.16] transition motion-reduce:transition-none peer-checked:bg-primary-400 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-300" />
                            <span className="pointer-events-none absolute left-[2px] top-[2px] h-[27px] w-[27px] rounded-full bg-white transition motion-reduce:transition-none peer-checked:translate-x-5" />
                        </span>
                    </label>
                    <SeasonRow picture={<span className="text-white"><Page /></span>} title={words.officialRules} onOpen={() => setShowsRules(true)} opensPage testId="season-rules" />
                </Bands>
            )}
        </SeasonSheet>
    );
}
