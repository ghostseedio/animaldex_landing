import Link from "@/app/[locale]/_components/link";

type RelatedRankingsSectionProps = {
    title: string;
    description: string;
    items: Array<{
        slug: string;
        title: string;
        description: string;
    }>;
};

/** Other lists to go on with: one row each, as NextLinks draws them. */
export default function RelatedRankingsSection({title, description, items}: RelatedRankingsSectionProps) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section className="max-w-3xl">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <ul className="rows mt-5">
                {items.map((item) => (
                    <li key={item.slug}>
                        <Link href={`/tier-list/${item.slug}`} className="row">
                            <div className="min-w-0">
                                <h3 className="font-sans text-[1.0625rem] font-semibold leading-snug text-white">{item.title}</h3>
                                <p className="mt-0.5 line-clamp-2 text-[0.9375rem] leading-5 text-ink-300">{item.description}</p>
                            </div>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
