import {slugFromName} from "@/lib/compact-names";
import {getLocalePath} from "@/lib/site";
import {speciesImagePath} from "@/lib/species-image-path";

export type RankingTableItem = {
    rank: number;
    tier: string;
    speciesSlug: string;
    speciesName: string;
    iconSrc: string;
    primaryMetric: string;
    shortReason: string;
    domain: string;
    /** Where the row goes (default: the species page). The Ark rankings link into /ark. */
    href?: string;
    /** A sourced row: how sure its number is, and where it comes from. */
    status?: string;
    sources?: {name: string; url: string}[];
};

/** What a row has to say itself, because it does not follow from the rest of it. */
type RankingRowExtras = {
    rank?: number;
    slug?: string;
    icon?: string;
    href?: string;
    status?: string;
    sources?: [name: string, url: string][];
};

/**
 * A row as the browser gets it. What a client component is given stands in the page a second time (React reads it to
 * take over), so 250 animals send their texts and nothing that follows from them: the rank is the place in the list, the
 * slug comes from the name, the link and the picture from the slug, and tier and domain are places in a short list.
 */
export type RankingRow = [name: string, metric: string, reason: string, tier: number, domain: number, extras?: RankingRowExtras];

export type PackedRankingRows = {rows: RankingRow[]; tiers: string[]; domains: string[]};

/** One row, whole again. */
export type RankingListRow = {
    rank: number;
    name: string;
    metric: string;
    reason: string;
    tier: string;
    domain: string;
    href: string;
    icon: string;
    status?: string;
    sources?: [name: string, url: string][];
};

const TIER_ORDER = "SABCDE";

function distinct(values: string[]) {
    return Array.from(new Set(values)).filter(Boolean);
}

/** `locale`: the page's, for a row with a link of its own (species pages have one address for all languages). */
export function packRankingRows(items: readonly RankingTableItem[], locale: string): PackedRankingRows {
    const tiers = distinct(items.map((item) => item.tier)).sort((left, right) => TIER_ORDER.indexOf(left) - TIER_ORDER.indexOf(right));
    const domains = distinct(items.map((item) => item.domain)).sort();
    const rows = items.map((item, index) => {
        const extras: RankingRowExtras = {};
        if (item.rank !== index + 1) extras.rank = item.rank;
        if (item.speciesSlug !== slugFromName(item.speciesName)) extras.slug = item.speciesSlug;
        if (item.iconSrc !== speciesImagePath(item.speciesSlug)) extras.icon = item.iconSrc;
        if (item.href) extras.href = getLocalePath(locale, item.href);
        if (item.status) {
            extras.status = item.status;
            extras.sources = (item.sources ?? []).map(({name, url}) => [name, url]);
        }
        const row: RankingRow = [item.speciesName, item.primaryMetric, item.shortReason, tiers.indexOf(item.tier), domains.indexOf(item.domain)];
        if (Object.keys(extras).length > 0) row.push(extras);
        return row;
    });

    return {rows, tiers, domains};
}

export function unpackRankingRows({rows, tiers, domains}: PackedRankingRows): RankingListRow[] {
    return rows.map(([name, metric, reason, tier, domain, extras], index) => {
        const slug = extras?.slug ?? slugFromName(name);

        return {
            rank: extras?.rank ?? index + 1,
            name,
            metric,
            reason,
            tier: tiers[tier] ?? "",
            domain: domains[domain] ?? "",
            href: extras?.href ?? `/animals/${slug}`,
            icon: extras?.icon ?? speciesImagePath(slug),
            status: extras?.status,
            sources: extras?.sources
        };
    });
}

/** What the filters leave ("all": everything). The words are looked for in all a row says, its tier and its group too. */
export function filterRankingRows(rows: RankingListRow[], {query, tier, domain}: {query: string; tier: string; domain: string}) {
    const wanted = query.trim().toLowerCase();

    return rows.filter((row) => (tier === "all" || row.tier === tier)
        && (domain === "all" || row.domain === domain)
        && (!wanted || [row.name, row.metric, row.reason, row.tier, row.domain].join(" ").toLowerCase().includes(wanted)));
}
