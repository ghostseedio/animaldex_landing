import Link from "@/app/[locale]/_components/link";
import LocaleToggle from "@/app/[locale]/(composited)/_components/locale-toggle";
import ThemeToggle from "@/components/theme/theme-toggle";
import type {ScopedTranslator} from "@/loaders/translation";
import {HeaderNav} from "@/app/[locale]/(composited)/_components/header-link";
import HeaderMenu from "@/app/[locale]/(composited)/_components/header-menu";
import HeaderAuthLink, {HeaderAccountButton} from "@/app/[locale]/(composited)/_components/header-auth-link";
import HeaderMobileNav from "@/app/[locale]/(composited)/_components/header-mobile-nav";
import {HeaderArkButton, HeaderArkSection} from "@/app/[locale]/(composited)/_components/header-ark-section";
import BrandLockup from "@/components/brand/brand-lockup";
import {
    START_COLLECTION_HREF,
    WEB_APP_HREF,
    drawerExploreLinks,
    drawerExploreTitleKey,
    headerNavLinks,
    type PublicNavLink
} from "@/data/public-navigation";

function translateLinks(t: (key: string) => string, links: PublicNavLink[]) {
    return links.map((link) => ({
        href: link.href,
        label: t(link.labelKey)
    }));
}

export default function Header({locale, t}: {locale: string; t: ScopedTranslator}) {
    // The primary action on every page is talking (docs/rich-chat/SPEC.md §4.5),
    // with getting the app beside it. On a species page it talks to that animal.
    // Nov 2026: the whole header is Talk · Find your animals · Get the app.
    // Owner 12-11: the header's lime button opens the web app (it was "Talk to an animal").
    const ctaLabel = t("webApp");
    const getAppLabel = t("getTheApp");
    const navLinks = translateLinks(t, headerNavLinks);

    return (
        <header className="site-bar sticky top-0 z-40 mb-8 border-b border-white/10 px-4 md:px-8">
            <a href="#main" className="btn btn-sm btn-main sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50">
                {t("skipToContent")}
            </a>
            <div className="mx-auto flex h-16 w-full max-w-[84rem] items-stretch justify-between gap-3">
                <div className="flex min-w-0 shrink-0 items-center gap-3">
                    <Link href="/" className="flex shrink-0 items-center" aria-label={t("logo")}>
                        {/* Signed in on a narrow phone, the avatar needs the room: the
                            mark stays, the word steps aside. */}
                        <BrandLockup size={null} className="[--brand-size:25px] md:[--brand-size:28px]" wordClassName="header-wordmark" />
                    </Link>
                    {/* A hairline separates identity from navigation, the way a field
                        guide separates its masthead from the index. */}
                    <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-white/10 xl:block" />
                </div>
                <HeaderMenu
                    logoLabel={t("logo")}
                    ctaHref={WEB_APP_HREF}
                    ctaLabel={ctaLabel}
                    secondaryCtaHref={START_COLLECTION_HREF}
                    secondaryCtaLabel={getAppLabel}
                    followLabel={t("footerGroups.follow")}
                    openMenuLabel={t("openMenu")}
                    closeMenuLabel={t("closeMenu")}
                    mobileNavigationLabel={t("mobileNavigation")}
                    switches={(
                        <>
                            {/* On /ark only: its band (figures, How it works) behind one button (the owner, 12-05). */}
                            <HeaderArkButton />
                            <LocaleToggle currentLocale={locale} label={t("language")} />
                            <ThemeToggle toLightLabel={t("themeToLight")} toDarkLabel={t("themeToDark")} />
                        </>
                    )}
                    actions={(
                        <>
                            <HeaderAuthLink signInLabel={t("signIn")} myAnimalsLabel={t("myAnimals")} />
                            <Link href={START_COLLECTION_HREF} className="btn btn-sm btn-second">{getAppLabel}</Link>
                            <Link href={WEB_APP_HREF} className="btn btn-sm btn-main">{ctaLabel}</Link>
                            <HeaderAccountButton myAnimalsLabel={t("myAnimals")} />
                        </>
                    )}
                    mobileAccount={<HeaderAccountButton myAnimalsLabel={t("myAnimals")} compact />}
                    mobileLinks={(
                        <>
                        {/* On /ark only: its band, the drawer's first section (the owner, 12-05). */}
                        <HeaderArkSection />
                        <HeaderMobileNav t={t} topLinks={headerNavLinks} exploreTitle={t(drawerExploreTitleKey(locale))} exploreLinks={drawerExploreLinks} />
                        </>
                    )}
                    mobileAuth={<HeaderAuthLink signInLabel={t("signIn")} myAnimalsLabel={t("myAnimals")} mobile />}
                >
                    <HeaderNav label={t("primaryNavigation")} links={navLinks} />
                </HeaderMenu>
            </div>
        </header>
    );
}
