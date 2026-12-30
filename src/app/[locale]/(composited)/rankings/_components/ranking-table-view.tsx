"use client";

import {memo, useMemo} from "react";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {filterRankingRows, type PackedRankingRows, type RankingListRow, unpackRankingRows} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-rows";
import {SUMMARY_ARROW} from "@/app/[locale]/(composited)/rankings/_components/summary-arrow";

export type RankingTableText = {
    title: string;
    description: string;
    labels: {
        rank: string;
        animal: string;
        metric: string;
        tier: string;
        whyItRanks: string;
        search: string;
        searchPlaceholder: string;
        tierFilter: string;
        domainFilter: string;
        all: string;
        showing: string;
        of: string;
    };
};

type RankingTableViewProps = RankingTableText & PackedRankingRows & {
    showTier: boolean;
    idPrefix: string;
    itemListOrigin?: string;
};

/**
 * What the rows look like, said once on the table: with 250 animals the same classes on every cell were half the page.
 * On a phone a row is the rank and the picture with the words beside them; from `lg` it is a line of a table. The cells
 * are known by their place, the tier's counted from the end, because a list without tiers has none: rank, animal (the
 * `th`), tier, number, reason. The row with an id is a tier's title.
 */
const TABLE = [
    "block w-full lg:table lg:table-fixed lg:border-collapse [&_tbody]:block lg:[&_tbody]:table-row-group",
    "[&_td]:p-0 [&_td]:align-top [&_[scope=row]]:p-0 [&_[scope=row]]:align-top lg:[&_td]:py-2 lg:[&_td]:[padding-inline-end:1.5rem] lg:[&_[scope=row]]:py-2 lg:[&_[scope=row]]:[padding-inline-end:1.5rem]",
    "[&_tbody>tr:not([id])]:relative [&_tbody>tr:not([id])]:grid [&_tbody>tr:not([id])]:min-h-[4.5rem] [&_tbody>tr:not([id])]:grid-cols-[minmax(0,1fr)_auto] [&_tbody>tr:not([id])]:content-center [&_tbody>tr:not([id])]:gap-x-3 [&_tbody>tr:not([id])]:border-t [&_tbody>tr:not([id])]:border-white/10 [&_tbody>tr:not([id])]:py-2.5 [&_tbody>tr:not([id])]:[padding-inline-start:6.5rem] lg:[&_tbody>tr:not([id])]:table-row",
    // The rank
    "[&_td:first-child]:absolute [&_td:first-child]:top-[1.625rem] [&_td:first-child]:[inset-inline-start:0] [&_td:first-child]:text-[0.8125rem] [&_td:first-child]:font-semibold [&_td:first-child]:leading-5 [&_td:first-child]:text-ink-300 lg:[&_td:first-child]:static lg:[&_td:first-child]:text-base lg:[&_td:first-child]:leading-[3rem]",
    // The animal
    "[&_[scope=row]]:text-[1.0625rem] [&_[scope=row]]:font-semibold [&_[scope=row]]:leading-6 [&_[scope=row]]:text-white [&_[scope=row]]:[text-align:start] [&_[scope=row]>a]:block hover:[&_[scope=row]>a]:underline hover:[&_[scope=row]>a]:underline-offset-4 lg:[&_[scope=row]>a]:flex lg:[&_[scope=row]>a]:min-h-[3rem] lg:[&_[scope=row]>a]:items-center lg:[&_[scope=row]>a]:gap-4",
    "[&_img]:absolute [&_img]:top-3 [&_img]:[inset-inline-start:2.75rem] [&_img]:h-12 [&_img]:w-12 [&_img]:shrink-0 [&_img]:rounded-control [&_img]:bg-white/[0.06] [&_img]:object-contain [&_img]:p-1 lg:[&_img]:static",
    // The tier, in the colours of TierBadge
    "[&_b]:inline-flex [&_b]:h-6 [&_b]:min-w-[1.5rem] [&_b]:items-center [&_b]:justify-center [&_b]:rounded-tag [&_b]:border [&_b]:px-1.5 [&_b]:text-sm [&_b]:font-bold lg:[&_b]:mt-3",
    "[&_.tier-S]:border-primary-200/50 [&_.tier-S]:bg-primary-500/20 [&_.tier-S]:text-primary-100 [&_.tier-A]:border-emerald-300/40 [&_.tier-A]:bg-emerald-400/10 [&_.tier-A]:text-emerald-100 [&_.tier-B]:border-sky-300/30 [&_.tier-B]:bg-sky-400/10 [&_.tier-B]:text-sky-100",
    "[&_.tier-C]:border-amber-200/30 [&_.tier-C]:bg-amber-300/10 [&_.tier-C]:text-amber-100 [&_.tier-D]:border-orange-300/30 [&_.tier-D]:bg-orange-400/10 [&_.tier-D]:text-orange-100 [&_.tier-E]:border-white/25 [&_.tier-E]:bg-white/10 [&_.tier-E]:text-ink-100",
    // The number and the reason, which is one line until it is opened
    "[&_td:nth-last-child(-n+2)]:col-span-2 [&_td:nth-last-child(2)]:text-[0.9375rem] [&_td:nth-last-child(2)]:leading-5 [&_td:nth-last-child(2)]:text-ink-100 lg:[&_td:nth-last-child(2)]:pt-[1.375rem]",
    "[&_td:last-child]:text-sm [&_td:last-child]:leading-6 [&_td:last-child]:text-ink-300 lg:[&_td:last-child]:pt-5 lg:[&_td:last-child]:[padding-inline-end:0]",
    SUMMARY_ARROW,
    "[&_summary]:block [&_summary]:truncate [&_summary]:[padding-inline-end:1.75rem] [&_details[open]>summary]:whitespace-normal after:[&_summary]:top-[0.4rem]",
    // How sure the number is, and where it comes from: one line in a closed row, with a long name cut off at its end
    "[&_p]:flex [&_p]:flex-wrap [&_p]:gap-x-3 [&_p>strong]:font-semibold [&_p>strong]:text-white [&_p>a]:underline [&_p>a]:underline-offset-4",
    "[&_td>p>a:only-of-type]:min-w-0 [&_td>p>a:only-of-type]:flex-1 [&_td>p>a:only-of-type]:truncate"
].join(" ");

