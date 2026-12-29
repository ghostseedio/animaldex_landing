export type SitemapXmlEntry = {
    url: string;
    lastModified?: string | Date;
    changeFrequency?: string;
    priority?: number;
    /** The page's own picture, for the image search: its whole address, open to crawlers. */
    image?: string;
};

export function uniqueSitemapEntries<T extends {url: string}>(entries: T[]): T[] {
    const seen = new Set<string>();
    return entries.filter((entry) => {
        if (seen.has(entry.url)) return false;
        seen.add(entry.url);
        return true;
    });
}

export function escapeSitemapXml(value: string) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&apos;");
}

export function serializeSitemapXml(entries: SitemapXmlEntry[]) {
    const urls = entries.map((entry) => {
        const lastModified = entry.lastModified
            ? `<lastmod>${new Date(entry.lastModified).toISOString()}</lastmod>`
            : "";
        const changeFrequency = entry.changeFrequency
            ? `<changefreq>${entry.changeFrequency}</changefreq>`
            : "";
        const priority = entry.priority !== undefined
            ? `<priority>${entry.priority}</priority>`
            : "";

        const image = entry.image
            ? `<image:image><image:loc>${escapeSitemapXml(entry.image)}</image:loc></image:image>`
            : "";

        return `<url><loc>${escapeSitemapXml(entry.url)}</loc>${lastModified}${changeFrequency}${priority}${image}</url>`;
    }).join("");
    const imageNamespace = entries.some((entry) => entry.image)
        ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'
        : "";

    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${imageNamespace}>${urls}</urlset>`;
}
