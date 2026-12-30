import Image from "next/image";
import type {ReactNode} from "react";

type LocationHeroProps = {
    /** The way back, over the title. */
    breadcrumbs: ReactNode;
    title: string;
    description: string;
    featuredImage: {
        src: string;
        alt: string;
        width: number;
        height: number;
        caption?: string;
    };
    /** The short facts under the photo, or beside it on a wide screen. */
    facts: [label: string, value: string][];
    /** "AnimalDex animals in Zambia", "159 species", and the way down to the list. Null for a place without one. */
    recorded: {label: string; value: string; link: string} | null;
};

export default function LocationHero({breadcrumbs, title, description, featuredImage, facts, recorded}: LocationHeroProps) {
    return (
        <header className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:grid-rows-[auto_1fr] lg:gap-x-12">
            <div className="page-head min-w-0">
                {breadcrumbs}
                <h1 className="break-words">{title}</h1>
                <p>{description}</p>
            </div>
            <figure className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <Image
                    src={featuredImage.src}
                    alt={featuredImage.alt}
                    width={featuredImage.width}
                    height={featuredImage.height}
                    sizes="(min-width: 1024px) 34rem, 100vw"
                    priority
                    className="aspect-[4/3] w-full rounded-control bg-white/[0.06] object-cover"
                />
                {featuredImage.caption ? <figcaption className="label-sm mt-2">{featuredImage.caption}</figcaption> : null}
            </figure>
            <dl className="grid max-w-3xl grid-cols-2 gap-x-6 gap-y-3 self-start border-y border-white/10 py-4 text-[0.9375rem] leading-6 [&_dd]:font-semibold [&_dd]:text-white">
                {facts.map(([label, value]) => (
                    <div key={label}>
                        <dt className="label-sm">{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
                {recorded ? (
                    <div className="col-span-2">
                        <dt className="label-sm">{recorded.label}</dt>
                        <dd>{recorded.value} · <a href="#all-animals" className="link">{recorded.link}</a></dd>
                    </div>
                ) : null}
            </dl>
        </header>
    );
}
