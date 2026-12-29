import {localeConfig} from "@/i18n";
import {markdownPathFor} from "@/lib/machine-copies/paths";
import {getAbsoluteUrl} from "@/lib/site";

/**
 * A page's plain-text copy, for the metadata field `alternates.types`: the page then carries
 * `<link rel="alternate" type="text/markdown" href="https://animaldex.app/animals/red-fox.md">`, which is how a program
 * reading the HTML learns that the short version exists.
 *
 * `pathname` is the page's address without a language prefix ("/animals/red-fox"). Undefined for pages without a copy.
 */
export function markdownAlternateTypes(pathname: string): {"text/markdown": string} | undefined {
    const copy = markdownPathFor(pathname);
    return copy ? {"text/markdown": getAbsoluteUrl(localeConfig.defaultLocale, copy)} : undefined;
}
