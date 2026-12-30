import type {ReactNode} from "react";
import {RankingEntryCardList} from "@/app/[locale]/(composited)/rankings/_components/ranking-cards";
import type {RankingTableItem} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-rows";
import {getLocalePath} from "@/lib/site";

type RankingEntryCardsProps = {
    /** The rows of the list's table, each with what the animal is. */
    items: Array<RankingTableItem & {summary: string}>;
    readSpeciesLabel: string;
    /** The page's language, for cards that go somewhere else than the species page. */
    locale?: string;
    /** "h2" for cards with no title over them. */
    heading?: "h2" | "h3";
    className?: string;
    afterFirst?: ReactNode;
};

/** Some animals of a list up close: the picture, the number, why it stands there and what it is. */
export default function RankingEntryCards({items, readSpeciesLabel, locale = "en", heading, className, afterFirst}: RankingEntryCardsProps) {
    return (
        <RankingEntryCardList
            cards={items.map((item) => ({
                rank: item.rank,
                name: item.speciesName,
                metric: item.primaryMetric,
                reason: item.shortReason,
                summary: item.summary,
                href: item.href ? getLocalePath(locale, item.href) : `/animals/${item.speciesSlug}`,
                icon: item.iconSrc
            }))}
            readLabel={readSpeciesLabel}
            heading={heading}
            className={className}
            afterFirst={afterFirst}
        />
    );
}
