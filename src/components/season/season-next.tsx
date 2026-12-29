"use client";

import SeasonArt from "@/components/season/season-art";
import {SeasonReadyButton} from "@/components/season/season-bands";
import {SeasonDots, SeasonRow, SeasonWhen, type SeasonSay} from "@/components/season/season-parts";
import SeasonSheet from "@/components/season/season-sheet";
import {SeasonCrown} from "@/components/season/season-signs";
import {useSeasonNow} from "@/components/season/season-store";
import {useSeasonTalk} from "@/components/season/use-season-talk";
import {called, toTeach, withNumber, type SeasonNext as Next} from "@/lib/season";

/** Who goes into the next one, and how far each has learned its lesson. */
export default function SeasonNext({next, say, onClose}: {next: Next; say: SeasonSay; onClose: () => void}) {
    const {words, locale} = say;
    const {teach} = useSeasonTalk();
    const ready = toTeach(next, useSeasonNow());
    return (
        <SeasonSheet
            label={words.nextSeason}
            title={words.nextSeason}
            closeWord={words.close}
            onClose={onClose}
            isTall="phone"
            foot={ready ? <SeasonReadyButton ready={ready} say={say} onTeach={teach} /> : null}
            testId="season-next-list"
        >
            <div className="flex items-center justify-center gap-4 py-6">
                <SeasonCrown size={40} />
                <SeasonWhen at={next.startsAt} say={say} isLeading />
            </div>
            <ul className="border-white/10 [&>li]:border-t [&>li]:border-white/10 [&>li:last-child]:border-b">
                {next.mine.map((animal) => (
                    <li key={animal.captureId}>
                        <SeasonRow
                            picture={<SeasonArt animal={animal} size={48} stands={false} />}
                            title={called(animal)}
                            detail={withNumber(words.level, animal.level, locale)}
                            end={<SeasonDots done={animal.lesson} words={words} />}
                            onOpen={() => teach(animal)}
                            opensPage
                        />
                    </li>
                ))}
            </ul>
        </SeasonSheet>
    );
}
