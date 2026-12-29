import ComparisonsIndexPage, {generateMetadata as generateComparisonsMetadata} from "../../page";

// /comparisons/page/<n>: the library's later pages (src/data/hub-pagination.ts).
// The hub page reads `params.page`, checks it, and renders that page's comparisons.
export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

export const generateMetadata = generateComparisonsMetadata;

export default ComparisonsIndexPage;
