import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import type {DreamReading} from "@/lib/animal-dream-reading";
import type {AnimalMeaningSections} from "@/lib/animal-meaning-sections";
import {isNamedInPlural, theAnimalInSentence} from "@/lib/animal-name";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";

type SpeciesAnimalPowerGuideProps = {
    animalName: string;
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
    /** The part of that page about what the animal symbolizes, for the animals whose page has it. */
    symbolismHref: string | null;
    /** What makes this Power yours, for whoever is reading, and "Talk to it". */
    ownership: ReactNode;
    /** The Trial that gives this lesson, acted out, for the animals that have the clip. */
    trialScene?: ReactNode;
    /** The short version of its case, where one is published. */
    caseShort?: ReactNode;
    labels: {eyebrow: string; basis: string; example: string};
};

/** The texts of the folds take their look from here, once for all of them. */
const FOLDS_CLASS = "mt-10 max-w-[52rem] scroll-mt-24 border-t border-white/10 [&_h4]:mt-5 [&_h4]:font-semibold [&_h4]:text-ink-100 [&_p+p]:mt-3";

/**
 * "Its lesson": the page's one Power block (newcomer UX vet, 2026-10-30, P0-3). The lesson stands open; what the animal
 * means, and what it means in a dream, is behind the question it answers. All of it is in the page from the start.
 *
 * Drawn through species-islands, so the page passes its texts once and the
 * markup around them is not written into the page a second time.
 */
export default function SpeciesAnimalPowerGuide({
    animalName,
    power,
    iconSvg,
    dream,
    meaning,
    lessonHref,
    symbolismHref,
    ownership,
    trialScene,
    caseShort,
    labels
}: SpeciesAnimalPowerGuideProps) {
    return (
        <section id="animal-power" className="scroll-mt-24">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
                <div>
                    <p className="label">{labels.eyebrow}</p>
                    <h2 className="part-title mt-1">
                        <AnimalPowerIcon svg={iconSvg} />
                        {power.name}
                    </h2>
                    {/* The lesson in one line. Where its expression says something else, that leads and the lesson follows. */}
                    {power.expression || power.lesson ? (
                        <p className="mt-3 text-xl font-semibold leading-snug text-primary-100">{power.expression || power.lesson}</p>
                    ) : null}
                    {power.expression && power.lesson ? (
                        <p className="mt-3 max-w-[44rem] text-lg leading-8 text-ink-200">{power.lesson}</p>
                    ) : null}
                    {power.motto ? <p className="mt-3 text-ink-300">“{power.motto}”</p> : null}
                    {ownership}
                </div>
                <div className="flex flex-col gap-8">
                    {power.basis ? <PowerBlock title={labels.basis} question={meaning?.basisQuestion} text={power.basis} /> : null}
                    {power.example ? <PowerBlock title={labels.example} text={power.example} /> : null}
                    {trialScene}
                </div>
            </div>

            {caseShort}

            {meaning ? (
                <div id="meaning" className={FOLDS_CLASS}>
                    <Fold title={meaning.symbolism.question} open>
                        <p>{meaning.symbolism.answer}</p>
                        {symbolismHref ? <p><Link href={symbolismHref} className="link">{`More on what ${theAnimalInSentence(animalName)} ${isNamedInPlural(animalName) ? "symbolize" : "symbolizes"}`}</Link></p> : null}
                    </Fold>
                    <Fold title={meaning.spiritAnimal.question}><p>{meaning.spiritAnimal.answer}</p></Fold>
                    <Fold title={meaning.lifeAreas.question}>
                        <p>{meaning.lifeAreas.intro}</p>
                        {meaning.lifeAreas.qualities.length > 0 ? <p className="font-semibold text-ink-100">{meaning.lifeAreas.qualities.join(", ")}</p> : null}
                        {meaning.lifeAreas.example ? (
                            <p><span className="font-semibold text-ink-100">In practice: </span>{meaning.lifeAreas.example}</p>
                        ) : null}
                        {lessonHref ? <p><Link href={lessonHref} className="link">What can we learn from the {animalName}?</Link></p> : null}
                    </Fold>
                    {meaning.biomimicry ? (
                        <Fold title={meaning.biomimicry.question}>
                            {meaning.biomimicry.role ? <p className="font-semibold text-ink-100">{meaning.biomimicry.role}</p> : null}
                            <p>{meaning.biomimicry.hardware}</p>
                            {meaning.biomimicry.insight ? <p>{meaning.biomimicry.insight}</p> : null}
                        </Fold>
                    ) : null}
                    {dream ? (
                        <Fold title={dream.question} id="dream-meaning">
                            <p>{dream.answer}</p>
                            <p>{dream.goodOrBad}</p>
                            {dream.scenarios.map((scenario) => (
                                <div key={scenario.title}>
                                    <h4>{scenario.title}</h4>
                                    <p>{scenario.reading}</p>
                                </div>
                            ))}
                            <p className="text-sm text-ink-400">{dream.note}</p>
                        </Fold>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
}

function PowerBlock({title, question, text}: {title: string; question?: string | null; text: string}) {
    return (
        <div className="max-w-[44rem]">
            <h3 className="part-title-sm">{title}</h3>
            {question ? <p className="mt-2 font-medium text-ink-300">{question}</p> : null}
            <p className="mt-2 leading-7 text-ink-200">{text}</p>
        </div>
    );
}

/** A link that names the `id` opens the fold by itself: it stands inside. (The browser may do so before React takes over.) */
function Fold({title, id, open, children}: {title: string; id?: string; open?: boolean; children: ReactNode}) {
    return (
        <details className="fold" open={open} suppressHydrationWarning>
            <summary><h3>{title}</h3></summary>
            <div id={id} className={id ? "scroll-mt-36" : undefined}>{children}</div>
        </details>
    );
}
