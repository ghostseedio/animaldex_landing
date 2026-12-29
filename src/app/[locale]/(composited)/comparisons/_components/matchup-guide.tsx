import {CreditedFigure, SourcedSection, SourcedTableSection, SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import type {MatchupGuide} from "@/data/matchup-guides";
import type {CreditedPhoto, ShortAnswer} from "@/lib/sourced-content";

// What a matchup is asked first, above everything else on its page: two photos with the telling marks, the numbers,
// whether the animals meet, and who would usually win. Plain HTML from the server; the words are in matchup-guides.ts.

function PhotoPair({photos, priority = false}: {photos: readonly [CreditedPhoto, CreditedPhoto]; priority?: boolean}) {
    return (
        <div className="grid items-start gap-6 md:grid-cols-2">
            {photos.map((photo) => <CreditedFigure key={photo.src} photo={photo} priority={priority} sizes="(min-width: 768px) 50vw, 100vw" />)}
        </div>
    );
}

function Answers({items}: {items: readonly ShortAnswer[]}) {
    return (
        <div className="flex max-w-3xl flex-col gap-5">
            {items.map((item) => (
                <div key={item.question} className="flex flex-col gap-2">
                    <h3 className="font-display text-2xl font-bold text-white">{item.question}</h3>
                    <p className="text-base leading-7 text-ink-200 md:text-lg md:leading-8">{item.answer}</p>
                    {item.sources?.length ? <SourceLinks sources={item.sources} /> : null}
                </div>
            ))}
        </div>
    );
}

export default function MatchupGuideSections({guide}: {guide: MatchupGuide}) {
    return (
        <div className="flex min-w-0 flex-col gap-10">
            <SourcedSection title={guide.photosTitle} intro={guide.photosIntro}>
                <PhotoPair photos={guide.photos} />
            </SourcedSection>
            {guide.closeUps ? (
                <SourcedSection title={guide.closeUps.title} intro={guide.closeUps.intro}>
                    <PhotoPair photos={guide.closeUps.photos} />
                </SourcedSection>
            ) : null}
            <SourcedTableSection table={guide.table} />
            <SourcedSection id="meet" title={guide.meetingTitle}>
                <Answers items={guide.meeting} />
            </SourcedSection>
            <SourcedSection id="winner" title={guide.fightTitle}>
                <Answers items={guide.fight} />
            </SourcedSection>
            <SourcedSection id="scenarios" title={guide.changesTitle}>
                <Answers items={guide.changes} />
            </SourcedSection>
        </div>
    );
}
