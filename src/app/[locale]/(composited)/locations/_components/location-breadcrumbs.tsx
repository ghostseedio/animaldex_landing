import Link from "@/app/[locale]/_components/link";
import type {PageLocationsWords} from "@/lib/page-locations-words";

type LocationBreadcrumbsProps = {
    items: Array<{
        href?: string;
        label: string;
    }>;
    words: PageLocationsWords;
};

export default function LocationBreadcrumbs({items, words}: LocationBreadcrumbsProps) {
    return (
        <nav aria-label={words.breadcrumbLabel} className="text-sm text-ink-300">
            <ol className="flex flex-wrap items-center gap-2">
                {items.map((item, index) => (
                    <li key={`${item.label}-${index}`} className="flex items-center gap-2">
                        {index > 0 && <span aria-hidden="true" className="text-line-300">/</span>}
                        {item.href ? (
                            <Link href={item.href} className="transition-colors hover:text-primary-100 focus-visible:text-primary-100">
                                {item.label}
                            </Link>
                        ) : (
                            <span className="text-white" aria-current={index === items.length - 1 ? "page" : undefined}>{item.label}</span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
