/**
 * Lays out the drawn map of a guide: every zone stands at its real place, or as near to it as there is room, with its name
 * on its edge (on a phone its number), and its animals stand inside it where nothing hides them.
 *
 * It works by trial: it makes each zone large enough for its animals, moves the zones apart, places names, numbers and
 * animals, and starts again with a larger zone where an animal found no room. The same map always gives the same picture.
 */
import {
    distanceToLabel,
    distanceToRing,
    HABITAT_DOT_RADIUS,
    HABITAT_LABEL_HEIGHT,
    HABITAT_NUMBER_SIZE,
    HABITAT_PHONE_DOT_RADIUS,
    HABITAT_VIEW_HEIGHT,
    HABITAT_VIEW_WIDTH,
    habitatAreaRing,
    habitatLabelWidth,
    isInsideRing,
    type HabitatPoint as Point
} from "@/lib/habitat-map-geometry";

export type LatLng = [lat: number, lng: number];

export type MapLand = {
    /** Coastlines, the mainland first. */
    land: LatLng[][];
    /** Land far away from the rest, in a frame of its own in a corner. `beside` keeps that side of the picture free for it. */
    inset?: {corner: "top-left" | "bottom-left" | "bottom-right"; size: Point; beside?: boolean; land: LatLng[][]};
};

export type MapZone = {
    id: string;
    name: string;
    /** The region it stands for. */
    area: LatLng[];
    /** A zone at sea keeps off the land; one on the coast stays at the water's edge. */
    ground?: "sea" | "coast";
    /** Stands in the frame in the corner. */
    inset?: boolean;
    /** For each of its animals: 2 lives in the sea, 1 at its edge, 0 elsewhere. It decides who stands on the seaward side. */
    seaward: number[];
};

type Label = [x: number, y: number, width: number];
type InsetFrame = {x: number; y: number; width: number; height: number; land: Point[][]};

export type DrawnZone = {
    id: string;
    area: Point[];
    name: Label;
    number: Point;
    animals: Point[];
    /** From a zone that found no room at its place to that place. */
    line?: [from: Point, to: Point];
};

export type DrawnMap = {
    width: number;
    land: Point[][];
    inset?: InsetFrame;
    /** How wide an animal is, on a computer and on a phone. */
    pin: number;
    phonePin: number;
    zones: DrawnZone[];
    /** How far the zones had to give way, all in all. */
    strain: number;
    /** What found no room: nothing, in a map that can be shown. */
    faults: string[];
};

const HEIGHT = HABITAT_VIEW_HEIGHT;
const MARGIN = 26;
/** Up to this far off, a zone still stands at its place: a line that short would look like a stray dot. */
const NEAR = 20;
/** Zones are weighed against each other and against the land on a raster of this width, animals are placed on a finer one. */
const CELL = 14;
const FINE_CELL = 5;
const SMALLEST_WIDTH = 640;
/** From the middle of one animal to that of the next, in a picture of full width: the first is wanted, the others are for crowded maps. */
const GAPS = [54, 49, 45, 41];
const SMALLEST_GAP = 30;
const WIDEST_PIN = 33;
/** In a small country the letters of a name are as wide as a region: a name may stand this much over the frame's side while the zones are moved. */
const NAME_OVERHANG = 40;

/** What it costs a zone to stand away from its place: little nearby, more and more with the distance. */
const distanceCost = (distance: number) => (distance / 80) ** 2.6;

/** Every step a zone may take from its place, the shortest first. */
const STEPS = Array.from({length: 39}, (_, row) => Array.from({length: 45}, (_, column): [dx: number, dy: number, length: number] => {
    const [dx, dy] = [(column - 22) * CELL, (row - 19) * CELL];
    return [dx, dy, Math.hypot(dx, dy)];
})).flat().sort((a, b) => a[2] - b[2]);

const distanceBetween = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nearestOf = (from: Point, points: Point[]) => points.reduce((nearest, point) => Math.min(nearest, distanceBetween(from, point)), Infinity);
const without = <T>(list: T[], index: number) => list.filter((_, other) => other !== index);

function lowestBy<T>(list: T[], cost: (item: T) => number): T {
    let [best] = list;
    let lowest = Infinity;

    for (const item of list) {
        const value = cost(item);
        if (value < lowest) [best, lowest] = [item, value];
    }

    return best;
}

