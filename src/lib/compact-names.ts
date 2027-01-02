/**
 * A long list of animals as one short string.
 *
 * What a page hands to a client component is written into its HTML a second time (React reads it to
 * take over), so a list of 2,700 {slug, name} objects costs more there than the links it draws. Most
 * slugs can be read off the name ("Baird's Tapir", "bairds-tapir"), so only the others are spelled out:
 *
 *     "Lion|Red Fox|Baird's Tapir|malayan-box-turtle=Malayan Box Turtle"
 *
 * Pure and shared: the server packs, the browser unpacks.
 */

const BETWEEN = "|";
const NAMED = "=";

export type NamedSlug = readonly [slug: string, name: string];

/** "Baird's Tapir" → "bairds-tapir", "Galápagos Penguin" → "galapagos-penguin". */
export function slugFromName(name: string): string {
    return name
        .normalize("NFD")
        .replace(/[\u0300-\u036f'’.]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

export function packNames(entries: readonly NamedSlug[]): string {
    return entries
        .map(([slug, name]) => {
            // The two marks never occur in a name today; were one to, it would read as a space.
            const safeName = name.replace(/[|=]/g, " ");
            return slugFromName(safeName) === slug ? safeName : `${slug}${NAMED}${safeName}`;
        })
        .join(BETWEEN);
}

export function unpackNames(packed: string): Array<[slug: string, name: string]> {
    if (!packed) return [];
    return packed.split(BETWEEN).map((item) => {
        const at = item.indexOf(NAMED);
        return at < 0 ? [slugFromName(item), item] : [item.slice(0, at), item.slice(at + 1)];
    });
}