const Row = memo(function Row({row, showTier}: {row: RankingListRow; showTier: boolean}) {
    const source = row.status ? (
        <p>
            <strong>{row.status}</strong>
            {row.sources?.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}
        </p>
    ) : null;

    return (
        <tr>
            <td>{`#${row.rank}`}</td>
            <th scope="row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={row.href}><img src={row.icon} alt="" loading="lazy" decoding="async" />{row.name}</a>
            </th>
            {showTier ? <td><b className={`tier-${row.tier}`}>{row.tier}</b></td> : null}
            <td>{row.metric}</td>
            <td>{row.reason ? <details><summary>{row.reason}</summary>{source}</details> : source}</td>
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
    const [query, setQuery] = useKept(`${idPrefix}q`);
    const [pickedTier, setTier] = useKept(`${idPrefix}tier`, "all");
    const [pickedDomain, setDomain] = useKept(`${idPrefix}group`, "all");
    const tier = tiers.includes(pickedTier) ? pickedTier : "all";
    const domain = domains.includes(pickedDomain) ? pickedDomain : "all";
    const openPlainLink = usePlainLinks();
    const list = useMemo(() => unpackRankingRows({rows, tiers, domains}), [rows, tiers, domains]);
    const itemList = useMemo(() => itemListOrigin ? itemListJson(list, itemListOrigin) : null, [list, itemListOrigin]);
    const shown = filterRankingRows(list, {query, tier, domain});
    // One group of rows for each tier that has any; a list without tiers is one group.
    const groups = (showTier ? tiers : [""])
        .map((name) => ({name, rows: showTier ? shown.filter((row) => row.tier === name) : shown}))
        .filter((group) => group.rows.length > 0);

    return (
        <section className="flex flex-col gap-5" aria-labelledby={headingId}>
            <div>
                <h2 id={headingId} className="part-title">{title}</h2>
                <p className="part-intro">{description}</p>
            </div>

            <form
                role="search"
                toolname={`${idPrefix}filter_ranking`}
                tooldescription={`Find animals in this ranked list: ${title}`}
                onSubmit={(event) => event.preventDefault()}
                className="flex max-w-3xl flex-wrap gap-2"
            >
                <input
                    id={`${idPrefix}animal-ranking-search`}
                    name="q"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={labels.search}
                    placeholder={labels.searchPlaceholder}
                    toolparamdescription="A word of an animal's name, its number or why it ranks"
                    className="field min-w-0 flex-[2_1_16rem]"
                />
                {domains.length > 0 ? (
                    <select name="group" value={domain} onChange={(event) => setDomain(event.target.value)} aria-label={labels.domainFilter} className="field min-w-0 flex-[1_1_8rem]">
                        <option value="all">{`${labels.domainFilter}: ${labels.all}`}</option>
                        {domains.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                ) : null}
                {showTier ? (
                    <select name="tier" value={tier} onChange={(event) => setTier(event.target.value)} aria-label={labels.tierFilter} className="field min-w-0 flex-[1_1_8rem]">
                        <option value="all">{`${labels.tierFilter}: ${labels.all}`}</option>
                        {tiers.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                ) : null}
            </form>

            {showTier ? (
                <nav aria-label="Tier jump links" className="flex flex-wrap gap-2">
                    {groups.map(({name}) => <a key={name} href={`#tier-${name}`} className="chip chip-link">{`${name} tier`}</a>)}
                </nav>
            ) : null}

            <p className="label" aria-live="polite">{`${labels.showing} ${shown.length} ${labels.of} ${list.length}`}</p>

            <table onClick={openPlainLink} className={TABLE} aria-labelledby={headingId}>
                {/* The rows of a phone have no column names to show, but a screen reader still reads them out. */}
                <thead className="sr-only text-sm text-ink-300 lg:not-sr-only [&_th]:pb-2 [&_th]:font-semibold [&_th]:[text-align:start]">
                    <tr>
                        <th scope="col" className="w-[4.5rem]">{labels.rank}</th>
                        <th scope="col" className="w-[23%]">{labels.animal}</th>
                        {showTier ? <th scope="col" className="w-20">{labels.tier}</th> : null}
                        <th scope="col" className="w-[19%]">{labels.metric}</th>
                        <th scope="col">{labels.whyItRanks}</th>
                    </tr>
                </thead>
                {groups.map((group) => (
                    <tbody key={group.name}>
                        {showTier ? (
                            <tr id={`tier-${group.name}`} className="block scroll-mt-20 lg:table-row">
                                <th colSpan={5} scope="rowgroup" className="part-title-sm block pb-3 pt-7 [text-align:start] lg:table-cell">{`${group.name} tier`}</th>
                            </tr>
                        ) : null}
                        {group.rows.map((row) => <Row key={`${row.rank}-${row.href}`} row={row} showTier={showTier} />)}
                    </tbody>
                ))}
            </table>

            {itemList ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: itemList}} /> : null}
        </section>
    );
}