function boundsOf(ring: Point[]) {
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    return {left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys)};
}

const middleOf = (area: LatLng[]): LatLng => [
    area.reduce((sum, [lat]) => sum + lat, 0) / area.length,
    area.reduce((sum, [, lng]) => sum + lng, 0) / area.length
];

/** Fits coordinates into a box of the picture, north up, with their true width at that latitude. */
function projectionInto(points: LatLng[], box: {x: number; y: number; width: number; height: number}) {
    const lats = points.map(([lat]) => lat);
    const lngs = points.map(([, lng]) => lng);
    const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const narrowing = Math.cos(((south + north) / 2) * Math.PI / 180);
    const scale = Math.min((box.width - 2 * MARGIN) / ((east - west) * narrowing), (box.height - 2 * MARGIN) / (north - south));
    const width = (east - west) * narrowing * scale;
    const x0 = box.x + (box.width - width) / 2;
    const y0 = box.y + (box.height - (north - south) * scale) / 2;
    return {width, project: ([lat, lng]: LatLng): Point => [x0 + (lng - west) * narrowing * scale, y0 + (north - lat) * scale]};
}

const shownPoints = (map: MapLand, zones: MapZone[]) => [...map.land.flat(), ...zones.filter((zone) => !zone.inset).map((zone) => middleOf(zone.area))];
const widthBeside = (map: MapLand) => map.inset?.beside ? map.inset.size[0] - 10 : 0;

/** The width a map has when it fills the whole height. */
const naturalWidth = (map: MapLand, zones: MapZone[]) => projectionInto(shownPoints(map, zones), {x: 0, y: 0, width: 100000, height: HEIGHT}).width + 2 * MARGIN + widthBeside(map);

type Picture = {
    width: number;
    columns: number;
    rows: number;
    land: Point[][];
    onLand: Uint8Array;
    inset?: InsetFrame;
    inInset: Uint8Array;
    project: (at: LatLng) => Point;
    /** From animal to animal. */
    gap: number;
    /** Half an animal on a computer and on a phone, half a number, and what an animal keeps free up to the edge of its zone. */
    pin: number;
    phonePin: number;
    number: number;
    edge: number;
};

function makePicture(map: MapLand, zones: MapZone[], width: number, gap: number): Picture {
    const beside = widthBeside(map);
    const {project} = projectionInto(shownPoints(map, zones), {x: map.inset?.corner.endsWith("left") ? beside : 0, y: 0, width: width - beside, height: HEIGHT});
    const land = map.land.map((coast) => coast.map(project));
    const [columns, rows] = [Math.ceil(width / CELL), Math.ceil(HEIGHT / CELL)];
    const raster = (holds: (at: Point) => boolean) => Uint8Array.from({length: columns * rows}, (_, index) => (
        holds([(index % columns + 0.5) * CELL, (Math.floor(index / columns) + 0.5) * CELL]) ? 1 : 0
    ));

    let inset: InsetFrame | undefined;
    if (map.inset) {
        const {corner, size, land: far} = map.inset;
        const box = {
            x: corner.endsWith("left") ? 10 : width - size[0] - 10,
            y: corner.startsWith("top") ? 10 : HEIGHT - size[1] - 10,
            width: size[0],
            height: size[1]
        };
        const own = projectionInto(far.flat(), box);
        inset = {...box, land: far.map((coast) => coast.map(own.project))};
    }

    const pin = Math.min(WIDEST_PIN / 2, (gap - 2) / 2);
    const number = HABITAT_NUMBER_SIZE / 2 * (width / HABITAT_VIEW_WIDTH);
    const phonePin = Math.min(gap - 3, 66 * (width / HABITAT_VIEW_WIDTH)) / 2;

    return {
        width, columns, rows, land, inset, project, gap, pin, phonePin, number,
        onLand: raster((at) => land.some((coast) => isInsideRing(at, coast))),
        inInset: raster(([x, y]) => Boolean(inset && x > inset.x - 8 && x < inset.x + inset.width + 8 && y > inset.y - 8 && y < inset.y + inset.height + 8)),
        edge: Math.max(pin + 3, phonePin + 1)
    };
}

/** One of the shapes a zone may take: as it is, wider, or narrower. Between `smallest` and `wanted` its animals fit in it. */
type Form = {stretch: Point; smallest: number; wanted: number; cost: number};

