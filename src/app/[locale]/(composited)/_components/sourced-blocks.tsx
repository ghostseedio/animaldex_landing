import Image from "next/image";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import type {CreditedPhoto, CreditedVideo, PhotoCredit, SourcedCell, SourcedTable, SourceLink} from "@/lib/sourced-content";

// The sourced parts of lists, matchups, lesson pages and articles: a table with a source for every row, a photo with its
// maker, somebody else's film with its credit. All of it is plain HTML from the server.

const SOURCE = "link !font-normal";

/** The sources of a statement, each a link to the page that holds the fact. */
export function SourceLinks({sources}: {sources: readonly SourceLink[]}) {
    return (
        <span className="flex flex-wrap gap-x-3 text-sm leading-6">
            {sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className={SOURCE}>{source.name}</a>)}
        </span>
    );
}

/** A section with its heading, straight on the page. `id` is where a link can jump to. */
export function SourcedSection({id, title, intro, children}: {id?: string; title: string; intro?: string; children: ReactNode}) {
    return (
        <section id={id} className="flex min-w-0 scroll-mt-24 flex-col gap-5">
            <div>
                <h2 className="part-title">{title}</h2>
                {intro ? <p className="part-intro">{intro}</p> : null}
            </div>
            {children}
        </section>
    );
}

/**
 * Said once for the whole table. On a phone every row is a block of lines, each with the name of its column before it;
 * the rank stands beside the name, and the sources beside the word "Source" where they fit. On a wide screen no word
 * breaks: a column is always as wide as its longest word, and a table that is wider than the page scrolls.
 */
const TABLE = [
    "sourced-table block w-full border-collapse text-base leading-6 text-ink-200 md:table md:leading-7 md:[overflow-wrap:normal]",
    "[&_thead]:sr-only md:[&_thead]:not-sr-only [&_tbody]:block md:[&_tbody]:table-row-group [&_th]:[text-align:start]",
    "[&_thead_th]:py-3 [&_thead_th]:[padding-inline-end:var(--gap)] [&_thead_th]:text-sm [&_thead_th]:font-semibold [&_thead_th]:text-ink-300",
    "[&_tr]:border-b [&_tr]:border-white/10 [&_tbody_tr]:grid [&_tbody_tr]:grid-cols-[auto_minmax(0,1fr)] [&_tbody_tr]:items-center [&_tbody_tr]:gap-x-3 [&_tbody_tr]:py-3 [&_tbody_tr>*]:col-span-2 md:[&_tbody_tr]:table-row md:[&_tbody_tr]:py-0",
    "[&_td:first-child]:col-span-1 [&_td:first-child]:mt-0 [&_td:first-child]:text-ink-300 before:[&_td:first-child]:hidden [&_td:first-child+th]:col-span-1",
    "[&_tbody_th]:block [&_tbody_th]:font-semibold [&_tbody_th]:text-white md:[&_tbody_th]:table-cell md:[&_tbody_th]:py-3 md:[&_tbody_th]:[padding-inline-end:var(--gap)] md:[&_tbody_th]:align-top",
    "[&_td]:mt-1 [&_td]:block md:[&_td]:mt-0 md:[&_td]:table-cell md:[&_td]:py-3 md:[&_td]:[padding-inline-end:var(--gap)] md:[&_td]:align-top",
    "before:[&_td]:text-sm before:[&_td]:font-semibold before:[&_td]:text-ink-300 before:[&_td]:content-[attr(data-label)_':_'] md:before:[&_td]:hidden"
].join(" ");

/** The room between two columns. Six columns or more stand closer together until the screen is wide enough for them. */
const columnGap = (columns: number) => columns > 5 ? "[--gap:0.75rem] xl:[--gap:1.5rem]" : "[--gap:1.5rem]";

function Cell({cell}: {cell: SourcedCell}) {
    if (typeof cell === "string") return <>{cell}</>;

    return (
        <>
            {cell.href ? <Link href={cell.href} className={SOURCE}>{cell.text}</Link> : cell.text}
            {cell.sources?.length ? <SourceLinks sources={cell.sources} /> : null}
        </>
    );
}

/** The row's name: with the animal's drawing and a link to its page where the row is about one. */
function RowName({cell, speciesSlug}: {cell: SourcedCell; speciesSlug?: string}) {
    if (!speciesSlug) return <Cell cell={cell} />;

    const name = (
        <span className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={speciesPictureSrc(speciesSlug)} alt="" width={44} height={44} loading="lazy" decoding="async" className="h-[44px] w-[44px] shrink-0 object-contain" />
            <span className="min-w-0 [overflow-wrap:anywhere] md:[overflow-wrap:normal]">{typeof cell === "string" ? cell : cell.text}</span>
        </span>
    );

    return isPublishedAnimalSlug(speciesSlug)
        ? <Link href={`/animals/${originalAnimalSlug(speciesSlug)}`} className="flex min-h-11 w-fit max-w-full items-center decoration-primary-400/60 underline-offset-4 hover:underline">{name}</Link>
        : name;
}

/** The two columns a table adds by itself, for a page in another language. */
export type SourcedTableLabels = {rankLabel?: string; sourceLabel?: string};

