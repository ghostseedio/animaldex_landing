/**
 * Which animals have room on the world animal map, and which one somebody means.
 *
 * 640 pictures do not fit on a map of the world. So at every zoom as many animals stand on it as can stand apart, and the
 * other places are dots; closer in, there is room for more of them. Only sums here, no map: tested in
 * animal-map-room.test.ts.
 */

import {nearestPin, pinsAround, type AnimalMapPlace, type MapPoint} from "@/lib/animal-map";

/**
 * An animal that may stand on the map, where, and for which place. Its `id` is the slug of the place: one animal stands on
 * the dot of every place. A very big place has `more`, each where it lives: with an id of its own, and no dot.
 */
export type AnimalSpot = {id: string; place: string; animal: string; lat: number; lng: number; more: boolean};

/** All animals of these places, in the order in which they get room: one for every place, then the others of the very big ones. */
export function animalSpots(places: readonly Pick<AnimalMapPlace, "slug" | "lat" | "lng" | "animal" | "more">[]): AnimalSpot[] {
    return [
        ...places.flatMap(({slug, animal, lat, lng}) => animal ? {id: slug, place: slug, animal, lat, lng, more: false} : []),
        ...places.flatMap(({slug, more = []}) => more.map((spot) => ({...spot, id: `${slug}:${spot.animal}`, place: slug, more: true})))
    ];
}

/** Where an animal stands on a map that is one pixel wide (times the width of the world in pixels: its spot on any map). */
export type WorldSpot = Pick<AnimalSpot, "id" | "animal" | "more"> & {x: number; y: number};

export function worldSpot({id, animal, more, lat, lng}: Omit<AnimalSpot, "place">): WorldSpot {
    const sine = Math.sin(lat * Math.PI / 180);
    return {id, animal, more, x: (lng + 180) / 360, y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)};
}

/** The size of an animal in pixels, on a world this many pixels wide: smaller on a map of the whole world, where they share it. */
export function mapAnimalSize(world: number): number {
    return Math.round(Math.min(58, Math.max(38, 42 + 4 * Math.log2(world / 712))));
}

/** A second brown bear stands this many sizes away from the first: nobody needs three of them side by side. */
const SAME_ANIMAL = 5;

/**
 * Whether an animal is in nobody's way there. Side by side they need a little more room than one above the other. `same`: how
 * many sizes away the next one of its own kind must be.
 */
function isFree(spot: WorldSpot, standing: readonly WorldSpot[], world: number, same: number): boolean {
    const size = mapAnimalSize(world) / world;
    return standing.every((other) => {
        const right = spot.x - other.x;
        const down = (spot.y - other.y) * 1.12;
        const apart = size * (other.animal === spot.animal ? same : 1);
        return right * right + down * down >= apart * apart;
    });
}

/**
 * The animals that stand on the map at a zoom, by their ids: earlier ones before later ones. Who has room on a small map has
 * it on every bigger one too, so nobody who comes closer sees an animal vanish.
 */
export function roomAtZooms(spots: readonly WorldSpot[], smallest: number, closest: number, worldAt: (zoom: number) => number): (zoom: number) => ReadonlySet<string> {
    // Somebody who looks for one animal wants to see all of its places.
    const same = spots.every((spot) => spot.animal === spots[0].animal) ? 1 : SAME_ANIMAL;
    const maps: {world: number; standing: WorldSpot[]}[] = [];
    for (let zoom = smallest; zoom <= closest; zoom++) {
        const world = worldAt(zoom);
        const standing = [...maps[maps.length - 1]?.standing ?? []];
        const already = new Set(standing);
        for (const spot of spots) if (!spot.more && !already.has(spot) && isFree(spot, standing, world, same)) standing.push(spot);
        maps.push({world, standing});
    }
    // The other animals of a very big place only fill what is empty. From the closest map outwards, each stands there until
    // it would be in somebody's way: then no place waits longer for its own animal.
    for (const spot of spots.filter(({more}) => more)) {
        for (const {world, standing} of [...maps].reverse()) {
            if (!isFree(spot, standing, world, same)) break;
            standing.push(spot);
        }
    }
    const sets = maps.map(({standing}) => new Set(standing.map(({id}) => id)));
    return (zoom) => sets[Math.min(sets.length - 1, Math.max(0, Math.round(zoom) - smallest))];
}

/** An animal on the screen: the middle of its feet, and how much room its picture takes. */
export type AnimalBox = {
    x: number;
    y: number;
    width: number;
    height: number;
    /** The animals of the chosen place stand in front of all others. */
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
    const nearness = ({y, chosen}: AnimalBox) => chosen ? y + 1e6 : y;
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
 * What somebody means who points at a spot of the map: the animal that is seen there, else the dot or the animal that is
 * nearest, else the animal whose picture is around the spot. So a dot in plain sight beside an animal is that dot's place.
 * `animal`: its id, null for a dot. `closer`: a finger on a heap of dots, which has to come closer first (as long as the map
 * `canComeCloser`).
 */
export function meantAt(
    {x, y, finger, canComeCloser}: {x: number; y: number; finger: boolean; canComeCloser: boolean},
    animals: readonly (AnimalBox & {id: string; place: string})[],
    dots: readonly (MapPoint & {place: string})[]
): {place: string | null; animal: string | null; closer: boolean} {
    const theAnimal = (index: number) => ({place: animals[index].place, animal: animals[index].id, closer: false});
    const seen = animalAt(animals, x, y);
    if (seen >= 0) return theAnimal(seen);

    const reach = finger ? FINGER : MOUSE;
    const picture = pictureAt(animals, x, y);
    const nearest = nearestPin(dots, x, y, picture >= 0 ? reach.dotAmongAnimals : reach.dot);
    const toDot = nearest >= 0 ? Math.hypot(dots[nearest].x - x, dots[nearest].y - y) - dots[nearest].radius : Infinity;
    const beside = animalBeside(animals, x, y, reach.animal);
    if (beside && beside.away < toDot) return theAnimal(beside.animal);
    if (finger && canComeCloser && pinsAround(dots, x, y, reach.dot) > HEAP) return {place: null, animal: null, closer: true};
    if (nearest >= 0) return {place: dots[nearest].place, animal: null, closer: false};
    return picture >= 0 ? theAnimal(picture) : {place: null, animal: null, closer: false};
}
