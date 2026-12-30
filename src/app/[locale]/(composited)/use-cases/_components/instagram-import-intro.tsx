import {ARCHIVE_INTENT_HEROES, INSTAGRAM_WEB_IMPORT_LIVE, archiveIntentHero} from "@/lib/instagram-import";
import type {PageTopicsWords} from "@/lib/page-topics-words";

/** How the import works, in four numbered steps, and what it does not do. */
export default function InstagramImportIntro({
    title,
    intent,
    words
}: {
    /** The page's own title: the same words are not said twice. */
    title?: string;
    intent?: string | null;
    words: PageTopicsWords;
}) {
    const flowSteps = [
        {label: words.igIntroStep1Label, detail: words.igIntroStep1Detail},
        {label: words.igIntroStep2Label, detail: words.igIntroStep2Detail},
        {label: words.igIntroStep3Label, detail: words.igIntroStep3Detail},
        {label: words.igIntroStep4Label, detail: words.igIntroStep4Detail}
    ];
    // The default (casual) hero is in the reader's words; the other intents' heroes are still the library's English.
    const libraryHero = archiveIntentHero(intent);
    const hero = libraryHero === ARCHIVE_INTENT_HEROES.casual
        ? {title: words.igIntroHeroTitle, body: words.igIntroHeroBody}
        : libraryHero;

    return (
        <section>
            {hero.title === title ? null : <p className="label mb-1">{hero.title}</p>}
            <h2 className="part-title">{words.igIntroHowTitle}</h2>
            <p className="part-intro">{hero.body}</p>
            <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 [&>li]:flex [&>li]:gap-4 lg:[&>li]:flex-col lg:[&>li]:gap-3 [&_p]:mt-0.5 [&_p]:text-base [&_p]:leading-6 [&_p]:text-ink-200 [&_span]:grid [&_span]:h-8 [&_span]:w-8 [&_span]:shrink-0 [&_span]:place-items-center [&_span]:rounded-full [&_span]:bg-primary-400 [&_span]:font-bold [&_span]:text-canvas-950 [&_strong]:text-[1.0625rem] [&_strong]:font-semibold [&_strong]:text-white">
                {flowSteps.map((step, index) => (
                    <li key={step.label}>
                        <span>{index + 1}</span>
                        <div><strong>{step.label}</strong><p>{step.detail}</p></div>
                    </li>
                ))}
            </ol>
            <div className="mt-6 flex max-w-[44rem] flex-col gap-2 text-[0.9375rem] leading-6 text-ink-300">
                <p>{words.igIntroNoSearch}</p>
                {INSTAGRAM_WEB_IMPORT_LIVE ? <p>{words.igIntroWebStart}</p> : null}
                <p>{words.igIntroLimits}</p>
            </div>
        </section>
    );
}
