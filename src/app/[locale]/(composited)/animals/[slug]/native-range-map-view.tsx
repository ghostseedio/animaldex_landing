import Link from "@/app/[locale]/_components/link";

/** One region of the range: its name, its colour, and its shape on the map (none for a region we have no shape for). */
export type NativeRangeRegion = {name: string; color: string; shape: string | null};

/** All that the card says, worked out from the animal on the server (native-range-map-card.tsx). */
export type NativeRangeFacts = {
    /** "Broad land range". */
    kind: string | null;
    /** The range in words, when there is no map to show it. */
    place: string | null;
    regions: NativeRangeRegion[];
    /** The world under the shapes; null when there is nothing to draw on it. */
    world: string | null;
    habitat: string | null;
};

export type NativeRangeMapViewProps = {
    facts: NativeRangeFacts;
    labels: {title: string; missingAssets: string};
    variant?: "default" | "animal-card";
    layout?: "compact" | "wide";
    wildHint?: boolean;
};

/**
 * The map: the world with each region's shape over it. Every layer is a colour cut out by an svg, and the cutting is said
 * once here for all of them: an animal of the whole world has ten.
 *
 * The shape is drawn by the layer's own `::before`, because the mask would cut off a shadow on the same element.
 * Its colours also stay in the system's high-contrast mode, which would leave an empty map.
 */
const MAP_CLASS = [
    "[forced-color-adjust:none]",
    "[&>i]:absolute [&>i]:inset-0",
    "[&>i]:before:absolute [&>i]:before:inset-0 [&>i]:before:bg-[color:var(--c)] [&>i]:before:content-['']",
    "[&>i]:before:[mask:var(--m)_center/contain_no-repeat]"
].join(" ");

function MapLayers({facts}: {facts: NativeRangeFacts}) {
    const layer = (color: string, shape: string) => ({"--c": color, "--m": `url(${shape})`}) as Record<string, string>;
    return (
        <>
            {facts.world ? <i style={layer("rgb(var(--c-white) / 0.12)", facts.world)} /> : null}
            {facts.regions.map((region) => (region.shape ? <i key={region.name} style={layer(region.color, region.shape)} /> : null))}
        </>
    );
}

const PILL_CLASS = "w-fit rounded-tag px-[10px] py-[6px] text-[11px] font-semibold leading-[14px]";

const color = (region: NativeRangeRegion) => ({"--c": region.color}) as Record<string, string>;

