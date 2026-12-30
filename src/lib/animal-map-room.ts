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

/** Where a spot of the map lies in an animal's picture (0 to 1 across and down), or null when it is outside. */
function inPicture(box: AnimalBox, x: number, y: number): [across: number, down: number] | null {
    const across = (x - box.x) / box.width + 0.5;
    const down = (y - box.y) / box.height + 1;
    return across >= 0 && across < 1 && down >= 0 && down < 1 ? [across, down] : null;
}

/** Of the animals that fit the one in front: the chosen one, or else the one further down. -1 when none fits. */
function inFront(boxes: readonly AnimalBox[], fits: (box: AnimalBox) => boolean): number {
    const nearness = ({y, chosen}: AnimalBox) => chosen ? Infinity : y;
    let front = -1;
    boxes.forEach((box, index) => {
        if (fits(box) && (front < 0 || nearness(box) >= nearness(boxes[front]))) front = index;
    });
    return front;
}

/** The animal that is seen at a spot. -1 when there is none. */
export function animalAt(boxes: readonly AnimalBox[], x: number, y: number): number {
    return inFront(boxes, (box) => {
        const spot = inPicture(box, x, y);
        return spot !== null && box.drawnAt(...spot);
    });
}

/** The animal whose picture is at a spot, even if it is empty there, as between the legs of a giraffe. -1 when there is none. */
export function pictureAt(boxes: readonly AnimalBox[], x: number, y: number): number {
    return inFront(boxes, (box) => inPicture(box, x, y) !== null);
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

/** The animal that is seen nearest to a spot, at most `reach` pixels beside it, and how far that is. */
export function animalBeside(boxes: readonly AnimalBox[], x: number, y: number, reach: number): {animal: number; away: number} | null {
    for (let away = 1; away <= reach; away++) {
        for (const [right, down] of DIRECTIONS) {
            const animal = animalAt(boxes, x + right * away, y + down * away);
            if (animal >= 0) return {animal, away};
        }
    }
    return null;
}

/** How far beside a dot or an animal a click still counts, in pixels. Next to an animal's legs a dot must be hit better. */
const MOUSE = {dot: 5, dotAmongAnimals: 1, animal: 0};
const FINGER = {dot: 14, dotAmongAnimals: 5, animal: 4};
/** A finger cannot tell apart more dots than this. */
const HEAP = 3;

/**
 * The place somebody means who points at a spot of the map: of the animal that is seen there, else of the dot or the animal
 * that is nearest, else of the animal whose picture is around the spot. So a dot in plain sight beside an animal is that
 * dot's place. `closer`: a finger on a heap of dots, which has to come closer first (as long as the map `canComeCloser`).
 */
export function meantAt(
    {x, y, finger, canComeCloser}: {x: number; y: number; finger: boolean; canComeCloser: boolean},
    animals: readonly (AnimalBox & {place: string})[],
    dots: readonly (MapPoint & {place: string})[]
): {place: string | null; closer: boolean} {
    const seen = animalAt(animals, x, y);
    if (seen >= 0) return {place: animals[seen].place, closer: false};

    const reach = finger ? FINGER : MOUSE;
    const picture = pictureAt(animals, x, y);
    const nearest = nearestPin(dots, x, y, picture >= 0 ? reach.dotAmongAnimals : reach.dot);
    const toDot = nearest >= 0 ? Math.hypot(dots[nearest].x - x, dots[nearest].y - y) - dots[nearest].radius : Infinity;
    const beside = animalBeside(animals, x, y, reach.animal);
    if (beside && beside.away < toDot) return {place: animals[beside.animal].place, closer: false};
    if (finger && canComeCloser && pinsAround(dots, x, y, reach.dot) > HEAP) return {place: null, closer: true};
    return {place: dots[nearest]?.place ?? animals[picture]?.place ?? null, closer: false};
}
