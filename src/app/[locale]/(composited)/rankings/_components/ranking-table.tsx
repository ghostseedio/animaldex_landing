import {packRankingRows, type RankingTableItem} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-rows";
import RankingTableView, {type RankingTableText} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-view";

type RankingTableProps = RankingTableText & {
    items: RankingTableItem[];
    /** False for a list that is not a tier list (the Ark rankings): no tier column, jump links or filter. */
    showTier?: boolean;
    /** Prefix for the element ids, so a page may hold several tables (default: none, the original ids). */
    idPrefix?: string;
    /** The page's language, for rows with a link of their own. */
    locale?: string;
    /** The site's address, to print the list as schema.org data as well. A page that prints its own leaves it out. */
    itemListOrigin?: string;
};

/** A ranked list: a table on a wide screen, a stack of cards on a phone, and every animal once in the page. */
export default function RankingTable({items, showTier = true, idPrefix = "", locale = "en", ...view}: RankingTableProps) {
    return <RankingTableView {...view} {...packRankingRows(items, locale)} showTier={showTier} idPrefix={idPrefix} />;
}
