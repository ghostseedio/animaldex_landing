import sharp from "sharp";
import {MAP_ANIMAL_BOX} from "@/lib/animal-map-paths";

/**
 * An animal's drawing as it stands on the world animal map: cut to the animal itself, so that its feet are at the bottom
 * edge and it can stand on its place; small, because a view of the map holds sixty of them; and with a thin pale edge, or
 * nobody would see a gorilla on the dark land.
 *
 * Its size in pixels says how big it is on the map: MAP_ANIMAL_BOX stands for the box of one animal, and the map scales all
 * of them by the same amount (animal-map-animals.ts). A long flat animal may be wider than the box, so that a whale is not
 * a splinter beside a bear.
 */
const WIDEST = 1.35;
const TALLEST = 1.12;
/** The part of the box a stout animal fills. One that fills less of it is drawn bigger, up to the limits above. */
const FILLED = 0.6;
const EDGE = 2;
const EDGE_COLOR = [240, 245, 238] as const;
const EDGE_STRENGTH = 0.6;
/** Fainter than this (of 255) is the soft shadow around a drawing, not the animal. */
const SEEN = 40;
/** A piece smaller than this part of the biggest one is a speck that was left when the drawing was cut out, not a tail. */
const SPECK = 0.02;

/** Null when there is no animal in the picture. */
export async function drawMapAnimal(drawing: Buffer): Promise<Buffer | null> {
    const {data, info} = await sharp(drawing).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    keepTheAnimal(data, info.width, info.height);
    let left = info.width, top = info.height, right = -1, bottom = -1;
    for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
            if (data[(y * info.width + x) * 4 + 3] <= SEEN) continue;
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
        }
    }
    if (right < left) return null;

    const cut = {left, top, width: right - left + 1, height: bottom - top + 1};
    const inner = MAP_ANIMAL_BOX - 2 * EDGE;
    const fit = inner / Math.max(cut.width, cut.height);
    const filled = (cut.width * cut.height * fit * fit) / (inner * inner);
    const grown = fit * Math.min(cut.width >= cut.height ? WIDEST : TALLEST, Math.max(1, Math.sqrt(FILLED / filled)));
    const small = await sharp(data, {raw: {width: info.width, height: info.height, channels: 4}})
        .extract(cut)
        .resize(Math.max(1, Math.round(cut.width * grown)), Math.max(1, Math.round(cut.height * grown)), {fit: "fill"})
        .extend({top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, background: {r: 0, g: 0, b: 0, alpha: 0}})
        .raw()
        .toBuffer({resolveWithObject: true});
    const {width, height} = small.info;
    return sharp(withPaleEdge(small.data, width, height), {raw: {width, height, channels: 4}})
        .webp({quality: 78, alphaQuality: 80, effort: 4})
        .toBuffer();
}

/**
 * Wipes out the specks around the animal. A few drawings have some, far off in a corner: they would count as part of the
 * animal, and leave it small in the middle of its box.
 */
function keepTheAnimal(data: Buffer, width: number, height: number): void {
    const total = width * height;
    const piece = new Int32Array(total);
    const stack = new Int32Array(total);
    const sizes = [0];
    for (let start = 0; start < total; start++) {
        if (piece[start] !== 0 || data[start * 4 + 3] <= SEEN) continue;
        const number = sizes.length;
        let size = 0, waiting = 1;
        piece[start] = number;
        stack[0] = start;
        while (waiting > 0) {
            const at = stack[--waiting];
            const x = at % width;
            size++;
            for (let side = 0; side < 4; side++) {
                const next = side === 0 ? (x > 0 ? at - 1 : -1) : side === 1 ? (x < width - 1 ? at + 1 : -1) : side === 2 ? at - width : at + width;
                if (next < 0 || next >= total || piece[next] !== 0 || data[next * 4 + 3] <= SEEN) continue;
                piece[next] = number;
                stack[waiting++] = next;
            }
        }
        sizes.push(size);
    }
    const smallest = Math.max(...sizes) * SPECK;
    for (let at = 0; at < total; at++) if (piece[at] !== 0 && sizes[piece[at]] < smallest) data[at * 4 + 3] = 0;
}

/** The pixels around one that its edge is taken from, and how much each of them counts: less at the rim, so the edge is soft. */
const AROUND = Array.from({length: (2 * EDGE + 1) ** 2}, (_, index) => ({dx: (index % (2 * EDGE + 1)) - EDGE, dy: Math.floor(index / (2 * EDGE + 1)) - EDGE}))
    .map(({dx, dy}) => ({dx, dy, reach: Math.min(1, EDGE + 0.5 - Math.hypot(dx, dy))}))
    .filter(({reach}) => reach > 0);

/** Paints the edge under the animal: every pixel within EDGE of it. */
function withPaleEdge(picture: Buffer, width: number, height: number): Buffer {
    const out = Buffer.from(picture);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = (y * width + x) * 4;
            const own = picture[at + 3];
            if (own === 255) continue;
            let near = 0;
            for (let index = 0; index < AROUND.length; index++) {
                const {dx, dy, reach} = AROUND[index];
                const beside = x + dx, below = y + dy;
                if (beside < 0 || below < 0 || beside >= width || below >= height) continue;
                const seen = picture[(below * width + beside) * 4 + 3] * reach;
                if (seen > near) near = seen;
            }
            const edge = near * EDGE_STRENGTH * (1 - own / 255);
            const alpha = own + edge;
            if (alpha === 0) continue;
            for (let channel = 0; channel < 3; channel++) {
                out[at + channel] = Math.round((picture[at + channel] * own + EDGE_COLOR[channel] * edge) / alpha);
            }
            out[at + 3] = Math.round(alpha);
        }
    }
    return out;
}