type Zone = MapZone & {
    count: number;
    nameWidth: number;
    /** Its real outline around its middle, and where that middle is. */
    outline: Point[];
    home: Point;
    forms: Form[];
    /** How much more room it gets than its animals should need. */
    slack: number;
    form: number;
    scale: number;
    at: Point;
};

const scaled = (outline: Point[], scale: number, [across, down]: Point) => outline.map(([x, y]): Point => [x * scale * across, y * scale * down]);

function makeZone(zone: MapZone, picture: Picture): Zone {
    const {inset} = picture;
    let home: Point;
    let outline: Point[];

    if (zone.inset && inset) {
        const [right, bottom] = [inset.width / 2, inset.height / 2];
        home = [inset.x + right, inset.y + bottom];
        outline = [[-right + 8, -bottom + 22], [right - 8, -bottom + 22], [right - 8, bottom - 6], [-right + 8, bottom - 6]];
    } else {
        const corners = zone.area.map(picture.project);
        home = middleOf(corners);
        outline = corners.map(([x, y]) => [x - home[0], y - home[1]]);
    }

    return {
        ...zone,
        count: zone.seaward.length,
        nameWidth: habitatLabelWidth(zone.name),
        outline,
        home,
        forms: [{stretch: [1, 1], smallest: 1, wanted: 1, cost: 0}],
        slack: 1.06,
        form: 0,
        scale: 1,
        at: [...home]
    };
}

/** How many animals should fit into a zone of this outline, below its name. */
function capacityOf(outline: Point[], nameWidth: number, {pin, edge, gap}: Picture) {
    const ring = habitatAreaRing(outline);
    const {left, right, top, bottom} = boundsOf(ring);
    const step = 6;
    let area = 0;

    for (let y = top; y <= bottom; y += step) {
        for (let x = left; x <= right; x += step) {
            const underName = Math.abs(x) < nameWidth / 2 + pin && y < top + HABITAT_LABEL_HEIGHT / 2 + pin + 3;
            if (isInsideRing([x, y], ring) && distanceToRing([x, y], ring) >= edge && !underName) area += step * step;
        }
    }

    return area ? animalsIn(area, gap, 0.92) : 0;
}

/** Animals on an area, as close as in a honeycomb, and some more because half of them stand on its edge. */
const animalsIn = (area: number, gap: number, edgeShare: number) => area * 1.155 / gap ** 2 + 2 * Math.sqrt(area * Math.PI) / (2 * gap) * edgeShare + 1;

/** Works out how large a zone must be for its animals, in each shape it may take. */
function sizeZone(zone: Zone, picture: Picture) {
    if (zone.inset) return;
    const {left, right, top, bottom} = boundsOf(habitatAreaRing(zone.outline));
    const [width, height] = [right - left, bottom - top];
    const shortest = 2 * picture.edge + 14;
    const base: Point = [Math.max(1, shortest / width), Math.max(1, (shortest + 24) / height)];
    const wasTooSmall = Math.max(...base) > 1;
    // A long thin zone first grows across: animals need rows.
    const ratio = (width * base[0]) / (height * base[1]);
    if (ratio > 2.4 && zone.count > 3) base[1] *= Math.min(1.8, ratio / 2.4);
    if (ratio < 0.55 && zone.count > 3) base[0] *= Math.min(1.8, 0.55 / ratio);

    zone.forms = (zone.count > 3 ? [1, 1.32, 0.76] : [1]).map((wider): Form => {
        const stretch: Point = [base[0] * wider, base[1] / wider];
        const isEnough = (scale: number) => capacityOf(scaled(zone.outline, scale, stretch), zone.nameWidth, picture) >= zone.count * zone.slack;
        let [low, high] = [0.3, 5];
        if (isEnough(low)) high = low;

        while (high - low > 0.03) {
            const half = (low + high) / 2;
            if (isEnough(half)) high = half;
            else low = half;
        }

        return {stretch, smallest: high, wanted: wasTooSmall ? high : Math.max(1, high), cost: wider === 1 ? 0 : 0.12};
    });
    zone.form = 0;
}

