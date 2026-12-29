import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import type {DreamReading} from "@/lib/animal-dream-reading";
import type {AnimalMeaningSections} from "@/lib/animal-meaning-sections";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";

type SpeciesAnimalPowerGuideProps = {
    animalName: string;
    artwork: {slug: string; alt: string; src: string};
    power: {
        name: string;
        expression: string | null;
        lesson: string | null;
        motto: string | null;
        /** The biology behind it, and an example of using it. */
        basis: string | null;
        example: string | null;
    };
    /** The Power's icon, fetched with the page. Null draws none. */
    iconSvg: string | null;
    /** "What does it mean to dream about or encounter a wild <animal>?", built from this principle. */
    dream: DreamReading | null;
    /** Symbolism, spirit animal, life areas and biomimicry, all from data. */
    meaning: Omit<AnimalMeaningSections, "faq"> | null;
    /** /animal-powers/<slug> when published: owns "what can we learn from…". */
    lessonHref: string | null;
    /** What makes this Power yours, for whoever is reading, and "Talk to it". */
    ownership: ReactNode;
    labels: {eyebrow: string; basis: string; example: string};
};

/**
 * "Its lesson": the page's one Power block (newcomer UX vet, 2026-10-30, P0-3).
 *
 * Drawn through species-islands, so the page passes its texts once and the
 * markup around them is not written into the page a second time.
 */
export default function SpeciesAnimalPowerGuide({
    animalName,
    artwork,
    power,
    iconSvg,
    dream,
    meaning,
    lessonHref,
    ownership,
    labels
}: SpeciesAnimalPowerGuideProps) {
    return (
        <section
            id="animal-power"
            className="scroll-mt-28 overflow-hidden border border-primary-400/20 light:border-line-200 light:bg-none light:bg-surface-900 bg-[radial-gradient(circle_at_80%_0%,rgba(167,244,50,0.14),transparent_32%),linear-gradient(180deg,rgba(16,22,14,0.96),rgba(8,11,8,0.98))] p-5 md:p-8"
        >
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(16rem,0.7fr)] lg:items-start">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{labels.eyebrow}</p>
                    <h2 className="mt-2 font-display text-4xl font-bold tracking-tight text-white md:text-5xl">
                        <AnimalPowerIcon svg={iconSvg} />
                        {power.name}
                    </h2>
                    {power.expression ? (
                        <p className="mt-3 text-xl font-semibold text-primary-100">{power.expression}</p>
                    ) : null}
                    {/* Some profiles carry the same sentence as both; say it once. */}
                    {power.lesson && power.lesson.trim() !== power.expression?.trim() ? (
                        <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">{power.lesson}</p>
                    ) : null}
                    {power.motto ? (
                        <p className="mt-4 text-base italic text-ink-300">“{power.motto}”</p>
                    ) : null}
                    {ownership}
                </div>
                <div className="justify-self-center lg:justify-self-end">
                    <div className="relative h-44 w-44 overflow-hidden border border-primary-400/20 bg-primary-400/[0.06] p-4">
                        <SpeciesArtworkImage
                            slug={artwork.slug}
                            src={artwork.src}
                            alt={artwork.alt}
                            className="h-full w-full !bg-transparent object-contain"
                            sizes="176px"
                            fit="contain"
                        />
                    </div>
                </div>
            </div>

            <div className="mt-10 flex flex-col gap-6">
                {power.basis ? <PowerBlock title={labels.basis} question={meaning?.basisQuestion} text={power.basis} /> : null}
                {power.example ? <PowerBlock title={labels.example} text={power.example} /> : null}
            </div>

            {meaning ? (
                <div
                    id="meaning"
                    className="mt-10 grid scroll-mt-28 gap-8 border-t border-primary-400/15 pt-8 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white md:[&_h3]:text-3xl [&_p]:max-w-3xl"
                >
                    <MeaningBlock title={meaning.symbolism.question} text={meaning.symbolism.answer} />
                    <MeaningBlock title={meaning.spiritAnimal.question} text={meaning.spiritAnimal.answer} />
                    <MeaningBlock title={meaning.lifeAreas.question} text={meaning.lifeAreas.intro}>
                        {meaning.lifeAreas.qualities.length > 0 ? (
                            <ul className="mt-4 flex flex-wrap gap-2 text-sm font-semibold text-primary-100 [&>li]:border [&>li]:border-primary-400/25 [&>li]:bg-primary-400/[0.08] [&>li]:px-3 [&>li]:py-1.5">
                                {meaning.lifeAreas.qualities.map((quality) => <li key={quality}>{quality}</li>)}
                            </ul>
                        ) : null}
                        {meaning.lifeAreas.example ? (
                            <p className="mt-4 text-base leading-7 text-ink-300"><span className="font-semibold text-white">In practice: </span>{meaning.lifeAreas.example}</p>
                        ) : null}
                        {lessonHref ? (
                            <Link href={lessonHref} className="mt-4 inline-block text-sm font-semibold text-primary-200 hover:text-primary-100" underline>
                                What can we learn from the {animalName}?
                            </Link>
                        ) : null}
                    </MeaningBlock>
                    {meaning.biomimicry ? (
                        <div>
                            <h3>{meaning.biomimicry.question}</h3>
                            {meaning.biomimicry.role ? <p className="mt-2 text-sm font-semibold uppercase tracking-[0.14em] text-primary-200">{meaning.biomimicry.role}</p> : null}
                            <p className="mt-3 text-lg leading-8 text-ink-200">{meaning.biomimicry.hardware}</p>
                            {meaning.biomimicry.insight ? <p className="mt-3 text-lg leading-8 text-ink-200">{meaning.biomimicry.insight}</p> : null}
                        </div>
                    ) : null}
                </div>
            ) : null}

            {dream ? (
                <div id="dream-meaning" className="mt-10 scroll-mt-28 border-t border-primary-400/15 pt-8">
                    <h3 className="font-display text-2xl font-bold text-white md:text-3xl">{dream.question}</h3>
                    <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">{dream.answer}</p>
                    <p className="mt-3 max-w-3xl text-base leading-7 text-ink-300">{dream.goodOrBad}</p>
                    <div className="mt-6 grid gap-4 md:grid-cols-2 [&>article]:border [&>article]:border-line-300 [&>article]:bg-canvas-900/40 [&>article]:p-5 [&_h4]:font-semibold [&_h4]:text-white [&_p]:mt-2 [&_p]:leading-7 [&_p]:text-ink-200">
                        {dream.scenarios.map((scenario) => (
                            <article key={scenario.title}>
                                <h4>{scenario.title}</h4>
                                <p>{scenario.reading}</p>
                            </article>
                        ))}
                    </div>
                    <p className="mt-4 text-sm text-ink-400">{dream.note}</p>
                </div>
            ) : null}
        </section>
    );
}

function PowerBlock({title, question, text}: {title: string; question?: string | null; text: string}) {
    return (
        <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{title}</h3>
            {question ? <p className="mt-2 text-sm font-medium text-ink-300">{question}</p> : null}
            <p className="mt-3 text-lg leading-8 text-ink-200">{text}</p>
        </div>
    );
}

function MeaningBlock({title, text, children}: {title: string; text: string; children?: ReactNode}) {
    return (
        <div>
            <h3>{title}</h3>
            <p className="mt-3 text-lg leading-8 text-ink-200">{text}</p>
            {children}
        </div>
    );
}
