import Link from "@/app/[locale]/_components/link";
import type {CelebrityWildProfile} from "@/data/what-animal-am-i-page";
import {speciesPictureSrc} from "@/data/species-artwork-index";

type CelebrityWildProfileCarouselProps = {
    profiles: CelebrityWildProfile[];
    copy: {
        title: string;
        description: string;
        disclaimer: string;
        originLabel: string;
        apexLabel: string;
        activeLabel: string;
    };
};

/** One person after another, side by side: the browser's own sideways scrolling, with everybody in the page's HTML. */
export default function CelebrityWildProfileCarousel({profiles, copy}: CelebrityWildProfileCarouselProps) {
    return (
        <section>
            <h2 className="part-title">{copy.title}</h2>
            <p className="part-intro">{copy.description}</p>
            <ul className="-mx-4 mt-5 flex snap-x scroll-px-4 gap-6 overflow-x-auto overscroll-x-contain px-4 pb-4 md:-mx-8 md:gap-10 md:scroll-px-8 md:px-8 [&>li]:w-[85%] [&>li]:max-w-[24rem] [&>li]:shrink-0 [&>li]:snap-start">
                {profiles.map((profile) => (
                    <li key={profile.id}>
                        <h3 className="part-title-sm">{profile.name}</h3>
                        <p className="label mt-1">{profile.roleLabel}</p>
                        <p className="mt-2 leading-7 text-ink-200">{profile.summary}</p>
                        <ul className="picks mt-4 [&_a]:!items-start">
                            {([[copy.originLabel, profile.origin], [copy.apexLabel, profile.apex], [copy.activeLabel, profile.active]] as const).map(([label, match]) => (
                                <li key={label}>
                                    <Link href={`/animals/${match.speciesSlug}`}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={speciesPictureSrc(match.speciesSlug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                        <div>
                                            <p>{label}</p>
                                            <h4 className="font-sans text-[1.0625rem] font-semibold leading-[1.375rem] text-white">{match.speciesName}</h4>
                                            <p>{match.rationale}</p>
                                        </div>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ul>
            <p className="mt-3 max-w-2xl text-[0.9375rem] leading-6 text-ink-300">{copy.disclaimer}</p>
        </section>
    );
}
