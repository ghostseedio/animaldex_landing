import Link from "@/app/[locale]/_components/link";
import {
    CreditedFigure,
    CreditedVideoFigure,
    SourceLinks,
    SourcedTableView
} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {markerLabel, mapMarkers, PIN_HEIGHT, pinWidth, placeAnchor, WORLD_HEIGHT, WORLD_WIDTH, type ArticleBlock, type MapPlace} from "@/lib/article-blocks";

// The sourced parts under an article's section. All of it is plain HTML from the server; the map is a drawing that
// loads when it comes near and needs no script.

function WorldMap({label, places}: {label: string; places: MapPlace[]}) {
    const markers = mapMarkers(places);

    return (
        <figure className="min-w-0">
            <div className="isolate relative w-full overflow-hidden rounded-lg border border-line-400" style={{aspectRatio: `${WORLD_WIDTH} / ${WORLD_HEIGHT}`}}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/native-range/world_base.svg" alt="" width={WORLD_WIDTH} height={WORLD_HEIGHT} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full opacity-30 invert light:invert-0 light:opacity-20" />
                <svg viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`} className="absolute inset-0 h-full w-full" role="group" aria-label={label}>
                    {markers.map((marker) => {
                        const width = pinWidth(marker);
                        return (
                            <a key={marker.places[0].id} href={placeAnchor(marker.places[0])} style={{textDecoration: "none"}} aria-label={marker.places.map((place) => `${place.number}. ${place.name}`).join("; ")}>
                                <title>{marker.places.map((place) => `${place.number}. ${place.name}`).join("\n")}</title>
                                <rect x={marker.x - width / 2} y={marker.y - PIN_HEIGHT / 2} width={width} height={PIN_HEIGHT} rx={PIN_HEIGHT / 2} className="fill-[color:var(--lime)] stroke-[color:var(--paper-950)]" strokeWidth={2} />
                                {/* Too small to read on a phone, where the numbered list under the map does the work. */}
                                <text x={marker.x} y={marker.y + 4} textAnchor="middle" fontSize={11.5} fontWeight={700} className="hidden fill-[color:var(--paper-950)] md:block">{markerLabel(marker)}</text>
                            </a>
                        );
                    })}
                </svg>
            </div>
            <figcaption className="mt-3 text-sm leading-6 text-ink-300">
                <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                    {places.map((place, index) => (
                        <a key={place.id} href={placeAnchor(place)} className="text-ink-200 underline underline-offset-4 hover:text-primary-100">{`${index + 1}. ${place.name}`}</a>
                    ))}
                </div>
            </figcaption>
        </figure>
    );
}

function Block({block}: {block: ArticleBlock}) {
    if (block.kind === "table") {
        return (
            <div className="flex min-w-0 flex-col gap-4">
                {block.table.intro ? <p className="max-w-3xl text-base leading-7 text-ink-200">{block.table.intro}</p> : null}
                <SourcedTableView table={block.table} />
            </div>
        );
    }

    if (block.kind === "answers") {
        return (
            <dl className="flex min-w-0 flex-col gap-5">
                {block.items.map((item) => (
                    <div key={item.question} className="border-l-2 border-[color:var(--rule-strong)] pl-4">
                        <dt className="font-display text-lg font-bold text-white">{item.question}</dt>
                        <dd className="mt-1 text-base leading-7 text-ink-200">
                            {item.answer}
                            {item.sources?.length ? <SourceLinks sources={item.sources} /> : null}
                        </dd>
                    </div>
                ))}
            </dl>
        );
    }

    if (block.kind === "photos") {
        return (
            <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2">
                {block.photos.map((item) => (
                    <div key={item.id} id={`place-${item.id}`} className="min-w-0 scroll-mt-28">
                        <p className="mb-2 font-display text-lg font-bold text-white">
                            {item.href ? <Link href={item.href} className="underline underline-offset-4 hover:text-primary-100">{item.name}</Link> : item.name}
                        </p>
                        <CreditedFigure photo={item.photo} sizes="(min-width: 768px) 30rem, 100vw" />
                    </div>
                ))}
            </div>
        );
    }

    if (block.kind === "videos") {
        return (
            <div className="grid min-w-0 grid-cols-1 gap-8 md:grid-cols-2">
                {block.videos.map((video) => <CreditedVideoFigure key={video.youtubeId} video={video} />)}
            </div>
        );
    }

    return <WorldMap label={block.label} places={block.places} />;
}

export default function ArticleBlocks({blocks}: {blocks: ArticleBlock[]}) {
    // Short answers are text and keep the text's column; tables, photos and maps may stand wider.
    const wide = blocks.some((block) => block.kind !== "answers");

    return (
        <div className={`${wide ? "span-wide " : ""}my-8 flex min-w-0 flex-col gap-10`}>
            {blocks.map((block, index) => <Block key={index} block={block} />)}
        </div>
    );
}