/** The raster cells a zone covers around its middle: 1 for its area, about half for its name above it. */
function footprintOf(zone: Zone, scale: number) {
    const ring = habitatAreaRing(scaled(zone.outline, scale, zone.forms[zone.form].stretch));
    const bounds = boundsOf(ring);
    const cells: Array<[column: number, row: number, weight: number]> = [];
    const covers = (x: number, y: number) => isInsideRing([x + CELL / 2, y + CELL / 2], ring);
    const onRaster = (value: number) => Math.floor(value / CELL) * CELL;

    for (let y = onRaster(bounds.top); y <= bounds.bottom; y += CELL) {
        for (let x = onRaster(bounds.left); x <= bounds.right; x += CELL) if (covers(x, y)) cells.push([x / CELL, y / CELL, 1]);
    }

    const size = cells.length;

    for (let y = onRaster(bounds.top - 15); y < bounds.top + 14; y += CELL) {
        for (let x = onRaster(-zone.nameWidth / 2); x < zone.nameWidth / 2; x += CELL) if (!covers(x, y)) cells.push([x / CELL, y / CELL, 0.55]);
    }

    return {ring, bounds, cells, size};
}

type Footprint = ReturnType<typeof footprintOf>;

/** Finds a place for every zone: near its own, inside the frame, apart from the others, on its own ground. Returns the strain. */
function placeZones(zones: Zone[], picture: Picture, starts: number) {
    const {width, columns, rows, onLand, inInset} = picture;
    const taken = new Float32Array(columns * rows);
    let seed = 7;
    const random = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };

    const cellAt = (column: number, row: number) => column >= 0 && row >= 0 && column < columns && row < rows ? row * columns + column : -1;
    const stamp = (zone: Zone, sign: 1 | -1, footprint = footprintOf(zone, zone.scale)) => {
        const [column, row] = [Math.round(zone.at[0] / CELL), Math.round(zone.at[1] / CELL)];

        for (const [dx, dy, weight] of footprint.cells) {
            const cell = cellAt(column + dx, row + dy);
            if (cell >= 0) taken[cell] += sign * weight;
        }
    };

    /** What this place costs; Infinity where it costs more than `limit`. */
    const costAt = (zone: Zone, {ring, bounds, cells, size}: Footprint, [x, y]: Point, scale: number, crowding: number, limit: number) => {
        const frame = 6;
        if (x + bounds.left < frame || x + bounds.right > width - frame || y + bounds.top - 16 < frame || y + bounds.bottom > HEIGHT - frame) return Infinity;
        if (x - zone.nameWidth / 2 < -NAME_OVERHANG || x + zone.nameWidth / 2 > width + NAME_OVERHANG) return Infinity;

        let cost = distanceCost(distanceBetween([x, y], zone.home)) + 1.4 * (1 - scale / zone.forms[zone.form].wanted) ** 2;
        if (cost >= limit) return Infinity;
        if (!isInsideRing([zone.home[0] - x, zone.home[1] - y], ring)) cost += 1.2;
        if (cost >= limit) return Infinity;

        const [column, row] = [Math.round(x / CELL), Math.round(y / CELL)];
        const most = (limit - cost) * size;

        if (zone.ground === "coast" && !zone.inset) {
            let dry = 0;

            for (const [dx, dy, weight] of cells) {
                const cell = cellAt(column + dx, row + dy);
                if (weight === 1 && cell >= 0) dry += onLand[cell];
            }

            dry /= size;
            cost += Math.max(0, dry - 0.6) * 5 + Math.max(0, 0.12 - dry) * 6;
            if (cost >= limit) return Infinity;
        }

        const atSea = zone.ground === "sea";
        const wrongGround = atSea ? 7 : zone.ground || zone.inset ? 0 : 1.6;
        let sum = 0;

        for (const [dx, dy, weight] of cells) {
            const cell = cellAt(column + dx, row + dy);
            if (cell < 0) continue;
            sum += crowding * taken[cell] * weight;
            if (weight === 1 && (atSea ? onLand[cell] : 1 - onLand[cell])) sum += wrongGround;
            if (inInset[cell] && !zone.inset) sum += crowding * 2;
            if (sum > most) return Infinity;
        }

        return cost + sum / size;
    };

    const placeZone = (zone: Zone, crowding: number) => {
        if (zone.inset) return 0;
        stamp(zone, -1);
        let best = {cost: Infinity, at: zone.at, scale: zone.scale, form: zone.form};
        const forms = zone.forms.map((_, form) => form).sort((a, b) => (a === best.form ? -1 : b === best.form ? 1 : a - b));

        for (const form of forms) {
            zone.form = form;
            const {smallest, wanted, cost: formCost} = zone.forms[form];
            const scales = wanted > smallest * 1.02 ? [wanted, smallest + (wanted - smallest) * 0.66, smallest + (wanted - smallest) * 0.33, smallest] : [smallest];

            for (const scale of scales) {
                const footprint = footprintOf(zone, scale);

                for (const [dx, dy, length] of STEPS) {
                    if (distanceCost(length) + formCost >= best.cost) break;
                    const at: Point = [zone.home[0] + dx, zone.home[1] + dy];
                    const cost = formCost + costAt(zone, footprint, at, scale, crowding, best.cost - formCost);
                    if (cost < best.cost) best = {cost, at, scale, form};
                }
            }
        }

        Object.assign(zone, {at: best.at, scale: best.scale, form: best.form});
        stamp(zone, 1);
        return best.cost;
    };

    /** Every zone at its place, then one after the other to where it costs least, while overlapping costs more and more. */
    const settle = (order: Zone[], jitter: number) => {
        taken.fill(0);

        for (const zone of zones) {
            zone.form = 0;
            zone.scale = zone.forms[0].wanted;
            const footprint = footprintOf(zone, zone.scale);
            const {left, right, top, bottom} = footprint.bounds;
            const [x, y] = zone.home.map((value) => value + (zone.inset ? 0 : (random() - 0.5) * jitter));
            zone.at = [Math.max(7 - left, Math.min(width - 7 - right, x)), Math.max(23 - top, Math.min(HEIGHT - 7 - bottom, y))];
            stamp(zone, 1, footprint);
        }

        const placeAll = (crowding: number) => order.reduce((sum, zone) => sum + placeZone(zone, crowding), 0);
        let before = Infinity;

        for (let round = 0, crowding = 1.2; round < 16; round += 1, crowding = Math.min(60, crowding * 1.65)) {
            const cost = placeAll(crowding);
            if (crowding === 60 && Math.abs(before - cost) < 0.02) break;
            before = cost;
        }

        return placeAll(60);
    };

    let best = Infinity;
    let kept: Array<Pick<Zone, "at" | "scale" | "form">> = [];

    for (let start = 0; start < starts; start += 1) {
        const order = zones.map((zone) => [zone, start ? random() : -zone.count] as const).sort((a, b) => a[1] - b[1]).map(([zone]) => zone);
        const cost = settle(order, start * 14);

        if (cost < best) {
            best = cost;
            kept = zones.map(({at, scale, form}) => ({at: [...at], scale, form}));
        }
    }

    zones.forEach((zone, index) => Object.assign(zone, kept[index]));
    return best;
}

