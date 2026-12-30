import Link from "@/app/[locale]/_components/link";
import type {ScopedTranslator} from "@/loaders/translation";
import {socialProfileUrls} from "@/lib/social-links";
import {footerColumns, footerLegalLinks, type PublicNavLink} from "@/data/public-navigation";
import BrandLockup from "@/components/brand/brand-lockup";

/** `mark`: the drawing's id in public/images/brand/marks.svg. */
const socialLinks = [
    {href: socialProfileUrls.facebook, label: "Facebook", mark: "facebook"},
    {href: socialProfileUrls.instagram, label: "Instagram", mark: "instagram"},
    {href: socialProfileUrls.x, label: "X", mark: "x"},
    {href: socialProfileUrls.tiktok, label: "TikTok", mark: "tiktok"},
    {href: socialProfileUrls.youtube, label: "YouTube", mark: "youtube"},
    {href: socialProfileUrls.substack, label: "Substack", mark: "substack"},
    {href: socialProfileUrls.reddit, label: "Reddit", mark: "reddit"}
];

/**
 * The look of the footer's links, on the list that holds them. The footer is on every page and each page carries it
 * twice (as HTML, and as the data React reads), so what each link repeated came to a third of the footer.
 *
 * Deliberately plain: colour is the only thing that changes on hover. A heavier weight on hover moved the whole column
 * under the cursor. Each link is 36 high, so that a finger finds it.
 */
const linkLook = "[&_a]:inline-flex [&_a]:min-h-[2.25rem] [&_a]:items-center [&_a]:text-[0.9375rem] [&_a]:leading-5 [&_a]:text-ink-200 [&_a]:transition-colors [&_a:hover]:text-white";

/** Site footer: the brand and its slogan beside four short lists, and one line of law under them. */
export default function Footer({t}: {t: ScopedTranslator}) {
    function renderLinks(links: PublicNavLink[]) {
        return links.map((link) => (
            <li key={link.href}><Link href={link.href}>{t(link.labelKey)}</Link></li>
        ));
    }

    return (
        <footer className="mt-16 border-t border-white/10 bg-canvas-900">
            <div className="mx-auto flex w-full max-w-[88rem] flex-col px-4 md:px-8">
                <div className="grid gap-10 py-10 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-16 lg:py-14">
                    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between lg:flex-col lg:items-start lg:justify-start">
                        <div>
                            <Link href="/" aria-label={t("logo")} className="flex w-fit items-center">
                                {/* The one lockup (DECISIONS §5), as in the header. */}
                                <BrandLockup size={32} />
                            </Link>
                            <p className="mt-3 text-[1.0625rem] font-semibold leading-6 text-white">{t("description")}</p>
                        </div>
                        <ul aria-label={t("footerGroups.follow")} className="-ml-3 flex flex-wrap [&_a:hover]:text-white [&_a]:grid [&_a]:h-11 [&_a]:w-11 [&_a]:place-items-center [&_a]:text-ink-300 [&_a]:transition-colors">
                            {socialLinks.map((link) => (
                                <li key={link.mark}>
                                    <a href={link.href} target="_blank" rel="noreferrer" aria-label={link.label} title={link.label}>
                                        {/* (One small file for all seven, kept by the browser: drawn into every page, they were 6 KB of it.) */}
                                        <svg aria-hidden="true" width="18" height="18"><use href={`/images/brand/marks.svg#${link.mark}`} /></svg>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <nav
                        aria-label={t("title")}
                        className={`grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 lg:gap-x-8 [&_p]:mb-1 [&_p]:text-[0.9375rem] [&_p]:font-semibold [&_p]:text-white ${linkLook}`}
                    >
                        {footerColumns.map((section) => (
                            <div key={section.titleKey} className="min-w-0">
                                <p>{t(section.titleKey)}</p>
                                <ul>{renderLinks(section.links)}</ul>
                            </div>
                        ))}
                    </nav>
                </div>

                <div className="flex flex-col gap-x-8 gap-y-2 border-t border-white/10 pb-20 pt-5 md:flex-row md:items-center md:justify-between md:pb-5">
                    <nav aria-label={t("legalNavigation")} className={linkLook}>
                        <ul className="flex flex-wrap gap-x-5">{renderLinks(footerLegalLinks)}</ul>
                    </nav>

                    <p className="flex flex-wrap items-center gap-x-5 text-[0.8125rem] leading-6 text-ink-400">
                        <span>{t("credits.platformValue")}</span>
                        <span>{t("credits.statusValue")}</span>
                        {/* (A plain link: the browser itself takes `#top` to the top of the page. The router's link did not.) */}
                        <a href="#top" className="inline-flex min-h-[2.75rem] items-center font-semibold text-ink-200 transition-colors hover:text-white">
                            {t("backToTop")}
                            <span aria-hidden="true" className="ml-1.5">↑</span>
                        </a>
                    </p>
                </div>
            </div>
        </footer>
    );
}
