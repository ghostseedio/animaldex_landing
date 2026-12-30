import type {ReactNode} from "react";

type RankingHeroProps = {
    title: string;
    description: string;
    /** The list's date, and what else is a number of its own. */
    facts: Array<{label: string; value: string}>;
    methodologyLabel: string;
    /** One more link beside it: the same list in another language. */
    more?: ReactNode;
    /** The way back, over the title. */
    children: ReactNode;
};

export default function RankingHero({title, description, facts, methodologyLabel, more, children}: RankingHeroProps) {
    return (
        <header className="page-head">
            {children}
            <h1>{title}</h1>
            <p>{description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.9375rem] leading-6 text-ink-300">
                <dl className="flex flex-wrap gap-x-5 gap-y-1">
                    {facts.map((fact) => (
                        <div key={fact.label} className="flex gap-1.5">
                            <dt>{fact.label}</dt>
                            <dd className="text-ink-100">{fact.value}</dd>
                        </div>
                    ))}
                </dl>
                <a href="#methodology" className="link">{methodologyLabel}</a>
                {more}
            </div>
        </header>
    );
}
