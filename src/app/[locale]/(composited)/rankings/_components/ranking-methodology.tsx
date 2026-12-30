type RankingMethodologyProps = {
    title: string;
    description: string;
    items: string[];
    factorsTitle?: string;
    factors?: string[];
    /** The section's anchor (default "methodology": the hero's link); a second section on a page needs its own. */
    id?: string;
};

export default function RankingMethodology({
    title,
    description,
    items,
    factorsTitle,
    factors,
    id = "methodology"
}: RankingMethodologyProps) {
    return (
        <section id={id} className="max-w-[44rem] scroll-mt-24">
            <h2 className="part-title">{title}</h2>
            {description ? <p className="part-intro">{description}</p> : null}
            {factors && factors.length > 0 ? (
                <>
                    {factorsTitle ? <h3 className="label mt-5">{factorsTitle}</h3> : null}
                    <ul className="mt-2 list-disc text-base leading-7 text-ink-200 marker:text-ink-400 [padding-inline-start:1.25rem]">
                        {factors.map((factor) => <li key={factor}>{factor}</li>)}
                    </ul>
                </>
            ) : null}
            <div className="mt-4 flex flex-col gap-3 text-base leading-7 text-ink-200">
                {items.map((item) => <p key={item}>{item}</p>)}
            </div>
        </section>
    );
}
