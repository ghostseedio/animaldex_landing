"use client";

import Link from "@/app/[locale]/_components/link";
import {usePathname} from "next/navigation";
import {isNavHrefActive} from "@/lib/nav-active";

/** A link in the phone's menu, the open page's in green. */
export default function HeaderLink({href, children, large = false}: {href: string; children: string; large?: boolean}) {
    const active = isNavHrefActive(usePathname(), href);

    return (
        <Link
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center transition-colors duration-150 ${large ? "min-h-[3.25rem] text-[1.0625rem] font-semibold" : "min-h-[2.75rem] text-[0.9375rem]"} ${active ? "text-primary-200" : large ? "text-ink-100" : "text-ink-200"} hover:text-white`}
        >
            {children}
        </Link>
    );
}

/**
 * The links in the bar of a wide screen, the open page's marked by a line on the header's rule. What they look like is
 * said once, on the bar: said on each link it was two kilobytes of every page.
 */
export function HeaderNav({label, links}: {label: string; links: Array<{href: string; label: string}>}) {
    const pathname = usePathname();

    return (
        <nav
            aria-label={label}
            className="hidden min-w-0 flex-1 items-stretch justify-start text-[0.9375rem] font-semibold leading-none text-ink-200 xl:flex [&>a]:relative [&>a]:flex [&>a]:items-center [&>a]:px-3 [&>a]:transition-colors [&>a]:duration-150 [&>a:hover]:text-white [&>a[aria-current]]:text-white [&_span]:pointer-events-none [&_span]:absolute [&_span]:inset-x-3 [&_span]:bottom-0 [&_span]:h-[2px] [&_span]:bg-primary-400 [&_span]:opacity-0 [&>a[aria-current]>span]:opacity-100"
        >
            {links.map((link) => (
                <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isNavHrefActive(pathname, link.href) ? "page" : undefined}
                >
                    {link.label}
                    <span aria-hidden="true" />
                </Link>
            ))}
        </nav>
    );
}
