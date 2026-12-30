import Link from "@/app/[locale]/_components/link";
import type {PageLocationsWords} from "@/lib/page-locations-words";

type LocationBreadcrumbsProps = {
    items: Array<{
        href?: string;
        label: string;
        /** The guide exists in English only: an Indonesian page links the English address. */
        englishOnly?: boolean;
    }>;
    words: PageLocationsWords;
};

export default function LocationBreadcrumbs({items, words}: LocationBreadcrumbsProps) {
    return (
        <nav aria-label={words.breadcrumbLabel}>
            <ol className="flex flex-wrap items-center gap-x-2 text-sm text-ink-300 [&>li]:flex [&>li]:items-center [&>li]:gap-2 [&_a:hover]:text-white [&_a]:inline-block [&_a]:py-1">
                {items.map((item, index) => (
                    <li key={index}>
                        {index > 0 && <span aria-hidden="true">/</span>}
                        {item.href ? (
                            <Link href={item.href} locale={item.englishOnly ? "en" : undefined}>{item.label}</Link>
                        ) : (
                            <span aria-current={index === items.length - 1 ? "page" : undefined}>{item.label}</span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
