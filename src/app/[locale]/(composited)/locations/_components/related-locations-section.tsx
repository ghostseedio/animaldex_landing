import Link from "@/app/[locale]/_components/link";
import LocationFamily, {type GuideLink} from "@/app/[locale]/(composited)/locations/_components/location-family";

type RelatedLocationsSectionProps = {
    title: string;
    description: string;
    readLocationLabel: string;
    items: Array<{
        slug: string;
        title: string;
        description: string;
        regionTypeLabel: string;
        /** The guide exists in English only: an Indonesian page links the English address. */
        englishOnly?: boolean;
    }>;
    /** The guides around this place, inside it and next to it, under the cards. */
    family: [label: string, guides: GuideLink[]][];
};

export default function RelatedLocationsSection({
    title,
    description,
    readLocationLabel,
    items,
    family
}: RelatedLocationsSectionProps) {
    if (items.length === 0 && family.length === 0) {
        return null;
    }

    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
                <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{description}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>article]:flex [&>article]:flex-col [&>article]:gap-3 [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/75 [&>article]:p-5 [&_h3]:break-words [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:leading-tight [&_h3]:text-white [&_h3>a:hover]:text-primary-100">
                {items.map((item) => {
                    const locale = item.englishOnly ? "en" : undefined;
                    return (
                        <article key={item.slug}>
                            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{item.regionTypeLabel}</span>
                            <h3><Link href={`/locations/${item.slug}`} locale={locale}>{item.title}</Link></h3>
                            <p className="text-sm leading-6 text-ink-200">{item.description}</p>
                            <Link href={`/locations/${item.slug}`} locale={locale} className="mt-auto w-fit text-sm font-semibold text-primary-200 hover:text-primary-100" underline>
                                {readLocationLabel}
                            </Link>
                        </article>
                    );
                })}
            </div>
            {family.length ? <LocationFamily groups={family} /> : null}
        </section>
    );
}
