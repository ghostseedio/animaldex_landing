"use client";

import {memo, useMemo, useState} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {filterRankingRows, type PackedRankingRows, type RankingListRow, unpackRankingRows} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-rows";

export type RankingTableText = {
    title: string;
    description: string;
    labels: {
        rank: string;
        animal: string;
        metric: string;
        tier: string;
        whyItRanks: string;
        readSpecies: string;
        search: string;
        searchPlaceholder: string;
        tierFilter: string;
        domainFilter: string;
        all: string;
        showing: string;
        of: string;
        backToTop: string;
    };
};

type RankingTableViewProps = RankingTableText & PackedRankingRows & {
    showTier: boolean;
    idPrefix: string;
    itemListOrigin?: string;
};

/**
 * What the rows look like, said once on their body: with 250 animals the same classes on every cell were half the page.
 * Each row is a card on a phone and a line of the table from `lg`. The cells are known by their place, counted from the
 * end where a list without tiers has one less: rank, animal (the `th`), tier, number, reason, link.
 */
const ROWS = [
    "grid gap-3 [&_td]:p-0 [&_th]:p-0 lg:table-row-group lg:[&_td]:px-4 lg:[&_td]:py-3 lg:[&_th]:px-4 lg:[&_th]:py-3",
    "[&>tr]:relative [&>tr]:flex [&>tr]:scroll-mt-24 [&>tr]:flex-wrap [&>tr]:items-center [&>tr]:gap-2 [&>tr]:rounded-lg [&>tr]:border [&>tr]:border-line-300 [&>tr]:bg-surface-900/75 [&>tr]:p-4 [&>tr]:[padding-inline-start:4.25rem]",
    "lg:[&>tr]:table-row lg:[&>tr]:scroll-mt-48 lg:[&>tr]:border-0 lg:[&>tr]:border-b lg:[&>tr]:border-line-400 lg:[&>tr]:bg-transparent lg:[&>tr]:transition-colors lg:[&>tr:hover]:bg-surface-800/55 lg:[&>tr:last-child]:border-b-0",
    // The rank, in the card's corner.
    "[&_td:first-child]:absolute [&_td:first-child]:top-4 [&_td:first-child]:[inset-inline-start:1rem] [&_td:first-child]:flex [&_td:first-child]:h-10 [&_td:first-child]:w-10 [&_td:first-child]:items-center [&_td:first-child]:justify-center [&_td:first-child]:rounded-md [&_td:first-child]:border [&_td:first-child]:border-line-300 [&_td:first-child]:bg-canvas-900 [&_td:first-child]:text-sm [&_td:first-child]:font-bold [&_td:first-child]:text-white",
    "lg:[&_td:first-child]:static lg:[&_td:first-child]:table-cell lg:[&_td:first-child]:h-auto lg:[&_td:first-child]:w-auto lg:[&_td:first-child]:border-0 lg:[&_td:first-child]:bg-transparent lg:[&_td:first-child]:text-base lg:[&_td:first-child]:font-semibold",
    // The animal. (The picture's inset is a length: a percentage would be of the whole link.)
    "[&_th]:mb-1 [&_th]:basis-full [&_th]:font-semibold [&_th]:text-white [&_th]:[text-align:start] [&_th>a]:flex [&_th>a]:items-center [&_th>a]:gap-3",
    "[&_img]:h-12 [&_img]:w-12 [&_img]:shrink-0 [&_img]:rounded-md [&_img]:border [&_img]:border-line-300 [&_img]:bg-surface-800/60 [&_img]:object-contain [&_img]:p-[3.68px] lg:[&_img]:h-11 lg:[&_img]:w-11 lg:[&_img]:p-[3.36px]",
    // The tier, in the colours of TierBadge.
    "[&_td:nth-last-child(4)]:flex lg:[&_td:nth-last-child(4)]:table-cell [&_b]:inline-flex [&_b]:h-8 [&_b]:min-w-[2rem] [&_b]:items-center [&_b]:justify-center [&_b]:rounded-md [&_b]:border [&_b]:px-2.5 [&_b]:text-sm [&_b]:font-bold",
    "[&_.tier-S]:border-primary-200/50 [&_.tier-S]:bg-primary-500/20 [&_.tier-S]:text-primary-100 [&_.tier-A]:border-emerald-300/40 [&_.tier-A]:bg-emerald-400/10 [&_.tier-A]:text-emerald-100 [&_.tier-B]:border-sky-300/30 [&_.tier-B]:bg-sky-400/10 [&_.tier-B]:text-sky-100",
    "[&_.tier-C]:border-amber-200/30 [&_.tier-C]:bg-amber-300/10 [&_.tier-C]:text-amber-100 [&_.tier-D]:border-orange-300/30 [&_.tier-D]:bg-orange-400/10 [&_.tier-D]:text-orange-100 [&_.tier-E]:border-stone-300/25 [&_.tier-E]:bg-stone-300/10 [&_.tier-E]:text-stone-100",
    // The number: a tag on the card.
    "[&_td:nth-last-child(3)]:rounded-md [&_td:nth-last-child(3)]:border [&_td:nth-last-child(3)]:border-line-400 [&_td:nth-last-child(3)]:bg-canvas-900/50 [&_td:nth-last-child(3)]:px-2.5 [&_td:nth-last-child(3)]:py-1 [&_td:nth-last-child(3)]:text-sm [&_td:nth-last-child(3)]:font-semibold [&_td:nth-last-child(3)]:text-primary-100",
    "lg:[&_td:nth-last-child(3)]:border-0 lg:[&_td:nth-last-child(3)]:bg-transparent lg:[&_td:nth-last-child(3)]:px-4 lg:[&_td:nth-last-child(3)]:py-3 lg:[&_td:nth-last-child(3)]:text-base",
    // The reason, and under it (closer to the tags when there is none) how sure the number is and where it comes from.
    "[&_td:nth-last-child(2)]:mt-1 [&_td:nth-last-child(2)]:basis-full [&_td:nth-last-child(2)]:text-sm [&_td:nth-last-child(2)]:leading-6 [&_td:nth-last-child(2)]:text-ink-200 [&_td:empty]:hidden lg:[&_td:empty]:table-cell",
    "[&_p]:-mt-1 [&_p]:flex [&_p]:flex-wrap [&_p]:gap-x-3 [&_p]:text-ink-300 [&_span+p]:mt-2 lg:[&_p]:mt-0 lg:[&_span+p]:mt-0 [&_p>strong]:font-semibold [&_p>strong]:text-white [&_p>a]:underline",
    // The link, with the line that grows under it (the same as `underline` on Link draws).
    "[&_a]:transition-colors [&_a:focus-visible]:text-primary-100 [&_a:hover]:text-primary-100 [&_td:last-child]:basis-full [&_td:last-child]:text-primary-200 [&_td:last-child>a]:mt-1 [&_td:last-child>a]:inline-block [&_td:last-child>a]:text-sm [&_td:last-child>a]:font-semibold lg:[&_td:last-child>a]:inline",
    "after:[&_td:last-child>a]:mt-1 after:[&_td:last-child>a]:block after:[&_td:last-child>a]:h-1 after:[&_td:last-child>a]:scale-x-0 after:[&_td:last-child>a]:rounded-full after:[&_td:last-child>a]:bg-primary-200 after:[&_td:last-child>a]:transition-transform after:[&_td:last-child>a]:duration-300 after:[&_td:last-child>a]:ease-in-out after:[&_td:last-child>a]:content-[''] after:[&_td:last-child>a:hover]:scale-x-100"
].join(" ");

