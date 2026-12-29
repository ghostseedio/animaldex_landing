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

/** "4", "4-5" or "4, 9": the numbers a marker stands for. */
export function markerLabel(marker: MapMarker): string {
    const numbers = marker.places.map((place) => place.number);
    const inARow = numbers.every((number, at) => at === 0 || number === numbers[at - 1] + 1);
    return numbers.length > 2 && inARow ? `${numbers[0]}-${numbers[numbers.length - 1]}` : numbers.join(", ");
}

/** The middle and the baseline of a marker's number: above its pin, or at the first other side where nothing is in the way. */
export function numberSpots(markers: readonly MapMarker[]): {x: number; y: number}[] {
    const placed: {x: number; y: number; half: number}[] = [];
    for (const marker of markers) {
        const half = markerLabel(marker).length * 4.5;
        const spots = [[0, -15], [0, 27], [16 + half, 5], [-16 - half, 5]].map(([dx, dy]) => ({x: marker.x + dx, y: marker.y + dy, half}));
        const isFree = (spot: {x: number; y: number}) =>
            markers.every((pin) => Math.hypot(Math.max(Math.abs(pin.x - spot.x) - half, 0), Math.max(spot.y - 11 - pin.y, pin.y - spot.y, 0)) >= 12)
            && placed.every((other) => Math.abs(other.x - spot.x) >= half + other.half || Math.abs(other.y - spot.y) >= 13);
        placed.push(spots.find(isFree) ?? spots[0]);
    }
    return placed.map(({x, y}) => ({x, y}));
}
