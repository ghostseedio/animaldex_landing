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
        <nav aria-label={words.breadcrumbLabel} className="text-sm text-ink-300">
            <ol className="flex flex-wrap items-center gap-2 [&>li]:flex [&>li]:items-center [&>li]:gap-2 [&_a:focus-visible]:text-primary-100 [&_a:hover]:text-primary-100">
                {items.map((item, index) => (
                    <li key={index}>
                        {index > 0 && <span aria-hidden="true" className="text-line-300">/</span>}
                        {item.href ? (
                            <Link href={item.href} locale={item.englishOnly ? "en" : undefined}>{item.label}</Link>
                        ) : (
                            <span className="text-white" aria-current={index === items.length - 1 ? "page" : undefined}>{item.label}</span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
