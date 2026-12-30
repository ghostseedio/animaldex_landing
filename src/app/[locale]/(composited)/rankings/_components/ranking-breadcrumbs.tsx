import Link from "@/app/[locale]/_components/link";

type RankingBreadcrumbsProps = {
    items: Array<{
        href?: string;
        label: string;
    }>;
};

/** The way back, over a page's title (so the page itself is not in it). */
export default function RankingBreadcrumbs({items}: RankingBreadcrumbsProps) {
    return (
        <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-2 text-sm text-ink-300 [&_a:hover]:text-white [&_a]:inline-block [&_a]:py-1">
                {items.map((item, index) => (
                    <li key={item.label} className="flex items-center gap-2">
                        {index > 0 ? <span aria-hidden="true">/</span> : null}
                        {item.href ? <Link href={item.href}>{item.label}</Link> : item.label}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
