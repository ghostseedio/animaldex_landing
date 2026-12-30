/**
 * Drawings that were replaced under the same name, with the number of the current one. Every other drawing is the first of its name.
 *
 * The name has to stay, because the apps look a drawing up by it. But a picture is kept for a week in browsers and on our own
 * server, and for a month at Cloudflare. So the pages ask for a replaced one at an address nobody has stored yet:
 * `/img/species/barbary-dove.2.webp`. An ending behind a question mark would not do: our server keeps one copy whatever stands
 * there (scripts/install-nginx-visitors-first.sh).
 *
 * Replace the file in the `animals` bucket first and release the number afterwards. The other way round, the old drawing is
 * stored under the new address.
 *
 * The names are those of the drawings. The small pictures on the maps carry the animal's name instead, so a group or a second
 * page that shows a replaced drawing stands here too; drawing-versions.test.ts names the ones that are missing.
 */
const DRAWING_VERSIONS: Readonly<Record<string, number>> = {
    "antlion": 2,
    "atlantic-sailfish": 2,
    "barbary-dove": 2,
    "bladder-snail": 2,
    "coa-jewel-caterpillar-moth": 2,
    "giant-hatchetfish": 2,
    "green-fruit-piercing-moth": 2,
    "guadalupe-murrelet": 2,
    "house-fly": 2,
    "komodo-dragon": 2,
    "musk-deer": 2,
    // Never had another drawing, but its address was asked for before it had one, and Cloudflare keeps a "not found" as well.
    "physella-acuta": 2,
    "pit-trapping-antlion": 2,
    "red-tailed-tinfoil-barb": 2,
    "rough-keyhole-limpet": 2,
    "sailfish": 2,
    "scaly-rock-crab": 2,
    "siberian-musk-deer": 2,
    "wetland-giant-wolf-spider": 2,
    "xantus-murrelet": 2
};

/** The number of a drawing: 1 unless it was replaced. */
export function drawingVersion(name: string): number {
    return Object.prototype.hasOwnProperty.call(DRAWING_VERSIONS, name) ? DRAWING_VERSIONS[name] : 1;
}

/** A drawing's file name in an address of this site: `lion.webp`, or `barbary-dove.2.webp` once it was replaced. */
export function drawingFileName(name: string): string {
    const version = drawingVersion(name);
    return `${encodeURIComponent(name)}${version > 1 ? `.${version}` : ""}.webp`;
}
