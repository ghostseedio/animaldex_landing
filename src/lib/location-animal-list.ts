/**
 * A long list of animals as one short string, and the links it stands for.
 *
 * A guide names every animal recorded in its place: 160 on average, 808 for the United States. Next.js writes whatever
 * a server component draws into the page twice (the HTML, and again as data for the browser's React), which would cost
 * about 170 bytes an animal. So the page hands a small client component this string instead (about 20 bytes an animal:
 * the slug, and the name only where the slug does not spell it), and the component writes the links. The server's HTML
 * still holds every name and link, for readers without JavaScript.
 *
 *   "lion|pallass-cat=Pallas's Cat" ⇄ <a href="/animals/lion">Lion</a>, <a href="/animals/pallass-cat">Pallas's Cat</a>
 */

export type ListedAnimal = {slug: string; name: string};

/** "red-fox" as our names write it: "Red Fox". Four of five names are their slug in capitals. */
export function nameFromSlug(slug: string): string {
    return slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export function packAnimals(animals: ListedAnimal[]): string {
    return animals
        .map(({slug, name}) => name === nameFromSlug(slug) ? slug : `${slug}=${name.replace(/[|=]/g, " ")}`)
        .join("|");
}

export function unpackAnimals(packed: string): ListedAnimal[] {
    if (!packed) return [];
    return packed.split("|").map((entry) => {
        const [slug, name] = entry.split("=");
        return {slug, name: name ?? nameFromSlug(slug)};
    });
}

export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[char] as string));
}

/**
 * The names as a flowing line of plain links. Species pages exist in English only, so the address is the same on an
 * Indonesian page. No class, no attribute but the address: the block around the list styles its links.
 */
export function animalLinksHtml(packed: string): string {
    return unpackAnimals(packed)
        .map(({slug, name}) => `<a href="/animals/${escapeHtml(slug)}">${escapeHtml(name)}</a>`)
        .join(", ");
}
