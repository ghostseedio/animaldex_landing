"use client";

import Link, {LinkProps} from "@/app/[locale]/_components/link";
import {ReactNode, useContext} from "react";
import {usePathname} from "next/navigation";
import {MenuContext} from "@/app/[locale]/(composited)/_components/header-menu";
import {isNavHrefActive} from "@/lib/nav-active";

export type HeaderLinkProps = {
    href: string;
    children: string;
    child?: boolean;
    topLevel?: boolean;
    icon?: ReactNode;
} & LinkProps;

/** A link in the phone's drawer. */
export default function HeaderLink({href, children, child = false, topLevel = false, icon, ...props}: HeaderLinkProps) {
    const {setOpen} = useContext(MenuContext);
    const pathname = usePathname();
    const active = isNavHrefActive(pathname, href);

    if (child) {
        return (
            <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`group relative flex min-h-11 items-center py-2 pl-4 pr-2 text-left text-[15px] font-medium leading-snug transition-colors duration-150 hover:text-white focus-visible:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-1px] focus-visible:outline-primary-300 motion-reduce:transition-none ${
                    active ? "text-white" : "text-ink-200"
                }`}
                onClick={() => setOpen(false)}
                {...props}
            >
                <span
                    aria-hidden="true"
                    className={`absolute inset-y-[3px] left-0 w-[2px] bg-primary-400 transition-opacity duration-150 motion-reduce:transition-none ${
                        active ? "opacity-100" : "opacity-0"
                    }`}
                />
                {children}
            </Link>
        );
    }

    return (
        <Link
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-[3.25rem] items-center justify-between gap-3 px-1 py-2 text-left text-[17px] font-bold leading-snug transition-colors duration-150 hover:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-1px] focus-visible:outline-primary-300 motion-reduce:transition-none ${
                active ? "text-white" : "text-ink-100"
            } ${topLevel ? "border-b border-line-300" : ""}`}
            onClick={() => setOpen(false)}
            {...props}
        >
            <span className="flex min-w-0 items-center gap-3">
                {icon ? <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-500/10 text-primary-200">{icon}</span> : null}
                <span className="min-w-0 whitespace-normal">{children}</span>
            </span>
            <span
                aria-hidden="true"
                className={`h-[2px] w-4 shrink-0 bg-primary-400 transition-opacity duration-150 motion-reduce:transition-none ${
                    active ? "opacity-100" : "opacity-0"
                }`}
            />
        </Link>
    );
}

/**
 * The links in the bar of a wide screen, the open page's marked by a line on the header's rule. What they look like is
 * said once, on the bar: said on each link it was two kilobytes of every page.
 */
export function HeaderNav({label, links}: {label: string; links: Array<{href: string; label: string}>}) {
    const {setOpen} = useContext(MenuContext);
    const pathname = usePathname();

    return (
        <nav
            aria-label={label}
            className="hidden min-w-0 flex-1 items-stretch justify-start text-[0.9375rem] leading-none tracking-[-0.005em] text-ink-200 xl:flex [&>a]:relative [&>a]:flex [&>a]:items-center [&>a]:px-3 [&>a]:transition-colors [&>a]:duration-150 [&>a:hover]:text-white [&>a:focus-visible]:text-white [&>a[aria-current]]:text-white [&>a:focus-visible]:outline [&>a:focus-visible]:outline-1 [&>a:focus-visible]:outline-offset-[-5px] [&>a:focus-visible]:outline-primary-300 motion-reduce:[&>a]:transition-none [&_span]:pointer-events-none [&_span]:absolute [&_span]:inset-x-0 [&_span]:bottom-0 [&_span]:h-[2px] [&_span]:origin-left [&_span]:scale-x-0 [&_span]:bg-primary-400 [&_span]:transition-transform [&_span]:duration-150 [&_span]:ease-out [&>a:hover>span]:scale-x-100 [&>a:focus-visible>span]:scale-x-100 [&>a[aria-current]>span]:scale-x-100 motion-reduce:[&_span]:transition-none"
        >
            {links.map((link) => (
                <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isNavHrefActive(pathname, link.href) ? "page" : undefined}
                    onClick={() => setOpen(false)}
                >
                    {link.label}
                    <span aria-hidden="true" />
                </Link>
            ))}
        </nav>
    );
}
