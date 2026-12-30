import type {ScopedTranslator} from "@/loaders/translation";
import HeaderLink from "@/app/[locale]/(composited)/_components/header-link";
import type {PublicNavLink} from "@/data/public-navigation";

type HeaderMobileNavProps = {
    t: ScopedTranslator;
    /** The header's own pages, large. */
    topLinks: PublicNavLink[];
    /** The ways into the animals, small, under one title. */
    exploreTitle: string;
    exploreLinks: PublicNavLink[];
};

/** The links in the phone's menu. No folding: everything there is stands on one screen. */
export default function HeaderMobileNav({t, topLinks, exploreTitle, exploreLinks}: HeaderMobileNavProps) {
    return (
        <nav aria-label={t("mobileNavigation")}>
            <ul className="rows">
                {topLinks.map((link) => (
                    <li key={link.href}><HeaderLink href={link.href} large>{t(link.labelKey)}</HeaderLink></li>
                ))}
            </ul>
            <p id="menu-explore" className="mb-1 mt-6 text-[0.9375rem] font-semibold text-ink-300">{exploreTitle}</p>
            <ul aria-labelledby="menu-explore" className="grid grid-cols-2 gap-x-4">
                {exploreLinks.map((link) => (
                    <li key={link.href}><HeaderLink href={link.href}>{t(link.labelKey)}</HeaderLink></li>
                ))}
            </ul>
        </nav>
    );
}
