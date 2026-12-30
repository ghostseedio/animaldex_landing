import GuideRows from "@/app/[locale]/(composited)/locations/_components/guide-rows";
import LocationFamily, {type GuideLink} from "@/app/[locale]/(composited)/locations/_components/location-family";

type RelatedLocationsSectionProps = {
    title: string;
    description: string;
    items: Array<{
        slug: string;
        title: string;
        description: string;
        englishOnly?: boolean;
    }>;
    /** The guides around this place, inside it and next to it, under the rows. */
    family: [label: string, guides: GuideLink[]][];
};

export default function RelatedLocationsSection({title, description, items, family}: RelatedLocationsSectionProps) {
    return (
        <GuideRows
            title={title}
            intro={description}
            rows={items.map((item) => ({href: `/locations/${item.slug}`, title: item.title, note: item.description, englishOnly: item.englishOnly}))}
        >
            {family.length ? <LocationFamily groups={family} /> : null}
        </GuideRows>
    );
}
