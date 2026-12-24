/**
 * What the clip job may delete from an old day folder. A published public moment keeps its web page
 * (/videos/ark-moment/<id>) and its place in the video sitemap, so its film, poster and words stay: deleting them left
 * Google a video page with no thumbnail and no video (SEO plan, Dec 2026).
 */

/** `.../public/ark-moment-clips/<day>/<name>.<ext>` -> `<day>/<name>` (`<name>.words.json` shares the film's stem). */
const stem = (path) => path.replace(/[?#].*$/, "").replace(/(\.words)?\.[a-z0-9]+$/i, "");

export function namesToDelete(folderNames, keptUrls, bucket) {
    const marker = `/public/${bucket}/`;
    const kept = new Set(keptUrls.filter(Boolean).flatMap((url) => (url.includes(marker) ? [stem(url.split(marker)[1])] : [])));
    return folderNames.filter((name) => !kept.has(stem(name)));
}

/** The files of every published public moment. Throws when they cannot all be read: then nothing is deleted. */
export async function publishedClipUrls(supabaseUrl, headers, fetcher = fetch) {
    const urls = [];
    const page = 1000;
    for (let offset = 0; ; offset += page) {
        const response = await fetcher(`${supabaseUrl}/rest/v1/ark_moments?select=video_url,poster_url&tier=eq.public&published_at=not.is.null&video_url=not.is.null&order=id&limit=${page}&offset=${offset}`, {headers});
        if (!response.ok) throw new Error(`reading published moments failed (${response.status})`);
        const rows = await response.json();
        urls.push(...rows.flatMap((row) => [row.video_url, row.poster_url]));
        if (rows.length < page) return urls;
    }
}