/** Where a zone stands in the picture, as corners, as a ring to measure with, and the box around it. */
type Outline = {area: Point[]; ring: Point[]; bounds: ReturnType<typeof boundsOf>};

const outlineOf = (zone: Zone): Outline => {
    const area = scaled(zone.outline, zone.scale, zone.forms[zone.form].stretch).map(([x, y]): Point => [x + zone.at[0], y + zone.at[1]]);
    const ring = habitatAreaRing(area);
    return {area, ring, bounds: boundsOf(ring)};
};

/** Names stand on the upper edge of their zone or on the lower one, a little to the side where another name or zone is in the way. */
function placeNames(zones: Zone[], outlines: Outline[], {width, inset}: Picture, dots: Point[]): Label[] {
    const lowest = HEIGHT - 19;
    const names = zones.map((zone, index): Label => [
        Math.max(zone.nameWidth / 2 + 5, Math.min(width - zone.nameWidth / 2 - 5, zone.at[0])),
        Math.max(19, outlines[index].bounds.top),
        zone.nameWidth
    ]);

    const costAt = (index: number, x: number, y: number) => {
        const {at, nameWidth} = zones[index];
        let cost = Math.abs(x - at[0]) / 30 + (y > at[1] ? 1.5 : 0);

        names.forEach(([otherX, otherY, otherWidth], other) => {
            const across = (otherWidth + nameWidth) / 2 + 6 - Math.abs(otherX - x);
            const down = HABITAT_LABEL_HEIGHT + 5 - Math.abs(otherY - y);
            if (other !== index && across > 0 && down > 0) cost += 60 + Math.min(across, down);
        });

        for (let dx = -nameWidth / 2; dx <= nameWidth / 2; dx += 14) {
            outlines.forEach(({ring, bounds}, other) => {
                if (other === index || x + dx <= bounds.left || x + dx >= bounds.right || y <= bounds.top - 14 || y >= bounds.bottom + 14) return;
                for (const dy of [-12, 12]) if (isInsideRing([x + dx, y + dy], ring)) cost += 0.55;
            });
        }

        if (inset && !zones[index].inset
            && x - nameWidth / 2 < inset.x + inset.width + 6 && x + nameWidth / 2 > inset.x - 6
            && y + 14 > inset.y - 6 && y - 14 < inset.y + inset.height + 6) cost += 60;

        return cost + 6 * dots.filter((dot) => distanceToLabel(dot, [x, y, nameWidth]) < HABITAT_DOT_RADIUS + 2).length;
    };

    for (let round = 0; round < 3; round += 1) {
        zones.forEach(({at, nameWidth}, index) => {
            const {top, bottom} = outlines[index].bounds;
            let best = Infinity;

            for (const edge of [top, top - 8, top + 8, bottom, bottom + 6]) {
                for (let dx = -120; dx <= 120; dx += 10) {
                    const x = Math.max(nameWidth / 2 + 5, Math.min(width - nameWidth / 2 - 5, at[0] + dx));
                    const y = Math.max(19, Math.min(lowest, edge));
                    const cost = costAt(index, x, y);
                    if (cost < best) [best, names[index]] = [cost, [x, y, nameWidth]];
                }
            }
        });
    }

    return names;
}

