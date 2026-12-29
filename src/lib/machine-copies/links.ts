import {localeConfig} from "@/i18n";
import {link, plain} from "@/lib/machine-copies/markdown";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";

/** The full address of an English page: "/animals/red-fox" → "https://animaldex.app/animals/red-fox". */
export function pageUrl(pathname: string): string {
    return getAbsoluteUrl(localeConfig.defaultLocale, pathname);
}

/**
 * The full address of one of our own pictures, or null for a picture that is not ours to pass on: only files the site
 * serves itself (artwork, a place's photo with its credit), never a storage address or somebody's capture.
 */
export function ownPictureUrl(src: string | null | undefined): string | null {
    if (!src || !/^\/(?:img\/species|images)\//.test(src) || src.includes("/placeholders/") || src.includes("og-v2")) return null;
    return getAbsoluteAssetUrl(src);
}

/** The last line of every copy. No full stop after the address: programs take it for a part of it, and ask for a page that does not exist. */
export function quoteLine(url: string): string {
    return `You may quote this guide, with a link to it: ${url}`;
}

/** "Steller's Sea Eagle" → "stellers-sea-eagle": how nearly every guide's address follows from its name. */
export function slugOfName(name: string): string {
    return name.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type NamedGuide = {slug: string; name: string};

/**
 * Many guides in a row, as names: the United States has more than eight hundred animals, and a link for each would make
 * its copy three times as long. `addressRule` says how an address follows from a name; the few that do not are links.
 */
export function guideNames(basePath: string, guides: readonly NamedGuide[]): string {
    return guides.map(({slug, name}) => slugOfName(name) === slug ? plain(name) : link(name, pageUrl(`${basePath}/${slug}`))).join(", ");
}

export function addressRule(basePath: string, guides: readonly NamedGuide[]): string | null {
    const example = guides.find(({slug, name}) => slug.includes("-") && slugOfName(name) === slug);
    return example ? `A guide's address is ${pageUrl(basePath)}/ and the name in lower case with hyphens, without apostrophes or accents, for example `
        + `${pageUrl(`${basePath}/${example.slug}`)} for ${plain(example.name)}. Names that do not follow this are links.` : null;
}
