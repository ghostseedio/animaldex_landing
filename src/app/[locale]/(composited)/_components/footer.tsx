import FooterBackToTop from "@/app/[locale]/(composited)/_components/footer-back-to-top";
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
 * under the cursor.
 */
const linkLook = "[&_a]:w-fit [&_a]:py-1 [&_a]:text-[13px] [&_a]:leading-6 [&_a]:text-ink-200 [&_a]:transition-colors [&_a:hover]:text-primary-200 [&_a:focus-visible]:text-primary-200 md:[&_a]:py-0 md:[&_a]:text-sm";

/**
 * Site footer: the closing page of the field guide.
 *
 * Structure carries the hierarchy, not containers — a brand column against a
 * navigation grid, separated by thin rules, with one motif (the numbered column
 * index) borrowed from a printed guide's back matter. Nothing here is a card.
 *
 * The previous version stacked four full-width blocks separated by `gap-16`,
 * centred everything below `xl`, and gave a 128px circular "up" control the same
 * weight as an entire navigation column, so the footer ran well over 1000px tall
 * for about twenty-five links.
 */
export default function Footer({t}: {t: ScopedTranslator}) {
    function renderLinks(links: PublicNavLink[]) {
        return links.map((link) => (
            <Link key={link.href} href={link.href}>
                {t(link.labelKey)}
            </Link>
        ));
    }

    return (
        <footer className="mt-16 border-t border-line-400 bg-canvas-900">
            <div className="mx-auto flex w-full max-w-[88rem] flex-col px-4 md:px-8">
                <div className="grid grid-cols-1 gap-10 py-12 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-16 lg:py-14">
                    {/* Signature block: the lockup, rule, promise — read as one object. */}
                    {/* Between tablet and desktop the brand block owns a full-width
                        row, so it runs horizontally there and stacks again once it
                        becomes the left column. */}
                    <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between md:gap-8 lg:flex-col lg:items-stretch lg:gap-5">
                        <div className="flex flex-col gap-5">
                        <Link href="/" aria-label={t("logo")} className="flex w-fit items-center">
                            {/* The one lockup (DECISIONS §5), as in the header. */}
                            <BrandLockup size={32} />
                        </Link>

                        <div className="flex flex-col gap-3">
                            <span aria-hidden="true" className="h-[2px] w-9 bg-primary-400" />
                            <p className="max-w-[22ch] font-display text-lg font-bold leading-snug text-white md:text-xl">
                                {t("description")}
                            </p>
                        </div>

                        </div>

                        <div className="flex flex-col gap-3 md:shrink-0 lg:mt-1">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">
                                {t("footerGroups.follow")}
                            </p>
                            <ul className="-ml-2.5 flex flex-wrap [&_a]:flex [&_a]:h-11 [&_a]:w-11 [&_a]:items-center [&_a]:justify-center [&_a]:text-ink-300 [&_a]:transition-colors [&_a:hover]:bg-white/[0.04] [&_a:hover]:text-primary-200 [&_a:focus-visible]:bg-white/[0.04] [&_a:focus-visible]:text-primary-200">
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
                    </div>

                    {/* Navigation. Numbered like the index of a field guide — the one motif. */}
                    {/* Each column's rule: a fixed height, so every rule lands on the same line whether or not the label
                        wraps to two. (Said here once for the four columns, as the links' look is.) */}
                    <nav
                        aria-label={t("title")}
                        className={`grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-4 lg:gap-x-8 [&>div]:flex [&>div]:min-w-0 [&>div]:flex-col [&>div]:gap-3 [&_p]:flex [&_p]:min-h-[3.25rem] [&_p]:items-end [&_p]:border-b [&_p]:border-line-400 [&_p]:pb-2 [&_p]:text-[11px] [&_p]:font-semibold [&_p]:uppercase [&_p]:tracking-[0.16em] [&_p]:text-ink-400 ${linkLook}`}
                    >
                        {footerColumns.map((section, index) => (
                            <div key={section.titleKey}>
                                <p>
                                    <span className="flex items-baseline gap-2">
                                        <span aria-hidden="true" className="font-mono text-[10px] tabular-nums text-primary-400/60">
                                            {String(index + 1).padStart(2, "0")}
                                        </span>
                                        <span className="min-w-0">{t(section.titleKey)}</span>
                                    </span>
                                </p>
                                <div className="flex flex-col gap-1.5">
                                    {section.groups
                                        ? section.groups.map((group, groupIndex) => (
                                            <div key={groupIndex} className="flex flex-col gap-1.5 [&:not(:first-child)]:mt-3">
                                                {renderLinks(group)}
                                            </div>
                                        ))
                                        : renderLinks(section.links ?? [])}
                                </div>
                            </div>
                        ))}
                    </nav>
                </div>

                {/* Bottom bar: legal, company, and the return control, on one rule. */}
                <div className="flex flex-col gap-4 border-t border-line-400 py-6 md:flex-row md:items-center md:justify-between md:gap-8">
                    <nav aria-label={t("legalNavigation")} className={`flex flex-wrap items-center gap-x-5 gap-y-2 ${linkLook}`}>
                        {renderLinks(footerLegalLinks)}
                    </nav>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-400">
                        <p>
                            <span className="sr-only">{t("credits.platform")}: </span>
                            {t("credits.platformValue")}
                        </p>
                        <p>
                            <span className="sr-only">{t("credits.status")}: </span>
                            {t("credits.statusValue")}
                        </p>
                        <FooterBackToTop label={t("backToTop")} />
                    </div>
                </div>
            </div>
        </footer>
    )
}
