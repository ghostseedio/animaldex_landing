"use client";

import {useEffect, useState} from "react";
import {SeasonCrown} from "@/components/season/season-signs";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {isOut, type SeasonAnimal, type SeasonPhoto} from "@/lib/season";

/** Where the animal is on its picture, in parts of it. */
type Edge = {left: number; top: number; width: number; height: number};
export type SeasonDrawing = {image: HTMLImageElement; edge: Edge};

const WHOLE: Edge = {left: 0, top: 0, width: 1, height: 1};
const SIDE = 64;
const HEIGHT = 0.86;
/** Between an animal and the crown above it. */
const GAP = 8;

const kept = new Map<string, SeasonDrawing>();
const underWay = new Map<string, Promise<SeasonDrawing | null>>();

function load(src: string, readable: boolean): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        if (readable) image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
    });
}

/**
 * Every drawing is a square, and a crocodile fills a third of its own. Without the empty edge each animal is as big as it is asked for,
 * and stands where its feet are. (A picture that may not be read is shown whole.)
 */
function edgeOf(image: HTMLImageElement): Edge {
    try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIDE;
        const context = canvas.getContext("2d", {willReadFrequently: true});
        if (!context) return WHOLE;
        context.drawImage(image, 0, 0, SIDE, SIDE);
        const {data} = context.getImageData(0, 0, SIDE, SIDE);
        let left = SIDE, top = SIDE, right = -1, bottom = -1;
        for (let y = 0; y < SIDE; y += 1) {
            for (let x = 0; x < SIDE; x += 1) {
                if (data[(y * SIDE + x) * 4 + 3] <= 40) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
            }
        }
        return right > left && bottom > top ? {left: left / SIDE, top: top / SIDE, width: (right - left + 1) / SIDE, height: (bottom - top + 1) / SIDE} : WHOLE;
    } catch {
        return WHOLE;
    }
}

/** The kind's own drawing, or the app's neutral figure; never another animal's. Measured once. */
export function seasonDrawing(slug: string | null): Promise<SeasonDrawing | null> {
    const src = arkNamedIconUrl(slug);
    const known = kept.get(src);
    if (known) return Promise.resolve(known);
    let task = underWay.get(src);
    if (!task) {
        task = load(src, true)
            .then((image) => ({image, edge: edgeOf(image)}))
            .catch(() => load(src, false).then((image) => ({image, edge: WHOLE})))
            .catch(() => null)
            .then((drawing) => {
                // (Without one it is tried again the next time it is asked for.)
                if (drawing) kept.set(src, drawing);
                underWay.delete(src);
                return drawing;
            });
        underWay.set(src, task);
    }
    return task;
}

/** For the picture that is shared. Null where the photo cannot be had, or may not be drawn into another picture: then it is the drawing. */
export const seasonPhoto = (photo: SeasonPhoto | null): Promise<HTMLImageElement | null> => (photo ? load(photo.large, true).catch(() => null) : Promise.resolve(null));

/** How large the animal itself comes out in `width` × `height`. */
export function seasonFit({image, edge}: SeasonDrawing, width: number, height: number) {
    const whole = {width: image.naturalWidth || 1, height: image.naturalHeight || 1};
    const scale = Math.min(width / (whole.width * edge.width), height / (whole.height * edge.height));
    return {
        width: whole.width * edge.width * scale, height: whole.height * edge.height * scale,
        whole: {width: whole.width * scale, height: whole.height * scale}
    };
}

/** Photos that would not open (made private a moment ago, or no connection): not asked for again on every page. */
const closed = new Set<string>();
/** From here on the small copy would be blurred. */
const LARGE_FROM = 116;
/** How much of its square a drawing fills. */
const INSIDE = {tile: 0.84, round: 0.74};
/** The app's corners; smaller on a very small picture. */
const corner = (side: number) => (side >= 44 ? 8 : side >= 32 ? 6 : 4);

/**
 * An animal: the photo it was caught with, or its kind's drawing where not everybody may see that photo. Grey once it is out, unless the
 * picture is about another day.
 *
 * `free`: large and on its own. A photo is a square; a drawing stands there without one, on the lower edge, so that an owl and a crocodile
 * look equally big. `size` is the widest it may be, and it is a little less high.
 * `tile`, `round`: among others, all in the same square or circle, `size` wide and high.
 */