const FIELD = "min-h-[42px] rounded-md border border-line-300 bg-surface-900 px-3 text-base text-white outline-none transition-colors focus:border-primary-400";

const Row = memo(function Row({row, id, showTier, readLabel}: {row: RankingListRow; id?: string; showTier: boolean; readLabel: string}) {
    return (
        <tr id={id}>
            <td>{`#${row.rank}`}</td>
            <th scope="row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={row.href}><img src={row.icon} alt="" loading="lazy" decoding="async" />{row.name}</a>
            </th>
            {showTier ? <td><b className={`tier-${row.tier}`}>{row.tier}</b></td> : null}
            <td>{row.metric}</td>
            <td>
                {row.status && row.reason ? <span>{row.reason}</span> : row.reason}
                {row.status ? (
                    <p>
                        <strong>{row.status}</strong>
                        {row.sources?.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}
                    </p>
                ) : null}
            </td>
            <td><a href={row.href}>{readLabel}</a></td>
        </tr>
    );
});

/** The list as schema.org data. Made here from the rows, because written by the page it would be sent twice as well. */
function itemListJson(rows: RankingListRow[], origin: string) {
    return JSON.stringify({
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: rows.map((row) => ({"@type": "ListItem", position: row.rank, name: row.name, url: `${origin}${row.href}`}))
    }).replace(/</g, "\\u003c");
}

/**
 * The table and its filters. The server writes every row into the HTML, once; the browser only takes away what does not
 * match. The links are plain ones, with one handler that keeps their clicks inside the app.
 */
