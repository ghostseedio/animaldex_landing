import type {Map as LeafletMap, Marker} from "leaflet";
import {MAP_ANIMAL_BOX, mapAnimalPicture} from "@/lib/animal-map-paths";
import {mapAnimalSize, type AnimalBox, type AnimalSpot} from "@/lib/animal-map-room";

/** An animal that has room on the map, and whether the place it stands for is the chosen one. */
export type MapAnimal = AnimalSpot & {chosen: boolean};

type Standing = MapAnimal & AnimalBox & {marker: Marker; picture: HTMLImageElement; aside: number};

/** So long must the map lie still before new pictures are asked for: who zooms in by three steps only wants to see the last. */
const STILL = 130;
/** So much bigger are the animals of the chosen place. */
const CHOSEN = 1.35;
/** So many pixels below the middle of its dot an animal has its feet: it stands on the dot, not behind it. */
const FEET = 3;
/** A spot of a picture belongs to the animal from this much colour on (of 255); below it is the empty paper or a soft edge. */
const SOLID = 64;

/**
 * The animals on the world animal map: small pictures, each with its feet on the dot of its place, or where a further animal
 * of a very big place lives. Which of them have room is for others to say (animal-map-room.ts); here they are drawn. Only
 * the ones in view are part of the page, and only those are asked for. A picture that does not come leaves its dot, which
 * can be chosen just as well.
 */
export function mapAnimals(leaflet: typeof import("leaflet"), map: LeafletMap) {
    const standing = new Map<string, Standing>();
    const missing = new Set<string>();
    const bodies = new Map<string, AnimalBox["drawnAt"]>();
    let wanted: readonly MapAnimal[] = [];
    let timer = 0;

    const remove = (id: string) => {
        standing.get(id)?.marker.remove();
        standing.delete(id);
    };

    const measure = (animal: Standing) => {
        const world = map.options.crs?.scale(map.getZoom()) ?? 0;
        const size = mapAnimalSize(world) * (animal.chosen ? CHOSEN : 1) / MAP_ANIMAL_BOX;
        animal.width = Math.round(animal.picture.naturalWidth * size);
        animal.height = Math.round(animal.picture.naturalHeight * size);
        // The world ends at the date line, and the kiwi would be cut in half there: it steps aside.
        const {x} = map.project([animal.lat, animal.lng]);
        animal.aside = Math.round(Math.max(0, animal.width / 2 - x) - Math.max(0, animal.width / 2 - (world - x)));
        Object.assign(animal.picture.style, {width: `${animal.width}px`, height: `${animal.height}px`, left: `${animal.aside}px`});
    };

    /** Where in its picture an animal is, read from the picture itself: once, when somebody first points at it. */
    const bodyOf = (animal: string, picture: HTMLImageElement): AnimalBox["drawnAt"] => {
        const known = bodies.get(animal);
        if (known) return known;
        const paper = document.createElement("canvas");
        const width = paper.width = Math.ceil(picture.naturalWidth / 2);
        const height = paper.height = Math.ceil(picture.naturalHeight / 2);
        const pen = paper.getContext("2d", {willReadFrequently: true});
        pen?.drawImage(picture, 0, 0, width, height);
        const solid = pen ? Uint8Array.from(pen.getImageData(0, 0, width, height).data.filter((_, index) => index % 4 === 3)) : null;
        const body = (across: number, down: number) => !solid || solid[Math.floor(down * height) * width + Math.floor(across * width)] >= SOLID;
        bodies.set(animal, body);
        return body;
    };

    const add = (entry: MapAnimal) => {
        const picture = document.createElement("img");
        picture.alt = "";
        picture.draggable = false;
        picture.className = "absolute max-w-none -translate-x-1/2 opacity-0 transition-opacity duration-200 motion-reduce:transition-none";
        picture.style.bottom = `${-FEET}px`;
        const icon = leaflet.divIcon({className: "", html: picture, iconSize: [0, 0]});
        const marker = leaflet.marker([entry.lat, entry.lng], {icon, interactive: false, keyboard: false, zIndexOffset: entry.chosen ? 10_000 : 0});
        const drawnAt = (across: number, down: number) => bodyOf(entry.animal, picture)(across, down);
        const animal: Standing = {...entry, x: 0, y: 0, width: 0, height: 0, aside: 0, drawnAt, marker, picture};
        picture.onload = () => {
            measure(animal);
            picture.classList.remove("opacity-0");
        };
        picture.onerror = () => {
            missing.add(entry.animal);
            if (standing.get(entry.id) === animal) remove(entry.id);
        };
        standing.set(entry.id, animal);
        marker.addTo(map);
        picture.src = mapAnimalPicture(entry.animal);
    };

    const addMissingOnes = () => {
        const view = map.getBounds().pad(0.1);
        for (const entry of wanted) {
            if (!standing.has(entry.id) && !missing.has(entry.animal) && view.contains([entry.lat, entry.lng])) add(entry);
        }
        for (const {id, lat, lng} of Array.from(standing.values())) if (!view.contains([lat, lng])) remove(id);
    };

    const whenStill = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(addMissingOnes, STILL);
    };
    map.on("moveend", whenStill);

    return {
        /** From now on these animals stand on the map. The others leave at once: there is no room for both. */
        show(next: readonly MapAnimal[]) {
            const first = wanted.length === 0;
            wanted = next;
            const byId = new Map(next.map((entry) => [entry.id, entry]));
            for (const animal of Array.from(standing.values())) {
                const entry = byId.get(animal.id);
                if (!entry || entry.animal !== animal.animal) {
                    remove(animal.id);
                    continue;
                }
                animal.chosen = entry.chosen;
                animal.marker.setZIndexOffset(entry.chosen ? 10_000 : 0);
                if (animal.width) measure(animal);
            }
            if (first) addMissingOnes();
            else whenStill();
        },
        /** The animals whose pictures are there, and where they stand in the map's box now. */
        now(): (AnimalBox & {id: string; place: string})[] {
            return Array.from(standing.values()).filter(({width}) => width > 0).map((animal) => {
                const {x, y} = map.latLngToContainerPoint([animal.lat, animal.lng]);
                return Object.assign(animal, {x: x + animal.aside, y: y + FEET});
            });
        },
        /** The animal with this id, if it stands on the map now: which one, where, and how far it reaches above that spot. */
        of(id: string): {animal: string; height: number; lat: number; lng: number} | null {
            const animal = standing.get(id);
            return animal?.width ? {animal: animal.animal, height: animal.height - FEET, lat: animal.lat, lng: animal.lng} : null;
        },
        leave() {
            window.clearTimeout(timer);
        }
    };
}
