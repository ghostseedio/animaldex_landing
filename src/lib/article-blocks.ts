/**
 * The sourced parts an article can put under a section: a table with its sources, short answers, photos with their
 * makers, films from their owners' channels and a world map of the places. The article page draws them
 * (blog/_components/article-blocks.tsx) and the text copy writes them (machine-copies/articles.ts).
 * They are not read aloud: "Listen to this story" reads the running text only.
 */
import type {CreditedPhoto, CreditedVideo, ShortAnswer, SourcedTable} from "@/lib/sourced-content";

/** The address of a part of an article: what its contents list and the map under it jump to. */
export function toAnchorId(text: string) {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-");
}

/** A photo of one named place, with where a reader can go for more. */
export type PlacePhoto = {
    /** Also where the map's point jumps to. */
    id: string;
    name: string;
    /** A page of ours about the place. */
    href?: string;
    photo: CreditedPhoto;
};

export type MapPlace = {
    id: string;
    name: string;
    lat: number;
    lng: number;
    /** Where its name jumps to when it has no photo: the id of a section. Otherwise to its photo. */
    to?: string;
};

export type ArticleBlock =
    | {kind: "table"; table: SourcedTable}
    | {kind: "answers"; items: ShortAnswer[]}
    | {kind: "photos"; photos: PlacePhoto[]}
    | {kind: "videos"; videos: CreditedVideo[]}
    | {kind: "map"; label: string; places: MapPlace[]};

export const placeAnchor = (place: MapPlace) => `#${place.to ?? `place-${place.id}`}`;

/** The drawing of the world in public/images/native-range/world_base.svg: its size. */
export const WORLD_WIDTH = 900;
export const WORLD_HEIGHT = 540;

/** d3's Natural Earth I, fitted as scripts/generateNativeRangeWebAssets.mjs fits the drawing, so a point falls on its land. */
function naturalEarth(lambda: number, phi: number): [number, number] {
    const phi2 = phi * phi;
    const phi4 = phi2 * phi2;
    return [
        lambda * (0.8707 - 0.131979 * phi2 + phi4 * (-0.013791 + phi4 * (0.003971 * phi2 - 0.001529 * phi4))),
        phi * (1.007226 + phi2 * (0.015085 + phi4 * (-0.044475 + 0.028874 * phi2 - 0.005916 * phi4)))
    ];
}

const MAP_PADDING = 24;
const EDGE_X = naturalEarth(Math.PI, 0)[0];
const EDGE_Y = naturalEarth(0, Math.PI / 2)[1];
const SCALE = Math.min((WORLD_WIDTH - 2 * MAP_PADDING) / (2 * EDGE_X), (WORLD_HEIGHT - 2 * MAP_PADDING) / (2 * EDGE_Y));

export function worldPoint({lat, lng}: {lat: number; lng: number}): {x: number; y: number} {
    const [x, y] = naturalEarth(lng * Math.PI / 180, lat * Math.PI / 180);
    return {x: WORLD_WIDTH / 2 + x * SCALE, y: WORLD_HEIGHT / 2 - y * SCALE};
}

export type MapMarker = {x: number; y: number; places: (MapPlace & {number: number})[]};

/** Places too close to tell apart at this size share one marker. Numbers follow the list's order. */
export function mapMarkers(places: readonly MapPlace[], reach = 26): MapMarker[] {
    const markers: MapMarker[] = [];
    places.forEach((place, index) => {
        const point = worldPoint(place);
        const near = markers.find((marker) => Math.hypot(marker.x - point.x, marker.y - point.y) < reach);
        const numbered = {...place, number: index + 1};
        if (near) near.places.push(numbered);
        else markers.push({...point, places: [numbered]});
    });
    return markers;
}

/** What stands inside a pin: "4", "1, 8", or "10+" where three or more places share it. */
export function markerLabel(marker: MapMarker): string {
    const numbers = marker.places.map((place) => place.number);
    return numbers.length > 2 ? `${numbers[0]}+` : numbers.join(", ");
}

/** A pin is a circle, stretched just enough for two numbers. */
export const PIN_HEIGHT = 24;
export function pinWidth(marker: MapMarker): number {
    const text = markerLabel(marker);
    return Math.max(PIN_HEIGHT, text.replace(/[, ]/g, "").length * 7 + (text.includes(",") ? 7 : 0) + 8);
}