/** Numbers stand on the edge of their zone, where they touch no other zone: best at the upper left. */
function placeNumbers(zones: Zone[], outlines: Outline[], {width, number}: Picture, dots: Point[]): Point[] {
    const numbers = zones.map((zone, index): Point => [zone.at[0], outlines[index].bounds.top]);

    const costAt = (index: number, [x, y]: Point, angle: number) => {
        const {top, bottom} = outlines[index].bounds;
        let cost = (y - top) / (bottom - top || 1) * 1.2 + Math.abs(angle + Math.PI * 0.72) * 0.25;

        numbers.forEach((other, otherIndex) => {
            const overlap = 2 * number + 6 - distanceBetween(other, [x, y]);
            if (otherIndex !== index && overlap > 0) cost += 40 + overlap;
        });
        outlines.forEach(({ring}, other) => {
            if (other === index) return;
            const overlap = number + (isInsideRing([x, y], ring) ? 1 : -1) * distanceToRing([x, y], ring);
            if (overlap > 0) cost += overlap / 6;
        });

        return cost + 6 * dots.filter((dot) => distanceBetween(dot, [x, y]) < number + HABITAT_PHONE_DOT_RADIUS).length;
    };

    for (let round = 0; round < 5; round += 1) {
        zones.forEach(({at}, index) => {
            let best = Infinity;

            for (const [edgeX, edgeY] of outlines[index].ring) {
                const [dx, dy] = [edgeX - at[0], edgeY - at[1]];
                const length = Math.hypot(dx, dy) || 1;

                for (const outwards of [0, number * 0.35]) {
                    const place: Point = [
                        Math.max(number + 4, Math.min(width - number - 4, edgeX + dx / length * outwards)),
                        Math.max(number + 4, Math.min(HEIGHT - number - 4, edgeY + dy / length * outwards))
                    ];
                    const cost = costAt(index, place, Math.atan2(dy, dx));
                    if (cost < best) [best, numbers[index]] = [cost, place];
                }
            }
        });
    }

    return numbers;
}

