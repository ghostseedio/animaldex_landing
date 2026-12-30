"use client";

import {useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {usePathname} from "next/navigation";
import {localeConfig} from "@/i18n";
import {isCollapsedEnglishDetailPath} from "@/lib/english-detail-routes";

/**
 * A language, not a country: a globe and the language's own name rather than a
 * flag emoji (which Windows draws as the letters "US"). WEB-26.
 */
const localeNames: Record<string, string> = {
    en: "English",
    id: "Bahasa Indonesia"
};

function GlobeIcon() {
    return (
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
            <circle cx="10" cy="10" r="7.25" />
            <path d="M2.75 10h14.5M10 2.75c2 2.1 3 4.5 3 7.25s-1 5.15-3 7.25M10 2.75C8 4.85 7 7.25 7 10s1 5.15 3 7.25" />
        </svg>
    );
}

function getPathnameWithoutLocale(pathname: string) {
    for (const locale of localeConfig.locales) {
        if (pathname === `/${locale}`) {
            return "/";
        }

        if (pathname.startsWith(`/${locale}/`)) {
            return pathname.slice(locale.length + 1) || "/";
        }

        if (pathname.startsWith(`/${locale}?`) || pathname.startsWith(`/${locale}#`)) {
            return pathname.slice(locale.length + 1) || "/";
        }
    }

    return pathname;
}

/**
 * Most location guides are in English only (lib/english-only-locations.ts, a list too long to send to every visitor).
 * The page itself says whether it has a translation, in its head; until the menu is opened the switch leads to the list
 * of all guides, so that no link on 445 pages points at an address that sends the reader back.
 */
const LOCATION_GUIDE = /^\/locations\/[^/]+\/?$/;

export default function LocaleToggle({currentLocale, label = "Language"}: {currentLocale: string; label?: string}) {
    const pathname = usePathname();
    const unprefixedPath = getPathnameWithoutLocale(pathname || "/");
    const collapsedEnglishDetail = isCollapsedEnglishDetailPath(unprefixedPath);
    const [translatedPath, setTranslatedPath] = useState("");
    const pathIn = (locale: string) => {
        if (locale === localeConfig.defaultLocale || locale === currentLocale) return unprefixedPath;
        if (collapsedEnglishDetail) return "/";
        return LOCATION_GUIDE.test(unprefixedPath) && translatedPath !== unprefixedPath ? "/locations" : unprefixedPath;
    };

    return (
        <div className="pop-box">
            <button
                type="button"
                popovertarget="language-menu"
                className="btn-icon"
                aria-label={`${label}: ${localeNames[currentLocale] ?? currentLocale.toUpperCase()}`}
                onClick={() => {
                    if (document.querySelector('link[rel="alternate"][hreflang="id"]')) setTranslatedPath(unprefixedPath);
                }}
            >
                <GlobeIcon />
            </button>
            {/* The browser's own popover: it closes on Escape, on a tap elsewhere and when another one opens. */}
            <div id="language-menu" popover="auto" className="pop min-w-[12rem] py-1 font-sans" onClick={(event) => event.currentTarget.hidePopover?.()}>
                {localeConfig.locales.map((locale) => (
                    <Link
                        key={locale}
                        href={pathIn(locale)}
                        locale={locale}
                        lang={locale}
                        aria-current={locale === currentLocale ? "true" : undefined}
                        className={"flex min-h-[2.75rem] items-center px-4 text-[0.9375rem] font-semibold transition-colors duration-150 hover:bg-white/[0.06] hover:text-white " +
                            (locale === currentLocale ? "text-primary-200" : "text-ink-200")}
                    >
                        {localeNames[locale] ?? locale.toUpperCase()}
                    </Link>
                ))}
            </div>
        </div>
    );
}