export default function RankingTableView({title, description, labels, rows, tiers, domains, showTier, idPrefix, itemListOrigin}: RankingTableViewProps) {
    const headingId = `${idPrefix}ranking-table-heading`;
    const searchId = `${idPrefix}animal-ranking-search`;
    const [query, setQuery] = useState("");
    const [tier, setTier] = useState("all");
    const [domain, setDomain] = useState("all");
    const [showBackToTop, setShowBackToTop] = useState(false);
    const openPlainLink = usePlainLinks();
    const list = useMemo(() => unpackRankingRows({rows, tiers, domains}), [rows, tiers, domains]);
    const itemList = useMemo(() => itemListOrigin ? itemListJson(list, itemListOrigin) : null, [list, itemListOrigin]);
    const shown = filterRankingRows(list, {query, tier, domain});
    // The jump links go to the first row of their tier that is there.
    const firstOfTier = new Map(shown.map((row) => [row.tier, row] as const).reverse());

    return (
        <section className="flex flex-col gap-5" aria-labelledby={headingId}>
            <div className="flex flex-col gap-2">
                <h2 id={headingId} className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
                <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{description}</p>
            </div>

            {showTier ? (
                <div className="flex flex-wrap gap-2" aria-label="Tier jump links">
                    {tiers.map((item) => (
                        <a
                            key={item}
                            href={`#tier-${item}`}
                            className="min-h-[40px] rounded-md border border-line-300 bg-surface-900 px-3 py-2 text-sm font-semibold text-ink-200 transition-colors hover:border-primary-500/60 hover:text-primary-100 focus-visible:text-primary-100"
                        >
                            {`${item} tier`}
                        </a>
                    ))}
                </div>
            ) : null}

            <div className="sticky top-[73px] z-20 flex flex-col gap-3 rounded-lg border border-line-300 bg-canvas-900/95 p-3 backdrop-blur lg:flex-row lg:items-end">
                <div className="flex min-w-[14rem] flex-1 flex-col gap-2">
                    <label htmlFor={searchId} className="text-sm font-semibold text-white">{labels.search}</label>
                    <input
                        id={searchId}
                        type="search"
                        value={query}
                        placeholder={labels.searchPlaceholder}
                        onChange={(event) => setQuery(event.target.value)}
                        onFocus={() => setShowBackToTop(true)}
                        className={`${FIELD} placeholder:text-ink-400`}
                    />
                </div>
                {domains.length > 0 ? (
                    <label className="flex flex-col gap-2 text-sm font-semibold text-white">
                        {labels.domainFilter}
                        <select value={domain} onChange={(event) => setDomain(event.target.value)} onFocus={() => setShowBackToTop(true)} className={FIELD}>
                            <option value="all">{labels.all}</option>
                            {domains.map((item) => <option key={item} value={item}>{item}</option>)}
                        </select>
                    </label>
                ) : null}
                {showTier ? (
                    <label className="flex flex-col gap-2 text-sm font-semibold text-white">
                        {labels.tierFilter}
                        <select value={tier} onChange={(event) => setTier(event.target.value)} onFocus={() => setShowBackToTop(true)} className={FIELD}>
                            <option value="all">{labels.all}</option>
                            {tiers.map((item) => <option key={item} value={item}>{item}</option>)}
                        </select>
                    </label>
                ) : null}
                <p className="text-sm text-ink-300 lg:ml-auto lg:pb-3" aria-live="polite">{`${labels.showing} ${shown.length} ${labels.of} ${list.length}`}</p>
            </div>

            <div onClick={openPlainLink} className="lg:overflow-x-auto lg:rounded-lg lg:border lg:border-line-300 lg:bg-surface-900/75">
                <table className="block w-full border-collapse lg:table lg:min-w-[960px]" aria-labelledby={headingId}>
                    {/* The cards of a phone have no column names to show, but a screen reader still reads them out. */}
                    <thead className="sr-only text-xs uppercase tracking-[0.16em] text-ink-300 lg:not-sr-only lg:bg-surface-900 [&_th]:px-4 [&_th]:py-3 [&_th]:font-semibold [&_th]:[text-align:start]">
                        <tr className="border-b border-line-300">
                            <th scope="col" className="w-24">{labels.rank}</th>
                            <th scope="col">{labels.animal}</th>
                            {showTier ? <th scope="col" className="w-24">{labels.tier}</th> : null}
                            <th scope="col" className="w-56">{labels.metric}</th>
                            <th scope="col">{labels.whyItRanks}</th>
                            <th scope="col" className="w-40">{labels.readSpecies}</th>
                        </tr>
                    </thead>
                    <tbody className={ROWS}>
                        {shown.map((row) => (
                            <Row
                                key={`${row.rank}-${row.href}`}
                                row={row}
                                id={showTier && firstOfTier.get(row.tier) === row ? `tier-${row.tier}` : undefined}
                                showTier={showTier}
                                readLabel={labels.readSpecies}
                            />
                        ))}
                    </tbody>
                </table>
            </div>

            {itemList ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: itemList}} /> : null}

            {showBackToTop && (
                <a
                    href="#top"
                    className="fixed bottom-4 right-4 z-30 rounded-md border border-primary-400/60 bg-canvas-900 px-4 py-3 text-sm font-semibold text-primary-100 shadow-lg transition-colors hover:bg-surface-800 focus-visible:bg-surface-800"
                >
                    {labels.backToTop}
                </a>
            )}
        </section>
    );
}