/** Even places for some animals on the free cells of their zone: far from each other at first, then each in the middle of its own share. */
function spreadOut(cells: Point[], count: number, others: Point[]): Point[] {
    if (!cells.length || !count) return [];
    let best: Point[] = [];
    let widest = -1;

    for (let start = 0; start < 6; start += 1) {
        let places: Point[] = [cells[Math.floor((start + 0.5) * cells.length / 6)]];
        while (places.length < count) places.push(lowestBy(cells, (cell) => -nearestOf(cell, places)));

        for (let round = 0; round < 40; round += 1) {
            const shares = places.map(() => ({x: 0, y: 0, cells: 0}));

            for (const [x, y] of cells) {
                let [owner, nearest] = [0, Infinity];
                places.forEach((place, index) => {
                    const distance = (place[0] - x) ** 2 + (place[1] - y) ** 2;
                    if (distance < nearest) [owner, nearest] = [index, distance];
                });
                shares[owner].x += x;
                shares[owner].y += y;
                shares[owner].cells += 1;
            }

            let change = 0;
            places = places.map((place, index) => {
                const share = shares[index];
                if (!share.cells) return place;
                const [x, y] = [share.x / share.cells, share.y / share.cells];
                const next = lowestBy(cells, (cell) => (cell[0] - x) ** 2 + (cell[1] - y) ** 2);
                change += distanceBetween(next, place);
                return next;
            });
            if (change < 1) break;
        }

        // Widen the smallest gaps: each animal in turn may step to the free cell farthest from its nearest neighbour.
        for (let round = 0; round < 12; round += 1) {
            let moved = false;

            places.forEach((place, index) => {
                const neighbours = [...without(places, index), ...others];
                const now = nearestOf(place, neighbours);
                let [to, gap] = [place, now];

                for (const cell of cells) {
                    if (distanceBetween(cell, place) > 26) continue;
                    const next = nearestOf(cell, neighbours);
                    if (next > gap + 0.5) [to, gap] = [cell, next];
                }

                if (to !== place && now < 70) {
                    places[index] = to;
                    moved = true;
                }
            });
            if (!moved) break;
        }

        const gap = Math.min(...places.map((place, index) => nearestOf(place, [...without(places, index), ...others])));
        if (gap > widest) [best, widest] = [places, gap];
    }

    return best;
}

/** Which animal stands on which place: row by row, and at the coast those of the sea on the seaward side. */
function assignPlaces({seaward, inset}: Zone, places: Point[], picture: Picture): Point[] {
    const rows = [...places].sort((a, b) => Math.round(a[1] / 42) - Math.round(b[1] / 42) || a[0] - b[0]);
    if (seaward.every((value) => value === seaward[0])) return rows;

    const land = inset && picture.inset ? picture.inset.land : picture.land;
    const inland = (place: Point) => Math.min(...land.map((coast) => distanceToRing(place, coast))) * (land.some((coast) => isInsideRing(place, coast)) ? 1 : -1);
    const fromTheSea = rows.map((place, row) => ({place, row, inland: inland(place)})).sort((a, b) => a.inland - b.inland || a.row - b.row);
    const assigned: Point[] = [];

    for (const kind of [2, 1, 0]) {
        const animals = seaward.flatMap((value, index) => value === kind ? [index] : []);
        const nearest = fromTheSea.splice(0, animals.length).sort((a, b) => a.row - b.row);
        nearest.forEach(({place}, index) => { assigned[animals[index]] = place; });
    }

    return assigned;
}

/** Puts the animals of every zone where no name, number, dot or other zone covers them. Names the zones that are too small for it. */
function placeAnimals(zones: Zone[], outlines: Outline[], picture: Picture, names: Label[], numbers: Point[], dots: Point[]) {
    const {width, columns, onLand, pin, phonePin, number, edge, gap} = picture;
    const placed: Point[] = [];
    const tooSmall: Zone[] = [];

    const animals = zones.map((zone, index) => {
        const {ring, bounds} = outlines[index];
        const others = without(outlines, index).map((outline) => outline.ring);
        const own: Point[] = [];
        const otherGround: Point[] = [];

        for (let y = Math.ceil(bounds.top / FINE_CELL) * FINE_CELL; y <= bounds.bottom; y += FINE_CELL) {
            for (let x = Math.ceil(bounds.left / FINE_CELL) * FINE_CELL; x <= bounds.right; x += FINE_CELL) {
                const cell: Point = [x, y];
                if (x < edge + 3 || y < edge + 3 || x > width - edge - 3 || y > HEIGHT - edge - 3) continue;
                if (!isInsideRing(cell, ring) || distanceToRing(cell, ring) < edge) continue;
                if (names.some((name) => distanceToLabel(cell, name) < pin + 3)) continue;
                if (numbers.some((place) => distanceBetween(place, cell) < number + phonePin + 2)) continue;
                if (dots.some((dot) => distanceBetween(dot, cell) < Math.max(pin + HABITAT_DOT_RADIUS, phonePin + HABITAT_PHONE_DOT_RADIUS) + 1)) continue;
                if (others.some((other) => isInsideRing(cell, other) || distanceToRing(cell, other) < pin - 4)) continue;
                const dry = onLand[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] === 1;
                const fits = zone.ground === "sea" ? !dry : zone.ground || zone.inset ? true : dry;
                (fits ? own : otherGround).push(cell);
            }
        }

        const isRoomy = animalsIn(own.length * FINE_CELL * FINE_CELL, gap, 0.8) >= zone.count * 1.25;
        const places = spreadOut(isRoomy ? own : [...own, ...otherGround], zone.count, placed);
        const nearest = Math.min(...places.map((place, place2) => nearestOf(place, [...placed, ...without(places, place2)])));
        if (places.length < zone.count || nearest < gap) tooSmall.push(zone);
        placed.push(...places);
        return assignPlaces(zone, places, picture);
    });

    return {animals, tooSmall};
}

