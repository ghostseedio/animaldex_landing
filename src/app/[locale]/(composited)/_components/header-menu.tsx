"use client";

import {useRef, type MouseEvent, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {socialProfileUrls} from "@/lib/social-links";
import BrandLockup from "@/components/brand/brand-lockup";

/** `mark`: the drawing's id in public/images/brand/marks.svg, the footer's own file. */
const socialLinks = [
    {href: socialProfileUrls.instagram, label: "Instagram", mark: "instagram"},
    {href: socialProfileUrls.tiktok, label: "TikTok", mark: "tiktok"},
    {href: socialProfileUrls.youtube, label: "YouTube", mark: "youtube"},
    {href: socialProfileUrls.facebook, label: "Facebook", mark: "facebook"},
    {href: socialProfileUrls.x, label: "X", mark: "x"},
    {href: socialProfileUrls.substack, label: "Substack", mark: "substack"},
    {href: socialProfileUrls.reddit, label: "Reddit", mark: "reddit"}
];

const MENU_ID = "site-menu";

type HeaderMenuProps = {
    /** The links of the wide screen's bar. */
    children: ReactNode;
    /** The language and the theme: one set, in the bar at every width. */
    switches: ReactNode;
    /** From xl up only: sign in, get the app, the web app. */
    actions: ReactNode;
    /** Below xl only: the signed-in avatar beside the menu button. */
    mobileAccount: ReactNode;
    mobileLinks: ReactNode;
    mobileAuth: ReactNode;
    ctaHref: string;
    ctaLabel: string;
    /** Pinned beside the account link under the primary action: Get the app. */
    secondaryCtaHref: string;
    secondaryCtaLabel: string;
    logoLabel: string;
    followLabel: string;
    openMenuLabel: string;
    closeMenuLabel: string;
    /** The menu's accessible name. */
    mobileNavigationLabel: string;
};

/**
 * The header's right side, and the menu below xl.
 *
 * The menu is the browser's own `<dialog>`: it keeps the focus inside, closes on Escape and on Android's back button and
 * holds the page behind it still, and it opens before any script has run (`commandfor`). It is in the page from the
 * start, so its links are there for every reader. A browser from before `commandfor` opens it with the click handler.
 */
export default function HeaderMenu({
    children,
    switches,
    actions,
    mobileAccount,
    mobileLinks,
    mobileAuth,
    ctaHref,
    ctaLabel,
    secondaryCtaHref,
    secondaryCtaLabel,
    logoLabel,
    followLabel,
    openMenuLabel,
    closeMenuLabel,
    mobileNavigationLabel
}: HeaderMenuProps) {
    const menu = useRef<HTMLDialogElement>(null);

    /** A tap beside the menu closes it, and so does a link: the next page may come without a new load. */
    function closeOnPick(event: MouseEvent<HTMLDialogElement>) {
        if (event.target === event.currentTarget || (event.target as Element).closest("a")) event.currentTarget.close();
    }

    return (
        <>
            {children}

            {/* One row for both widths. A bar for phones beside a second one for wide screens put the language and theme
                controls into every page twice. */}
            <div className="flex shrink-0 items-center gap-2">
                {switches}
                <div className="hidden xl:contents">{actions}</div>
                <div className="contents xl:hidden">
                    {mobileAccount}
                    <button
                        type="button"
                        className="btn-icon"
                        commandfor={MENU_ID}
                        command="show-modal"
                        aria-haspopup="dialog"
                        aria-label={openMenuLabel}
                        onClick={() => {
                            if (!menu.current?.open) menu.current?.showModal();
                        }}
                    >
                        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h14M3 10h14M3 14h14" /></svg>
                    </button>
                </div>
            </div>

            <dialog ref={menu} id={MENU_ID} closedby="any" aria-label={mobileNavigationLabel} onClick={closeOnPick} className="sheet sheet-side font-sans font-medium">
                <div className="flex h-full flex-col">
                    {/* (The close button is first for the keyboard and last to the eye.) */}
                    <div className="flex h-16 shrink-0 flex-row-reverse items-center justify-between px-4">
                        <button
                            type="button"
                            className="btn-icon"
                            commandfor={MENU_ID}
                            command="close"
                            aria-label={closeMenuLabel}
                            onClick={() => menu.current?.close()}
                        >
                            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m5 5 10 10M15 5 5 15" /></svg>
                        </button>
                        <Link href="/" className="flex items-center" aria-label={logoLabel}>
                            <BrandLockup size={25} />
                        </Link>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
                        {mobileLinks}
                        <ul aria-label={followLabel} className="-ml-2.5 mt-5 flex flex-wrap [&_a:hover]:text-white [&_a]:grid [&_a]:h-11 [&_a]:w-11 [&_a]:place-items-center [&_a]:text-ink-300">
                            {socialLinks.map((link) => (
                                <li key={link.mark}>
                                    <a href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label}>
                                        <svg aria-hidden="true" width="19" height="19"><use href={`/images/brand/marks.svg#${link.mark}`} /></svg>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-white/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
                        <Link href={ctaHref} className="btn btn-main col-span-2">{ctaLabel}</Link>
                        <Link href={secondaryCtaHref} className="btn btn-second">{secondaryCtaLabel}</Link>
                        {mobileAuth}
                    </div>
                </div>
            </dialog>
        </>
    );
}
