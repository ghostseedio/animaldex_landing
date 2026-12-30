import {localeConfig} from "@/i18n";
import {markdownPathFor} from "@/lib/machine-copies/paths";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";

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

/**
 * The same for a program that reads only the headers of an answer: the `Link` header names the page's plain-text copy, if
 * it has one, and /llms.txt, which says what there is on the site.
 */
export function machineLinkHeader(pathname: string): string {
    const copy = markdownPathFor(pathname);
    const guide = `<${getAbsoluteAssetUrl("/llms.txt")}>; rel="describedby"; type="text/plain"`;
    return copy ? `<${getAbsoluteAssetUrl(copy)}>; rel="alternate"; type="text/markdown", ${guide}` : guide;
}
