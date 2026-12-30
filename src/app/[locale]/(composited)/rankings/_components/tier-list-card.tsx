import Link from "@/app/[locale]/_components/link";
import ResponsiveImageWithFallback from "@/app/[locale]/(composited)/rankings/_components/responsive-image-with-fallback";

export type TierListCardData = {
    slug: string;
    title: string;
    description: string;
    category: string;
    categoryLabel: string;
    image: {
        src: string;
        alt: string;
        width: number;
        height: number;
    };
    /** What the list measures: the search finds it, the tile does not show it. */
    methodologyLabel: string;
};

/** One tier list as a tile (`tiles tiles-photo`): its cover, its name and what it says, all of it one link. */
export default function TierListCard({item}: {item: TierListCardData}) {
    return (
        <li>
            <Link href={`/tier-list/${item.slug}`}>
                <ResponsiveImageWithFallback
                    src={item.image.src}
                    alt={item.image.alt}
                    width={item.image.width}
                    height={item.image.height}
                    sizes="(min-width: 1024px) 24vw, (min-width: 768px) 31vw, 46vw"
                />
                <h3>{item.title}</h3>
                <p>{item.description}</p>
            </Link>
        </li>
    );
}
