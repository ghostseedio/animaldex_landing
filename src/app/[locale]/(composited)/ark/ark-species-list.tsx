import {localeConfig} from "@/i18n";
import type {arkRankedSpecies} from "@/lib/ark-population-change";
import {getLocalePath} from "@/lib/site";

const escaped = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Every kind on the Ark, biggest first, in columns: a name (linked to its page when it has one) and its count per line. One HTML string
 * (decision 246): a thousand server-rendered rows would otherwise be a thousand nodes in the page's payload for React to walk on load; as a
 * string it is one prop, never hydrated row by row.
 */
export default function ArkSpeciesList({species, locale, speciesPages}: {
    species: ReturnType<typeof arkRankedSpecies>;
    locale: string;
    /** The page's address of each model that has an indexable one: only those are linked. */
    speciesPages: ReadonlyMap<string, string>;
}) {
    const siteLocale = localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
    return (
        <ul
            className="mt-4 columns-2 gap-x-6 text-sm leading-6 sm:columns-3 [&_a]:min-w-0 [&_a]:truncate [&_a]:text-ink-100 [&_a]:underline-offset-4 [&_a:hover]:text-primary-200 [&_a:hover]:underline [&_b]:min-w-0 [&_b]:truncate [&_b]:font-normal [&_b]:text-ink-100 [&_i]:shrink-0 [&_i]:not-italic [&_i]:tabular-nums [&_i]:text-ink-400 [&_li]:flex [&_li]:min-h-6 [&_li]:break-inside-avoid [&_li]:items-baseline [&_li]:justify-between [&_li]:gap-2"
            dangerouslySetInnerHTML={{__html: species.map((row) => `<li>${speciesPages.has(row.slug) ? `<a href="${escaped(getLocalePath(siteLocale, `/animals/${speciesPages.get(row.slug)}`))}">${escaped(row.name)}</a>` : `<b>${escaped(row.name)}</b>`}<i>${escaped(row.count.toLocaleString(locale))}</i></li>`).join("")}}
        />
    );
}
