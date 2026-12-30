/**
 * The measures of a guide's drawn habitat map. The script that lays a map out (scripts/drawLocationMaps.mts), the page
 * that shows it and the tests share them.
 *
 * A picture is 620 high and as wide as its country needs, up to 1000. On a computer it stands in the middle of a frame
 * 1000 wide; a phone shows only the picture, so that a narrow country is not a thumbnail there.
 */
export type HabitatPoint = [x: number, y: number];

export const HABITAT_VIEW_WIDTH = 1000;
export const HABITAT_VIEW_HEIGHT = 620;
export const HABITAT_LABEL_FONT_SIZE = 17;
export const HABITAT_LABEL_HEIGHT = 28;
/** On a phone the drawing is a third of its size and a name on it cannot be read: a number in a disc stands there instead, this wide in a picture of full width. */
export const HABITAT_NUMBER_SIZE = 66;
/** The dot at the place of a part that had to stand aside, and the wider one on a phone. */
export const HABITAT_DOT_RADIUS = 4;
export const HABITAT_PHONE_DOT_RADIUS = 7;
/** Display font runs narrow; enough to size the chip without measuring text. */
const LABEL_CHAR_WIDTH = 0.53;
const LABEL_PADDING_X = 12;

/** The width of the chip a part's name stands on. */
export const habitatLabelWidth = (name: string) => name.length * HABITAT_LABEL_FONT_SIZE * LABEL_CHAR_WIDTH + LABEL_PADDING_X * 2;

const middle = (a: HabitatPoint, b: HabitatPoint): HabitatPoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/**
 * The soft outline of a part, so that it reads as a region and not as a hard polygon: from the middle of one side to the
 * middle of the next, each time bent towards the corner between them.
 */
const bends = (corners: HabitatPoint[]) => corners.map((corner, index) => ({
    from: middle(corners[(index + corners.length - 1) % corners.length], corner),
    corner,
    to: middle(corner, corners[(index + 1) % corners.length])
}));

/** That outline as an SVG path. */
export function habitatAreaPath(corners: HabitatPoint[]) {
    const [first] = bends(corners);
    return `M${first.from.join(" ")}${bends(corners).map(({corner, to}) => `Q${[...corner, ...to].join(" ")}`).join("")}Z`;
}

/** That outline as many short lines, to measure with. */
export function habitatAreaRing(corners: HabitatPoint[], steps = 8): HabitatPoint[] {
    return bends(corners).flatMap(({from, corner, to}) => Array.from({length: steps}, (_, step): HabitatPoint => {
        const t = step / steps;
        const u = 1 - t;
        return [
            u * u * from[0] + 2 * u * t * corner[0] + t * t * to[0],
            u * u * from[1] + 2 * u * t * corner[1] + t * t * to[1]
        ];
    }));
}

export function isInsideRing([x, y]: HabitatPoint, ring: HabitatPoint[]) {
    let inside = false;

    for (let index = 0, before = ring.length - 1; index < ring.length; before = index, index += 1) {
        const [ax, ay] = ring[index];
        const [bx, by] = ring[before];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }

    return inside;
}

/** How far a point is from the nearest edge of a ring, inside or outside. */
export function distanceToRing([x, y]: HabitatPoint, ring: HabitatPoint[]) {
    let nearest = Infinity;

    for (let index = 0, before = ring.length - 1; index < ring.length; before = index, index += 1) {
        const [ax, ay] = ring[before];
        const dx = ring[index][0] - ax;
        const dy = ring[index][1] - ay;
        const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        nearest = Math.min(nearest, Math.hypot(x - ax - along * dx, y - ay - along * dy));
    }

    return nearest;
}

/** How far a point is from the chip of a name that stands at `x, y`; 0 on it. */
export const distanceToLabel = ([x, y]: HabitatPoint, [labelX, labelY, width]: [x: number, y: number, width: number]) => Math.hypot(
    Math.max(0, Math.abs(x - labelX) - width / 2),
    Math.max(0, Math.abs(y - labelY) - HABITAT_LABEL_HEIGHT / 2)
);
