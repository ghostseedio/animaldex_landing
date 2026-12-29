"use client";

import {useEffect, useState} from "react";
import {SeasonCrown} from "@/components/season/season-signs";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {isOut, type SeasonAnimal} from "@/lib/season";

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

/** How large the animal itself comes out in `width` × `height`. */
export function seasonFit({image, edge}: SeasonDrawing, width: number, height: number) {
    const whole = {width: image.naturalWidth || 1, height: image.naturalHeight || 1};
    const scale = Math.min(width / (whole.width * edge.width), height / (whole.height * edge.height));
    return {
        width: whole.width * edge.width * scale, height: whole.height * edge.height * scale,
        whole: {width: whole.width * scale, height: whole.height * scale}
    };
}

/**
 * An animal as itself, `size` wide at most and a little less high, so that an owl and a crocodile look equally big. It stands on the
 * lower edge; in a row and in a ring (`stands={false}`) it is in the middle. Grey once it is out, unless the picture is about another day.
 */
export default function SeasonArt({animal, size, grey = false, stands = true, crown = 0, className = ""}: {
    animal: Pick<SeasonAnimal, "slug">;
    size: number;
    grey?: boolean;
    stands?: boolean;
    /** The winner's crown stands right above it, however flat the animal is, and a flat one may be wider, so that all look equally big. */
    crown?: number;
    className?: string;
}) {
    const src = arkNamedIconUrl(animal.slug);
    const [drawn, setDrawn] = useState<{src: string; drawing: SeasonDrawing | null} | null>(null);
    const answer = drawn?.src === src ? drawn : null, drawing = kept.get(src) ?? answer?.drawing ?? null;
    useEffect(() => {
        let off = false;
        if (!kept.has(src)) void seasonDrawing(animal.slug).then((found) => !off && setDrawn({src, drawing: found}));
        return () => {
            off = true;
        };
    }, [animal.slug, src]);
    // (The room is the same for every animal and from the first moment, so nothing below it moves.)
    const width = crown ? size * 1.4 : size, height = size * HEIGHT + (crown ? crown + GAP : 0);
    const fit = drawing && seasonFit(drawing, width, size * HEIGHT);
    return (
        <span aria-hidden="true" className={`relative block shrink-0 transition duration-300 motion-reduce:transition-none ${grey ? "opacity-50 grayscale" : ""} ${className}`} style={{width, height}}>
            {/* (It comes together with the animal, or alone where there is no drawing to be had.) */}
            {crown && (fit || answer) ? <span className="absolute" style={{left: (width - crown) / 2, bottom: fit ? fit.height + GAP : 0}}><SeasonCrown size={crown} /></span> : null}
            {drawing && fit ? (
                <span className="absolute block overflow-hidden" style={{left: (width - fit.width) / 2, top: stands ? height - fit.height : (height - fit.height) / 2, width: fit.width, height: fit.height}}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={drawing.image.src}
                        crossOrigin={drawing.image.crossOrigin ? "anonymous" : undefined}
                        alt=""
                        draggable={false}
                        className="absolute max-w-none select-none"
                        style={{width: fit.whole.width, height: fit.whole.height, left: -drawing.edge.left * fit.whole.width, top: -drawing.edge.top * fit.whole.height}}
                    />
                </span>
            ) : null}
        </span>
    );
}

/** One of theirs on the circle: ringed in white, grey once it is out. */
export function SeasonMarkArt({animal, size}: {animal: SeasonAnimal; size: number}) {
    const out = isOut(animal);
    return (
        <span className="grid place-items-center rounded-full bg-canvas-950" style={{width: size + 6, height: size + 6}}>
            <span className={`grid place-items-center rounded-full border-2 ${out ? "border-white/35 bg-[#161E1A]" : "border-white bg-[#252D28]"}`} style={{width: size, height: size}}>
                <SeasonArt animal={animal} size={size * 0.74} grey={out} stands={false} />
            </span>
        </span>
    );
}