export default function SeasonArt({animal, size, frame = "tile", grey = false, crown = 0}: {
    animal: Pick<SeasonAnimal, "slug" | "photo">;
    size: number;
    frame?: "free" | "tile" | "round";
    grey?: boolean;
    /** Only with `free`. The winner's crown stands right above it, however flat the animal is, and a flat one may be wider, so that all look equally big. */
    crown?: number;
}) {
    const isFree = frame === "free", side = isFree ? size * HEIGHT : size;
    const src = animal.photo && animal.photo[side > LARGE_FROM ? "large" : "small"];
    const [broken, setBroken] = useState<string | null>(null);
    const photo = src && src !== broken && !closed.has(src) ? src : null;
    // (The room is the same for every animal and from the first moment, so nothing below it moves.)
    const width = isFree ? (crown ? size * 1.4 : size) : side, height = side + (crown ? crown + GAP : 0);
    const drawing = useDrawing(photo ? undefined : animal.slug);
    const fit = drawing.found && (isFree ? seasonFit(drawing.found, width, side) : seasonFit(drawing.found, side * INSIDE[frame], side * INSIDE[frame]));
    const above = photo ? side : fit?.height;
    return (
        <span aria-hidden="true" className={`relative block shrink-0 transition duration-300 motion-reduce:transition-none ${grey ? "opacity-50 grayscale" : ""}`} style={{width, height}}>
            {/* (It comes together with the animal, or alone where there is no drawing to be had.) */}
            {crown && (above || drawing.isDone) ? <span className="absolute" style={{left: (width - crown) / 2, bottom: above ? above + GAP : 0}}><SeasonCrown size={crown} /></span> : null}
            {photo ? (
                <span className="absolute bottom-0 block overflow-hidden bg-[#161E1A]" style={{left: (width - side) / 2, width: side, height: side, borderRadius: frame === "round" ? "50%" : corner(side)}}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={photo}
                        alt=""
                        draggable={false}
                        decoding="async"
                        className="h-full w-full select-none object-cover"
                        onError={() => {
                            closed.add(photo);
                            setBroken(photo);
                        }}
                    />
                </span>
            ) : (
                <>
                    {frame === "tile" ? <span className="absolute inset-0 block bg-[#161E1A]" style={{borderRadius: corner(side)}} /> : null}
                    {drawing.found && fit ? <Drawing drawing={drawing.found} fit={fit} left={(width - fit.width) / 2} top={isFree ? height - fit.height : (height - fit.height) / 2} /> : null}
                </>
            )}
        </span>
    );
}

/** `undefined`: none is needed. `isDone`: it has come, or there is none. */
function useDrawing(slug: string | null | undefined): {found: SeasonDrawing | null; isDone: boolean} {
    const src = slug === undefined ? null : arkNamedIconUrl(slug);
    const [drawn, setDrawn] = useState<{src: string; drawing: SeasonDrawing | null} | null>(null);
    useEffect(() => {
        let off = false;
        if (src && slug !== undefined && !kept.has(src)) void seasonDrawing(slug).then((drawing) => !off && setDrawn({src, drawing}));
        return () => {
            off = true;
        };
    }, [slug, src]);
    const answer = src !== null && drawn?.src === src ? drawn : null, found = (src && kept.get(src)) || answer?.drawing || null;
    return {found, isDone: found !== null || answer !== null};
}

const Drawing = ({drawing: {image, edge}, fit, left, top}: {drawing: SeasonDrawing; fit: ReturnType<typeof seasonFit>; left: number; top: number}) => (
    <span className="absolute block overflow-hidden" style={{left, top, width: fit.width, height: fit.height}}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
            src={image.src}
            crossOrigin={image.crossOrigin ? "anonymous" : undefined}
            alt=""
            draggable={false}
            className="absolute max-w-none select-none"
            style={{width: fit.whole.width, height: fit.whole.height, left: -edge.left * fit.whole.width, top: -edge.top * fit.whole.height}}
        />
    </span>
);

/** On the circle and around the water: ringed in white, grey once it is out. */
export function SeasonMarkArt({animal, size, isOut: out = isOut(animal), ring = 2}: {animal: SeasonAnimal; size: number; isOut?: boolean; ring?: number}) {
    return (
        <span className="grid place-items-center rounded-full bg-canvas-950" style={{width: size + 6, height: size + 6}}>
            <span className={`grid place-items-center rounded-full ${out ? "bg-white/35" : "bg-white"}`} style={{width: size, height: size}}>
                <span className={`grid place-items-center rounded-full ${out ? "bg-[#161E1A]" : "bg-[#252D28]"}`} style={{width: size - 2 * ring, height: size - 2 * ring}}>
                    <SeasonArt animal={animal} size={size - 2 * ring} frame="round" grey={out} />
                </span>
            </span>
        </span>
    );
}
