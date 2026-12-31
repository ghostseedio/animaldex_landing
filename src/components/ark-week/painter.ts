import {WEEK_PICTURES, type WeekCamera, type WeekView} from "@/components/ark-week/picture";

/**
 * Draws what moves over the island's picture: the ground where the water has gone, and a dot for each animal. The picture itself is an
 * ordinary <img> under it, so without a script the island is there all the same.
 */

type Ground = {picture: HTMLImageElement; depth: Uint8Array; columns: number; rows: number};

const grounds = new Map<WeekView, Promise<Ground | null>>();

async function pictureOf(src: string): Promise<HTMLImageElement> {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
}

/** The dry ground and how deep the water stands over it. Read once, for every stage on the page. Null when it cannot be had: then the water just stays. */
export function weekGround(view: WeekView): Promise<Ground | null> {
    let task = grounds.get(view);
    if (!task) {
        const {ground, depth} = WEEK_PICTURES[view];
        task = Promise.all([pictureOf(ground), pictureOf(depth)]).then(([picture, map]) => {
            const canvas = document.createElement("canvas"), columns = map.naturalWidth, rows = map.naturalHeight;
            canvas.width = columns;
            canvas.height = rows;
            const context = canvas.getContext("2d", {willReadFrequently: true});
            if (!context) return null;
            context.drawImage(map, 0, 0);
            const {data} = context.getImageData(0, 0, columns, rows), values = new Uint8Array(columns * rows);
            for (let i = 0; i < values.length; i += 1) values[i] = data[i * 4];
            return {picture, depth: values, columns, rows};
        }).catch(() => {
            // (The next stage asks again.)
            grounds.delete(view);
            return null;
        });
        grounds.set(view, task);
    }
    return task;
}

export type WeekScene = {
    camera: WeekCamera;
    /** 0: all the water. 1: only the last pool. */
    dry: number;
    dots?: Float32Array;
    /** How many of them. */
    count?: number;
};

/** A canvas over the picture, with what it needs to be drawn again and again. */
export class WeekPainter {
    /** Comes with `weekGround`, a little after the first drawing. */
    ground: Ground | null = null;
    private mask: HTMLCanvasElement | null = null;
    private bare: HTMLCanvasElement | null = null;
    private shown = -1;

    constructor(private readonly canvas: HTMLCanvasElement, private readonly view: WeekView) {}

    /** The dry ground, cut out where no water stands any more. */
    private bareAt(dry: number): HTMLCanvasElement | null {
        const {ground} = this;
        if (!ground || dry <= 0) return null;
        if (this.bare && Math.abs(dry - this.shown) < 0.002) return this.bare;
        const {columns, rows, depth, picture} = ground, level = dry * WEEK_PICTURES[this.view].lowest;
        const mask = this.mask ??= document.createElement("canvas"), bare = this.bare ??= document.createElement("canvas");
        mask.width = columns;
        mask.height = rows;
        bare.width = picture.naturalWidth;
        bare.height = picture.naturalHeight;
        const cut = mask.getContext("2d"), context = bare.getContext("2d");
        if (!cut || !context) return null;
        const data = cut.createImageData(columns, rows);
        // (The shore is a soft edge half in the water. When the water only begins to fall it is not there yet, so that nothing jumps.)
        const begun = Math.min(level / 0.03, 1);
        for (let i = 0; i < depth.length; i += 1) data.data[i * 4 + 3] = 255 * begun * Math.min(Math.max((level - depth[i] / 255) / 0.06 + 0.5, 0), 1);
        cut.putImageData(data, 0, 0);
        context.drawImage(picture, 0, 0);
        context.globalCompositeOperation = "destination-in";
        context.imageSmoothingQuality = "high";
        context.drawImage(mask, 0, 0, bare.width, bare.height);
        this.shown = dry;
        return bare;
    }

    paint({camera: {scale, x, y}, dry, dots, count = (dots?.length ?? 0) / 2}: WeekScene) {
        const {canvas} = this, width = canvas.clientWidth, height = canvas.clientHeight;
        // (Two dots of a screen for one of ours are enough: a phone with three would draw more than twice as much.)
        const sharp = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(width * sharp) || canvas.height !== Math.round(height * sharp)) {
            canvas.width = Math.round(width * sharp);
            canvas.height = Math.round(height * sharp);
        }
        const context = canvas.getContext("2d");
        if (!context) return;
        context.setTransform(sharp, 0, 0, sharp, 0, 0);
        context.clearRect(0, 0, width, height);
        const bare = this.bareAt(dry), [left, top, right, bottom] = WEEK_PICTURES[this.view].box;
        if (bare) {
            context.imageSmoothingQuality = "high";
            context.drawImage(bare, x + left * scale, y + top * scale, (right - left) * scale, (bottom - top) * scale);
        }
        if (!dots || count === 0) return;
        const radius = Math.min(Math.max(1.1, 3.3 * scale), 3.4);
        context.fillStyle = "rgba(255,255,255,0.66)";
        context.beginPath();
        for (let i = 0; i < count; i += 1) {
            const px = x + dots[i * 2] * scale, py = y + dots[i * 2 + 1] * scale;
            if (px < -radius || py < -radius || px > width + radius || py > height + radius) continue;
            context.moveTo(px + radius, py);
            context.arc(px, py, radius, 0, 6.2832);
        }
        context.fill();
    }
}
