/**
 * Which animals have room on the world animal map, and which one somebody means.
 *
 * 640 pictures do not fit on a map of the world. So at every zoom as many animals stand on it as can stand apart, and the
 * other places are dots; closer in, there is room for more of them. Only sums here, no map: tested in
 * animal-map-room.test.ts.
 */

/** Where a place lies on a map that is one pixel wide (times the width of the world in pixels: its spot on any map), and its animal. */
export type WorldSpot = {slug: string; x: number; y: number; animal: string};

export function worldSpot({slug, lat, lng}: {slug: string; lat: number; lng: number}, animal: string): WorldSpot {
    const sine = Math.sin(lat * Math.PI / 180);
    return {slug, x: (lng + 180) / 360, y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI), animal};
}

/** The size of an animal in pixels, on a world this many pixels wide: smaller on a map of the whole world, where they share it. */
export function mapAnimalSize(world: number): number {
    return Math.round(Math.min(58, Math.max(38, 42 + 4 * Math.log2(world / 712))));
}

/** A second brown bear stands this many sizes away from the first: nobody needs three of them side by side. */
const SAME_ANIMAL = 5;

/** How far apart two places are on such a map, in pixels. Animals side by side need a little more room than one above the other. */
function apart(a: WorldSpot, b: WorldSpot, world: number): number {
    return Math.hypot((a.x - b.x) * world, (a.y - b.y) * world * 1.12);
}

/**
 * The places whose animals have room, earlier ones before later ones. Those in `kept` stand in any case: they had room on the
 * smaller map, so on a bigger one they have it too, and nobody who comes closer sees an animal vanish.
 */
export function placesWithRoom(spots: readonly WorldSpot[], world: number, size: number, kept?: ReadonlySet<string>): Set<string> {
    // Somebody who looks for one animal wants to see all of its places.
    const onlyOne = spots.every((spot) => spot.animal === spots[0].animal);
    const standing = spots.filter((spot) => kept?.has(spot.slug));
    for (const spot of spots) {
        if (kept?.has(spot.slug)) continue;
        const free = standing.every((other) => apart(spot, other, world) >= size * (!onlyOne && other.animal === spot.animal ? SAME_ANIMAL : 1));
        if (free) standing.push(spot);
    }
    return new Set(standing.map((spot) => spot.slug));
}

/** The places whose animals stand on the map at a zoom, worked out from the map's smallest zoom on and remembered. */
export function roomAtZooms(spots: readonly WorldSpot[], smallest: number, worldAt: (zoom: number) => number): (zoom: number) => ReadonlySet<string> {
    const sets: Set<string>[] = [];
    return (zoom) => {
        const steps = Math.max(0, Math.round(zoom) - smallest);
        for (let step = sets.length; step <= steps; step++) {
            const world = worldAt(smallest + step);
            sets.push(placesWithRoom(spots, world, mapAnimalSize(world), sets[step - 1]));
        }
        return sets[steps];
    };
}

/** An animal on the screen: the middle of its feet, and how much room its picture takes. */
export type AnimalBox = {x: number; y: number; width: number; height: number};

/** The animal under a spot; of two that overlap the one in front, which is the one further down. -1 when there is none. */
export function animalUnder(boxes: readonly AnimalBox[], x: number, y: number): number {
    let found = -1;
    boxes.forEach((box, index) => {
        const inside = Math.abs(x - box.x) <= box.width / 2 && y <= box.y && y >= box.y - box.height;
        if (inside && (found < 0 || box.y >= boxes[found].y)) found = index;
    });
    return found;
}