const touchEachOther = <T>(list: T[], touch: (a: T, b: T) => boolean) => list.some((a, index) => list.some((b, other) => other > index && touch(a, b)));

function layOut(map: MapLand, mapZones: MapZone[], width: number, gap: number): DrawnMap {
    const picture = makePicture(map, mapZones, width, gap);
    const zones = mapZones.map((zone) => makeZone(zone, picture));
    zones.forEach((zone) => sizeZone(zone, picture));

    for (let attempt = 0; ; attempt += 1) {
        const strain = placeZones(zones, picture, attempt ? 3 : 14);
        const outlines = zones.map(outlineOf);
        // A zone that stands beside its place gets a line to it.
        const lines = zones.map((zone, index): DrawnZone["line"] => {
            const {ring} = outlines[index];
            if (zone.inset || isInsideRing(zone.home, ring) || distanceToRing(zone.home, ring) < NEAR) return undefined;
            return [lowestBy(ring, (point) => distanceBetween(point, zone.home)), zone.home];
        });
        const dots = lines.flatMap((line) => line ? [line[1]] : []);
        const names = placeNames(zones, outlines, picture, dots);
        const numbers = placeNumbers(zones, outlines, picture, dots);
        const {animals, tooSmall} = placeAnimals(zones, outlines, picture, names, numbers, dots);

        const faults = tooSmall.map(({id}) => `no room in ${id}`);
        if (touchEachOther(names, (a, b) => Math.abs(a[0] - b[0]) < (a[2] + b[2]) / 2 + 3 && Math.abs(a[1] - b[1]) < HABITAT_LABEL_HEIGHT + 2)) faults.push("names touch");
        if (touchEachOther(numbers, (a, b) => distanceBetween(a, b) < 2 * picture.number + 2)) faults.push("numbers touch");

        if (!tooSmall.length || attempt === 8) {
            return {
                width,
                land: picture.land,
                inset: picture.inset,
                pin: picture.pin * 2,
                phonePin: picture.phonePin * 2,
                zones: zones.map(({id}, index) => ({id, area: outlines[index].area, name: names[index], number: numbers[index], animals: animals[index], line: lines[index]})),
                strain,
                faults
            };
        }

        for (const zone of tooSmall) {
            zone.slack *= 1.1;
            sizeZone(zone, picture);
        }
    }
}

/** The best picture of a map: as narrow and with animals as far apart as goes well with every zone near its place. */
export function layOutLocationMap(map: MapLand, zones: MapZone[]): DrawnMap {
    const narrowest = Math.min(HABITAT_VIEW_WIDTH, Math.max(SMALLEST_WIDTH, Math.ceil(naturalWidth(map, zones) / 40) * 40));
    const widths = Array.from(new Set([0, 80, 160].map((more) => Math.min(HABITAT_VIEW_WIDTH, narrowest + more))));
    let best: DrawnMap | undefined;
    let lowest = Infinity;

    for (const width of widths) {
        for (const wantedGap of GAPS) {
            const gap = Math.max(SMALLEST_GAP, wantedGap * width / HABITAT_VIEW_WIDTH);
            const drawn = layOut(map, zones, width, gap);
            const cost = drawn.strain + 100 * drawn.faults.length + (width - narrowest) / 45 + (GAPS[0] - wantedGap) / 4;
            if (cost < lowest) [best, lowest] = [drawn, cost];
            if (!drawn.faults.length && drawn.strain < (wantedGap > 49 ? 6 : 7)) break;
            if (gap === SMALLEST_GAP) break;
        }

        if (best && !best.faults.length && best.strain < 8) break;
    }

    return best!;
}