/** The card of the app: the map, the regions as dots, and "Search near me". */
function AnimalCard({facts, wide, wildHint}: {facts: NativeRangeFacts; wide: boolean; wildHint: boolean}) {
    return (
        <div className={`flex w-full flex-col gap-[10px] border-b border-white/10 bg-[linear-gradient(135deg,rgba(167,244,50,0.08),rgba(255,255,255,0.03))] px-5 py-[18px] ${
            wide ? "lg:gap-3 lg:border lg:px-6 lg:py-6" : ""
        }`}>
            <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="h-[17px] w-[17px] shrink-0 text-primary-400" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2a10 10 0 1 0 10 10A10.011 10.011 0 0 0 12 2Zm6.91 6h-3.03a15.7 15.7 0 0 0-1.36-3.19A8.04 8.04 0 0 1 18.91 8ZM12 4c.83 1.2 1.45 2.54 1.82 4h-3.64A12.54 12.54 0 0 1 12 4ZM4.26 14a7.82 7.82 0 0 1 0-4h3.4a16.7 16.7 0 0 0 0 4h-3.4Zm.83 2h3.03c.3 1.12.76 2.2 1.36 3.19A8.04 8.04 0 0 1 5.09 16Zm3.03-8H5.09a8.04 8.04 0 0 1 4.39-3.19A15.7 15.7 0 0 0 8.12 8ZM12 20a12.54 12.54 0 0 1-1.82-4h3.64A12.54 12.54 0 0 1 12 20Zm2.19-6H9.81a14.58 14.58 0 0 1 0-4h4.38a14.58 14.58 0 0 1 0 4Zm.33 5.19A15.7 15.7 0 0 0 15.88 16h3.03a8.04 8.04 0 0 1-4.39 3.19ZM16.34 14a16.7 16.7 0 0 0 0-4h3.4a7.82 7.82 0 0 1 0 4h-3.4Z" />
                </svg>
                <div className="min-w-0">
                    <h3 className="text-[12px] font-medium leading-[15px] text-white">Native range</h3>
                    <p className="text-[11px] font-semibold leading-[14px] text-white/60">Natural range, not this capture location</p>
                </div>
            </div>

            {facts.kind ? <span className={`${PILL_CLASS} bg-white/[0.04] text-white/[0.62]`}>{facts.kind}</span> : null}

            {facts.world ? (
                <>
                    <div className={`relative h-[168px] w-full overflow-hidden border border-white/[0.07] bg-[linear-gradient(135deg,rgba(255,255,255,0.03),rgba(0,0,0,0.14))] p-3 ${wide ? "lg:h-[230px]" : ""}`}>
                        <div className={`absolute inset-3 ${MAP_CLASS} [&>i+i]:mix-blend-screen [&>i+i]:[filter:drop-shadow(0_6px_12px_var(--c))]`}>
                            <MapLayers facts={facts} />
                        </div>
                    </div>
                    <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2 text-[11px] font-semibold leading-[14px] text-white/[0.62] [&>p]:flex [&>p]:min-w-0 [&>p]:items-center [&>p]:gap-2 [&>p]:rounded-full [&>p]:bg-white/[0.03] [&>p]:px-[10px] [&>p]:py-[7px] [&>p]:before:h-2 [&>p]:before:w-2 [&>p]:before:shrink-0 [&>p]:before:rounded-full [&>p]:before:bg-[color:var(--c)] [&>p]:before:content-[''] [&_span]:truncate [&>[data-off]]:before:opacity-35 [&>[data-off]>span]:opacity-65">
                        {facts.regions.map((region) => (
                            <p key={region.name} style={color(region)} data-off={region.shape ? undefined : ""}><span>{region.name}</span></p>
                        ))}
                    </div>
                </>
            ) : <span className={`${PILL_CLASS} bg-primary-400/[0.12] text-primary-400`}>{facts.place}</span>}

            {facts.habitat ? <p className="text-[15px] font-medium leading-[20px] text-white/[0.62]">{facts.habitat}</p> : null}
            {wildHint ? (
                <div className="border border-white/[0.08] bg-white/[0.03] p-3">
                    <p className="text-[11px] font-semibold text-white/60">Wild reward hint</p>
                    <p className="mt-1.5 text-[15px] font-medium leading-5 text-primary-400/90">First-time wild species earn bonus rewards, including 1 free credit.</p>
                </div>
            ) : null}
            <Link
                href="/locations"
                className="btn btn-main btn-sm flex mt-1 w-full"
            >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[13px] w-[13px]" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="10" cy="10" r="5.5" />
                    <path d="m14.2 14.2 4.3 4.3M10 6.8v6.4M6.8 10h6.4" strokeLinecap="round" />
                </svg>
                <span>Search near me</span>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-auto h-[11px] w-[11px] opacity-70" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path d="m9 5 7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </Link>
        </div>
    );
}

/** On the animal's page: the map and its regions, flat on the page. Without a map there is nothing to add to the words. */
function GuideMap({facts, labels}: {facts: NativeRangeFacts; labels: NativeRangeMapViewProps["labels"]}) {
    if (!facts.world) return null;
    return (
        <figure>
            <figcaption>
                <h3 className="part-title-sm">{labels.title}</h3>
                {facts.kind ? <p className="mt-1 text-ink-300">{facts.kind}</p> : null}
            </figcaption>
            <div aria-hidden="true" className={`relative mt-3 aspect-[2/1] ${MAP_CLASS}`}><MapLayers facts={facts} /></div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem] text-ink-200 [&>li]:flex [&>li]:items-center [&>li]:gap-2 [&>li]:before:h-2.5 [&>li]:before:w-2.5 [&>li]:before:rounded-full [&>li]:before:bg-[color:var(--c)] [&>li]:before:content-[''] [&>li]:before:[forced-color-adjust:none] [&>[data-off]]:before:bg-ink-400">
                {facts.regions.map((region) => <li key={region.name} style={color(region)} data-off={region.shape ? undefined : ""}>{region.name}</li>)}
            </ul>
            {facts.regions.some((region) => !region.shape) ? <p className="mt-2 text-sm text-ink-300">{labels.missingAssets}</p> : null}
        </figure>
    );
}

export default function NativeRangeMapView({facts, labels, variant = "default", layout = "compact", wildHint = false}: NativeRangeMapViewProps) {
    return variant === "animal-card"
        ? <AnimalCard facts={facts} wide={layout === "wide"} wildHint={wildHint} />
        : <GuideMap facts={facts} labels={labels} />;
}
