/**
 * The arithmetic of a guide's drawn habitat map: from coordinates to a 1000 x 620 picture. Worked out on the server;
 * the browser gets finished paths and positions (habitat-map-drawing.tsx).
 */
import type {GeoPoint, LocationMap} from "@/data/location-maps";

export const HABITAT_VIEW_WIDTH = 1000;
export const HABITAT_VIEW_HEIGHT = 620;
export const HABITAT_LABEL_FONT_SIZE = 17;
export const HABITAT_LABEL_HEIGHT = 28;
/** On a phone the drawing is a third of its size and a name on it cannot be read: a number in a disc this wide stands there instead. */
export const HABITAT_NUMBER_SIZE = 66;
const PADDING = 46;
/** Display font runs narrow; enough to size the chip without measuring text. */
const LABEL_CHAR_WIDTH = HABITAT_LABEL_FONT_SIZE * 0.53;
const LABEL_PADDING_X = 12;

/** The width of the chip a zone's name stands on. */
export const habitatLabelWidth = (name: string) => name.length * LABEL_CHAR_WIDTH + LABEL_PADDING_X * 2;

export function buildProjection(map: Pick<LocationMap, "outline" | "islands" | "zones">) {
    const points = [
        ...map.outline,
        ...(map.islands ?? []).flatMap((island) => island.outline),
        ...map.zones.flatMap((zone) => [zone.label, ...zone.area, ...zone.pins.map((pin) => pin.at)])
    ];

    const lats = points.map((point) => point.lat);
    const lngs = points.map((point) => point.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    // Equirectangular with a latitude correction so the island keeps its real proportions.
    const midLatRadians = ((minLat + maxLat) / 2) * (Math.PI / 180);
    const lngSpan = (maxLng - minLng) * Math.cos(midLatRadians);
    const latSpan = maxLat - minLat;
    const scale = Math.min(
        (HABITAT_VIEW_WIDTH - PADDING * 2) / lngSpan,
        (HABITAT_VIEW_HEIGHT - PADDING * 2) / latSpan
    );
    const offsetX = (HABITAT_VIEW_WIDTH - lngSpan * scale) / 2;
    const offsetY = (HABITAT_VIEW_HEIGHT - latSpan * scale) / 2;

    return (point: GeoPoint) => ({
        x: offsetX + (point.lng - minLng) * Math.cos(midLatRadians) * scale,
        y: offsetY + (maxLat - point.lat) * scale
    });
}

export function toPath(points: GeoPoint[], project: (point: GeoPoint) => {x: number; y: number}) {
    return points
        .map((point, index) => {
            const {x, y} = project(point);
            return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" ") + " Z";
}

/**
 * Smooth closed curve through the zone points, so habitat areas read as soft catchments
 * rather than hard polygons.
 */
export function toBlobPath(points: GeoPoint[], project: (point: GeoPoint) => {x: number; y: number}) {
    const projected = points.map(project);

    if (projected.length < 3) {
        return toPath(points, project);
    }

    const midpoint = (a: {x: number; y: number}, b: {x: number; y: number}) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
    });

    let path = "";

    for (let index = 0; index < projected.length; index += 1) {
        const current = projected[index];
        const next = projected[(index + 1) % projected.length];
        const mid = midpoint(current, next);

        if (index === 0) {
            const previous = projected[projected.length - 1];
            const start = midpoint(previous, current);
            path += `M${start.x.toFixed(1)} ${start.y.toFixed(1)}`;
        }

        path += ` Q${current.x.toFixed(1)} ${current.y.toFixed(1)} ${mid.x.toFixed(1)} ${mid.y.toFixed(1)}`;
    }

    return `${path} Z`;
}

/**
 * Nudges label chips (or the numbers that stand in their place on a phone) apart vertically so two zones whose centres
 * sit close together stay readable. They only ever move within the frame, and the order top-to-bottom is kept.
 */
export function separateLabels(labels: Array<{x: number; y: number; width: number}>, height = HABITAT_LABEL_HEIGHT) {
    const gap = height + 4;
    const order = labels
        .map((label, index) => ({index, ...label}))
        .sort((a, b) => a.y - b.y);

    for (let i = 1; i < order.length; i += 1) {
        const previous = order[i - 1];
        const current = order[i];
        const overlapsX = Math.abs(current.x - previous.x) < (current.width + previous.width) / 2;

        if (overlapsX && current.y - previous.y < gap) {
            current.y = previous.y + gap;
        }
    }

    const maxY = HABITAT_VIEW_HEIGHT - height / 2 - 4;
    const overflow = Math.max(0, (order[order.length - 1]?.y ?? 0) - maxY);
    const resolved = labels.map((label) => ({...label}));

    for (const entry of order) {
        resolved[entry.index] = {
            x: entry.x,
            y: Math.max(height / 2 + 4, entry.y - overflow),
            width: entry.width
        };
    }

    return resolved;
}
