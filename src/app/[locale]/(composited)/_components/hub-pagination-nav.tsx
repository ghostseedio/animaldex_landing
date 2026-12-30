import Link from "@/app/[locale]/_components/link";
import {getPaginationItems, type HubPagination} from "@/data/hub-pagination";
import {fillHubPagination, PAGE_HUB_PAGINATION_WORDS_EN, type PageHubPaginationWords} from "@/lib/page-hub-pagination-words";

type HubPaginationNavProps = {
    pagination: HubPagination;
    page: number;
    totalPages: number;
    locale: string;
    label: string;
    /** The page numbers' words (`pageHubPagination`). */
    words?: PageHubPaginationWords;
};

/** The page numbers under a list that is spread over several addresses: an arrow, the numbers, an arrow. */
export default function HubPaginationNav({pagination, page, totalPages, locale, label, words = PAGE_HUB_PAGINATION_WORDS_EN}: HubPaginationNavProps) {
    if (totalPages <= 1) return null;

    const href = (target: number) => `${pagination.pagePath(target)}#${pagination.anchor}`;
    const arrow = (target: number, rel: "prev" | "next", name: string) => (
        <Link href={href(target)} rel={rel} aria-label={name} className="btn-icon">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={rel === "prev" ? "M12.5 4 6.5 10l6 6" : "M7.5 4l6 6-6 6"} />
            </svg>
        </Link>
    );

    return (
        <nav aria-label={label} className="mt-10 flex flex-wrap items-center justify-center gap-1 tabular-nums [&>.chip]:min-w-[2.5rem] [&>.chip]:justify-center [&>.chip]:!text-[0.9375rem]">
            <p className="sr-only">
                {fillHubPagination(words.pageOf, {page: page.toLocaleString(locale), total: totalPages.toLocaleString(locale)})}
            </p>
            {page > 1 ? arrow(page - 1, "prev", words.previous) : null}
            {getPaginationItems(page, totalPages).map((item, index) => item === "gap" ? (
                <span key={`gap-${index}`} aria-hidden="true" className="px-0.5 text-ink-300">…</span>
            ) : item === page ? (
                <span key={item} aria-current="page" className="chip chip-link">{item}</span>
            ) : (
                <Link key={item} href={href(item)} aria-label={fillHubPagination(words.goToPage, {page: item})} className="chip chip-link">{item}</Link>
            ))}
            {page < totalPages ? arrow(page + 1, "next", words.next) : null}
        </nav>
    );
}
