/**
 * Which animals have room on the world animal map, and which one somebody means.
 *
 * 640 pictures do not fit on a map of the world. So at every zoom as many animals stand on it as can stand apart, and the
 * other places are dots; closer in, there is room for more of them. Only sums here, no map: tested in
 * animal-map-room.test.ts.
 */

import {nearestPin, pinsAround, type MapPoint} from "@/lib/animal-map";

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
export type AnimalBox = {
    x: number;
    y: number;
    width: number;
    height: number;
    /** The animal of the chosen place stands in front of all others. */
    chosen: boolean;
    /** Whether the animal itself is at a spot of its picture (0 to 1 across and down), and not only the empty paper around it. */
    drawnAt: (across: number, down: number) => boolean;
};

/**
 * The animals at a spot. `drawn`: the one that is seen there, or no more than `reach` pixels beside it. `around`: the one
 * whose picture is there but empty at the spot, as between the legs of a giraffe. Of two the one in front: the chosen one, or
 * else the one further down. -1 when there is none.
 */
export function animalsAt(boxes: readonly AnimalBox[], x: number, y: number, reach = 0): {drawn: number; around: number} {
    const found = {drawn: -1, around: -1};
    const front = (index: number) => index < 0 ? -Infinity : boxes[index].y + (boxes[index].chosen ? 1e6 : 0);
    const spots = reach > 0 ? [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]] : [[0, 0]];
    boxes.forEach((box, index) => {
        const drawn = spots.map(([right, down]) => {
            const spot = {across: (x + right - box.x) / box.width + 0.5, down: (y + down - box.y) / box.height + 1};
            const inside = spot.across >= 0 && spot.across < 1 && spot.down >= 0 && spot.down < 1;
            return inside ? box.drawnAt(spot.across, spot.down) : null;
        });
        if (drawn.includes(true) && front(index) >= front(found.drawn)) found.drawn = index;
        if (drawn[0] !== null && front(index) >= front(found.around)) found.around = index;
    });
    return found;
}

/** How far beside a dot or an animal a click still counts, in pixels. Next to an animal's legs a dot must be hit better. */
const MOUSE = {dot: 5, dotAmongAnimals: 1, animal: 0};
const FINGER = {dot: 14, dotAmongAnimals: 5, animal: 4};
/** A finger cannot tell apart more dots than this. */
const HEAP = 3;

/**
 * The place somebody means who points at a spot of the map: of the animal that is seen there, else of the dot, else of the
 * animal whose picture is around the spot. So a dot in plain sight beside an animal is that dot's place. `closer`: a finger
 * on a heap of dots, which has to come closer first (as long as the map `canComeCloser`).
 */
export function meantAt(
    {x, y, finger, canComeCloser}: {x: number; y: number; finger: boolean; canComeCloser: boolean},
    animals: readonly (AnimalBox & {place: string})[],
    dots: readonly (MapPoint & {place: string})[]
): {place: string | null; closer: boolean} {
    const reach = finger ? FINGER : MOUSE;
    const {drawn, around} = animalsAt(animals, x, y, reach.animal);
    if (drawn >= 0) return {place: animals[drawn].place, closer: false};
    if (finger && canComeCloser && pinsAround(dots, x, y, FINGER.dot) > HEAP) return {place: null, closer: true};
    const dot = nearestPin(dots, x, y, around >= 0 ? reach.dotAmongAnimals : reach.dot);
    return {place: dots[dot]?.place ?? animals[around]?.place ?? null, closer: false};
}
