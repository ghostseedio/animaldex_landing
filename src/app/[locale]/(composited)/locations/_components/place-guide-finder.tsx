import Link from "@/app/[locale]/_components/link";
import type {PlaceGuide} from "@/data/location-hub";
import {getPlaceGuideLocationName} from "@/data/location-places";
import type {ScopedTranslator} from "@/loaders/translation";

type PlaceGuidesProps = {
    guides: PlaceGuide[];
    /** The words of `locations`. */
    t: ScopedTranslator;
    /** "8 guides". */
    count: (guides: number) => string;
};

const KINDS = [
    {kind: "zoos", title: "zoosAndParks", name: "zoosIn", about: "zooGuideDescription"},
    {kind: "wildlife-reserves", title: "wildlifeReserves", name: "reservesIn", about: "reserveGuideDescription"}
] as const;

/** The pages about the zoos and about the reserves of a place: two fold-outs with a row for each page. */
export default function PlaceGuides({guides, t, count}: PlaceGuidesProps) {
    return (
        <section>
            <h2 className="part-title">{t("findPlacesTitle")}</h2>
            <p className="part-intro">{[t("findPlacesBenefits.plan"), t("findPlacesBenefits.species"), t("findPlacesBenefits.capture")].join(" · ")}</p>
            <div className="mt-5 border-t border-white/10">
                {KINDS.map(({kind, title, name, about}) => {
                    const listed = guides.filter((guide) => guide.kind === kind);
                    return (
                        <details key={kind} className="fold">
                            <summary>
                                <h3>{t(title)}</h3>
                                <span className="min-w-0 flex-1 text-[0.9375rem] font-medium text-ink-300">{count(listed.length)}</span>
                            </summary>
                            <ul className="grid !max-w-none gap-x-10 md:grid-cols-2 [&>li]:border-t [&>li]:border-white/10 [&_h4]:font-sans [&_h4]:text-[1.0625rem] [&_h4]:font-semibold [&_h4]:text-white [&_p]:mt-0.5 [&_p]:text-[0.9375rem] [&_p]:leading-5 [&_p]:text-ink-300">
                                {listed.map(({page, places, animals}) => {
                                    const location = getPlaceGuideLocationName(page.slug, page.name);
                                    return (
                                        <li key={page.slug}>
                                            <Link href={`/locations/${page.slug}/${kind}`} className="row h-full">
                                                <div className="min-w-0">
                                                    <h4>{t(name, {location})}</h4>
                                                    <p>{`${places} ${t("placesStat")} · ${animals.length} ${t("animalsStat")}: ${animals.slice(0, 4).join(", ")}`}</p>
                                                    <p>{t(about, {location})}</p>
                                                </div>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </details>
                    );
                })}
            </div>
        </section>
    );
}
