/**
 * The drawn habitat maps of the location guides ("Where to find each animal in X"): the zones and animals of
 * location-map-zones.ts, each with its place in the picture from location-map-drawings.json.
 *
 * They are for orientation, not for navigation: coastlines are simplified, and a zone that found no room at its place
 * stands beside it.
 */

import drawings from "@/data/location-map-drawings.json";
import {locationMapZones, type LocationMapText} from "@/data/location-map-zones";
import {habitatLabelWidth, type HabitatPoint} from "@/lib/habitat-map-geometry";

/** A picture 620 high, as `npm run maps:locations` writes it. */
export type LocationMapDrawing = {
    width: number;
    /** How wide an animal is, on a computer and on a phone. */
    pins: [computer: number, phone: number];
    /** Coastlines as SVG paths. */
    land: string[];
    /** Land far away from the rest, in a frame of its own. */
    inset?: {frame: [x: number, y: number, width: number, height: number]; land: string[]};
    zones: Array<{
        id: string;
        /** The corners of its soft outline. */
        area: HabitatPoint[];
        /** The chip its name stands on: the middle, and the width. */
        name: [x: number, y: number, width: number];
        /** Where its number stands on a phone, in place of the name. */
        number: HabitatPoint;
        /** From a zone that found no room at its place to that place. */
        line?: [from: HabitatPoint, to: HabitatPoint];
        animals: Record<string, HabitatPoint>;
    }>;
};

export type LocationMapZone = Omit<LocationMapDrawing["zones"][number], "name" | "animals"> & {
    name: string;
    /** Short line describing the habitat, shown in the legend. */
    habitat: string;
    label: [x: number, y: number, width: number];
    /** In the order they are listed. Only an animal added since the map was drawn has no place yet. */
    animals: Array<{speciesSlug: string; at?: HabitatPoint}>;
};

export type LocationMap = Omit<LocationMapText, "zones"> & Omit<LocationMapDrawing, "zones"> & {zones: LocationMapZone[]};

export const locationMapDrawings = drawings as unknown as Record<string, LocationMapDrawing>;

const LINE_NOTE = "Where a zone had no room at its own place, a thin line leads there.";

export function getLocationMap(locationSlug: string): LocationMap | null {
    const text = locationMapZones[locationSlug];
    const drawing = locationMapDrawings[locationSlug];
    if (!text || !drawing) return null;

    return {
        ...text,
        ...drawing,
        footnote: drawing.zones.some(({line}) => line) ? `${text.footnote} ${LINE_NOTE}` : text.footnote,
        zones: text.zones.flatMap(({id, name, habitat, animals}): LocationMapZone[] => {
            const drawn = drawing.zones.find((zone) => zone.id === id);
            return drawn ? [{
                ...drawn,
                name,
                habitat,
                label: drawn.name,
                animals: animals.map((speciesSlug) => ({speciesSlug, at: drawn.animals[speciesSlug]}))
            }] : [];
        })
    };
}

/** Whether a map shows its zones, names and animals as they are written today; otherwise it has to be drawn anew. */
export function isLocationMapDrawn(locationSlug: string) {
    const written = locationMapZones[locationSlug].zones.map(({id, name, animals}) => [id, Math.round(habitatLabelWidth(name)), ...animals]);
    const drawn = locationMapDrawings[locationSlug]?.zones.map(({id, name, animals}) => [id, name[2], ...Object.keys(animals)]);
    return JSON.stringify(written) === JSON.stringify(drawn);
}

/** Every species slug the map references, in zone order. */
export function getLocationMapSpeciesSlugs(map: LocationMap) {
    return Array.from(new Set(map.zones.flatMap(({animals}) => animals.map(({speciesSlug}) => speciesSlug))));
}