/** The table alone, for a section that has its own heading. */
export function SourcedTableView({table, rankLabel = "Rank", sourceLabel = "Source"}: {table: SourcedTable} & SourcedTableLabels) {
    const withSources = table.rows.some((row) => row.sources?.length);
    const columns = table.columns.length + (table.ranked ? 1 : 0) + (withSources ? 1 : 0);
    const look = `${TABLE} ${columnGap(columns)}`;

    return (
        <div className="flex min-w-0 flex-col gap-3">
            <div className="md:overflow-x-auto">
                <table className={withSources ? `${look} [&_td:last-child>span]:inline-flex md:[&_td:last-child>span]:flex` : look} aria-label={table.title}>
                    <thead>
                        <tr>
                            {table.ranked ? <th scope="col">{rankLabel}</th> : null}
                            {table.columns.map((column) => column ? <th key={column} scope="col">{column}</th> : <td key="corner" />)}
                            {withSources ? <th scope="col">{sourceLabel}</th> : null}
                        </tr>
                    </thead>
                    <tbody>
                        {table.rows.map((row, index) => (
                            <tr key={`${index}-${typeof row.cells[0] === "string" ? row.cells[0] : row.cells[0].text}`}>
                                {table.ranked ? <td data-label={rankLabel}>{`#${index + 1}`}</td> : null}
                                <th scope="row"><RowName cell={row.cells[0]} speciesSlug={row.speciesSlug} /></th>
                                {row.cells.slice(1).map((cell, at) => <td key={table.columns[at + 1]} data-label={table.columns[at + 1]}><Cell cell={cell} /></td>)}
                                {withSources ? <td data-label={sourceLabel}>{row.sources?.length ? <SourceLinks sources={row.sources} /> : null}</td> : null}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {table.note ? <p className="max-w-[44rem] text-sm leading-6 text-ink-300">{table.note}</p> : null}
            {table.noteSources?.length ? <SourceLinks sources={table.noteSources} /> : null}
        </div>
    );
}

/** A table with its heading. */
export function SourcedTableSection({table, ...labels}: {table: SourcedTable} & SourcedTableLabels) {
    return (
        <SourcedSection id={table.id} title={table.title} intro={table.intro}>
            <SourcedTableView table={table} {...labels} />
        </SourcedSection>
    );
}

/** Who made a photo and under which licence, each a link. */
export function PhotoCreditLine({credit}: {credit: PhotoCredit}) {
    return (
        <span>
            {"Photo: "}
            <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer" className={SOURCE}>{credit.author}</a>
            {", "}
            {credit.licenceUrl ? <a href={credit.licenceUrl} target="_blank" rel="noopener noreferrer license" className={SOURCE}>{credit.licence}</a> : credit.licence}
            {credit.changes ? `. ${credit.changes}` : "."}
        </span>
    );
}

/** A photo with who made it and under which licence. Marks are drawn over it, so the file itself stays as it was. */
/** `eager` loads a picture at once without giving it the first place that `priority` does. */
export function CreditedFigure({photo, sizes, priority = false, eager = false}: {photo: CreditedPhoto; sizes: string; priority?: boolean; eager?: boolean}) {
    return (
        <figure className="min-w-0">
            <div className="relative">
                <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} sizes={sizes} priority={priority} loading={eager && !priority ? "eager" : undefined} className="h-auto w-full rounded-control" />
                {photo.marks?.map((mark, index) => (
                    <span
                        key={mark.text}
                        aria-hidden="true"
                        style={{left: `${mark.x}%`, top: `${mark.y}%`}}
                        className="theme-dark absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-black/80 text-sm font-bold text-white"
                    >
                        {index + 1}
                    </span>
                ))}
            </div>
            <figcaption className="mt-3 flex flex-col gap-2 text-sm leading-6 text-ink-300">
                {photo.caption ? <span className="text-base leading-7 text-ink-200">{photo.caption}</span> : null}
                {photo.marks?.length ? (
                    <ol className="flex list-inside list-decimal flex-col gap-1 text-base leading-7 text-ink-200">
                        {photo.marks.map((mark) => <li key={mark.text}>{mark.text}</li>)}
                    </ol>
                ) : null}
                <PhotoCreditLine credit={photo} />
            </figcaption>
        </figure>
    );
}

/** Somebody else's film in its own player (no cookies before it is played), with the maker named and linked. */
export function CreditedVideoFigure({video}: {video: CreditedVideo}) {
    return (
        <figure className="min-w-0">
            <div className="aspect-video overflow-hidden rounded-control bg-black">
                <iframe
                    src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?rel=0`}
                    title={video.title}
                    loading="lazy"
                    allow="encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="h-full w-full border-0"
                />
            </div>
            <figcaption className="mt-3 text-sm leading-6 text-ink-300">
                {video.about ? <span className="mb-1 block text-base leading-7 text-ink-200">{video.about}</span> : null}
                {"Video: "}
                <a href={`https://www.youtube.com/watch?v=${video.youtubeId}`} target="_blank" rel="noopener noreferrer" className={SOURCE}>{video.title}</a>
                {", by "}
                <a href={video.channelUrl} target="_blank" rel="noopener noreferrer" className={SOURCE}>{video.channel}</a>
                {" on YouTube."}
            </figcaption>
        </figure>
    );
}

/** What we read into the facts ourselves, marked as that. */
export function OwnReading({children}: {children: ReactNode}) {
    return (
        <div className="box max-w-[44rem] leading-7 text-ink-200">
            <p className="label">AnimalDex&apos;s own reading</p>
            <div className="mt-2 flex flex-col gap-3">{children}</div>
        </div>
    );
}
