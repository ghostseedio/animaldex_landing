/**
 * The language a signed-in reader reads AnimalDex in, written to their profile (`profiles.app_locale`, AnimalDex
 * migration 20270113100000, `set_my_app_locale`) so the server writes their notifications and pushes in it
 * (Translations 48, server side; coordinator 70, 2026-12-04).
 *
 * The web's language is the route's locale (`/en`, `/id`) or, on the Ark, `?lang=` (any app language). English as the
 * site's default is not a choice: it is written only when nothing is set (`ifUnset`), so it never overwrites a language
 * the apps or an earlier choice set. Anything else is a choice and is written.
 */
import {arkLanguage} from "@/lib/ark-languages";

export type AppLocaleWrite = {locale: string; ifUnset: boolean};

export function appLocaleWrite(routeLocale: string, search: string): AppLocaleWrite {
    const asked = arkLanguage(new URLSearchParams(search).get("lang"));
    if (asked) return {locale: asked, ifUnset: false};
    const route = arkLanguage(routeLocale) ?? "en";
    return {locale: route, ifUnset: route === "en"};
}

/** What was last written for this person in this browser: written again only when it changes. */
export function appLocaleMark(write: AppLocaleWrite): string {
    return `${write.locale}|${write.ifUnset ? 1 : 0}`;
}
