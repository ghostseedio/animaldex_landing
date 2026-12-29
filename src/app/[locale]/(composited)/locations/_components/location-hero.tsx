import Image from "next/image";

type LocationHeroProps = {
    title: string;
    description: string;
    regionTypeLabel: string;
    featuredImage: {
        src: string;
        alt: string;
        width: number;
        height: number;
        caption?: string;
    };
    /** The small tiles under the description. */
    facts: [label: string, value: string][];
    /** "AnimalDex animals in Zambia", "159 species", and the way down to the list. Null for a place without one. */
    recorded: {label: string; value: string; link: string} | null;
};

export default function LocationHero({title, description, regionTypeLabel, featuredImage, facts, recorded}: LocationHeroProps) {
    return (
        <section className="grid min-w-0 gap-6 border-b border-line-300 pb-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(26rem,0.75fr)] lg:items-start">
            <div className="min-w-0">
                <span className="inline-flex w-fit border border-primary-500/30 bg-primary-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">
                    {regionTypeLabel}
                </span>
                <h1 className="mt-5 max-w-4xl break-words font-display text-3xl font-bold leading-[1.05] text-white md:text-5xl lg:text-6xl">
                    {title}
                </h1>
                <p className="mt-5 max-w-3xl text-base leading-8 text-ink-200 md:text-lg">{description}</p>
                <dl className="mt-6 grid grid-cols-2 gap-3 text-sm [&>div]:border [&>div]:border-line-400 [&>div]:bg-surface-900/55 [&>div]:p-3 [&_dd]:mt-1 [&_dd]:font-semibold [&_dd]:text-white [&_dt]:text-ink-400">
                    {facts.map(([label, value]) => (
                        <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    ))}
                    {recorded ? (
                        <div className="col-span-2">
                            <dt>{recorded.label}</dt>
                            <dd>
                                {recorded.value} · <a href="#all-animals" className="text-primary-200 underline underline-offset-4 hover:text-primary-100">{recorded.link}</a>
                            </dd>
                        </div>
                    ) : null}
                </dl>
            </div>
            <figure className="overflow-hidden border border-line-300 bg-surface-900/75">
                <Image
                    src={featuredImage.src}
                    alt={featuredImage.alt}
                    width={featuredImage.width}
                    height={featuredImage.height}
                    sizes="(min-width: 1024px) 36rem, 100vw"
                    priority
                    className="aspect-[4/3] w-full object-cover"
                />
                {featuredImage.caption ? (
                    <figcaption className="border-t border-line-400 px-4 py-3 text-xs leading-5 text-ink-400">
                        {featuredImage.caption}
                    </figcaption>
                ) : null}
            </figure>
        </section>
    );
}
