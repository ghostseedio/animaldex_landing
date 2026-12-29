"use client";

import {useEffect, useLayoutEffect, useRef} from "react";
import {SeasonMarkArt} from "@/components/season/season-art";
import {useReducedMotion} from "@/components/season/season-parts";
import {SeasonCrown} from "@/components/season/season-signs";
import {seasonCircle, type SeasonAnimal} from "@/lib/season";

/** Where every dot stands in a circle of radius 1, and how large it is there. Worked out once for each number of animals. */
type Field = {count: number; x: Float32Array; y: Float32Array; away: Float32Array; size: Float32Array};
let lastField: Field | null = null;

function fieldOf(count: number): Field {
    if (lastField?.count === count) return lastField;
    const field = {count, x: new Float32Array(count + 1), y: new Float32Array(count + 1), away: new Float32Array(count + 1), size: new Float32Array(count + 1)};
    for (let place = 1; place <= count; place += 1) {
        // (At a million the smallest dot's own limit, 0.7 of a pixel, plays no part.)
        const dot = seasonCircle.dot(place, count, 1e6);
        field.x[place] = dot.x / 1e6;
        field.y[place] = dot.y / 1e6;
        field.away[place] = Math.hypot(dot.x, dot.y) / 1e6;
        field.size[place] = dot.radius / 1e6;
    }
    lastField = field;
    return field;
}

export type SeasonCircleLook = {entered: number; radius: number; hole: number};
const LIT = "rgba(255,255,255,0.82)", DARK = "rgba(255,255,255,0.13)";

/** The dots of one colour from `from` to `to`, the circle drawn `near` times as large. */
function dots(context: CanvasRenderingContext2D, field: Field, {radius, hole}: SeasonCircleLook, near: number, from: number, to: number, colour: string) {
    const size = radius * near;
    context.beginPath();
    for (let place = from; place <= to; place += 1) {
        const away = field.away[place] * size;
        if (away < hole) continue;
        // (They stand further and further out.)
        if (away > radius + 2) break;
        const r = Math.max(0.7, field.size[place] * size), x = field.x[place] * size, y = field.y[place] * size;
        context.moveTo(x + r, y);
        context.arc(x, y, r, 0, 2 * Math.PI);
    }
    context.fillStyle = colour;
    context.fill();
}

/** Draws the circle as it is with `left` animals in it. */
function paint(canvas: HTMLCanvasElement, look: SeasonCircleLook, left: number) {
    const context = canvas.getContext("2d");
    if (!context) return;
    const box = look.radius * 2 + 12, sharp = Math.min(window.devicePixelRatio || 1, 3);
    const pixels = Math.round(box * sharp);
    if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
    context.setTransform(sharp, 0, 0, sharp, pixels / 2, pixels / 2);
    context.clearRect(-box / 2, -box / 2, box, box);
    const field = fieldOf(look.entered), near = seasonCircle.nearness(left, look.entered, look.radius);
    const lastLit = Math.min(Math.ceil(left), look.entered);
    dots(context, field, look, near, lastLit + 1, look.entered, DARK);
    dots(context, field, look, near, 1, lastLit, LIT);
}

const ease = (part: number) => 0.5 - Math.cos(Math.PI * part) / 2;

/**
 * The closing circle: a white dot for every animal still in, a dark one for every animal that is out, and a crown in the middle, with
 * theirs standing in it. `closes`: when the page opens, it closes from full to where it is now. It moves only while it closes.
 */
export default function SeasonCircle({left, entered, mine, radius = 148, crown = 22, closes = false}: {
    left: number;
    entered: number;
    mine: SeasonAnimal[];
    radius?: number;
    crown?: number;
    closes?: boolean;
}) {
    const canvas = useRef<HTMLCanvasElement | null>(null);
    const marks = useRef<HTMLDivElement | null>(null);
    const shown = useRef<number | null>(null);
    const reduced = useReducedMotion();
    // (In the wide circle there is room to see who they are.)
    const box = radius * 2 + 12, hole = crown * 0.86, size = Math.round((mine.length === 1 ? 46 : 34) * (radius > 200 ? 1.4 : 1));
    const standing = seasonCircle.marks(mine, left, entered, radius, size, hole);

    useLayoutEffect(() => {
        const look = {entered, radius, hole};
        const show = (count: number) => {
            shown.current = count;
            if (canvas.current) paint(canvas.current, look, count);
            // Theirs go in with the light. (The same animals all the way: who has room is worked out for where it ends.)
            const places = new Map(seasonCircle.marks(mine, count, entered, radius, size, hole).map((mark) => [mark.animal.n, mark]));
            for (const mark of Array.from(marks.current?.children ?? []) as HTMLElement[]) {
                const place = places.get(Number(mark.dataset.animal));
                if (place) mark.style.transform = `translate(-50%, -50%) translate(${place.x}px, ${place.y}px)`;
            }
        };
        const from = shown.current ?? (closes ? entered : left);
        if (reduced || from === left) {
            show(left);
            return;
        }
        const isFirst = shown.current === null;
        show(from);
        const began = performance.now() + (isFirst ? 350 : 0), lasts = isFirst ? 1300 : 600;
        let frame = window.requestAnimationFrame(function step(now) {
            const part = Math.min(Math.max((now - began) / lasts, 0), 1);
            show(part < 1 ? from + (left - from) * ease(part) : left);
            if (part < 1) frame = window.requestAnimationFrame(step);
        });
        return () => window.cancelAnimationFrame(frame);
        // `mine` is new with every answer: who stands there is what counts.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [left, entered, radius, hole, size, closes, reduced, mine.map((animal) => `${animal.n}:${animal.place ?? ""}`).join()]);

    // Moved to a screen with other pixels, or the page zoomed: as sharp there.
    useEffect(() => {
        const again = () => canvas.current && shown.current !== null && paint(canvas.current, {entered, radius, hole}, shown.current);
        window.addEventListener("resize", again);
        return () => window.removeEventListener("resize", again);
    }, [entered, radius, hole]);

    return (
        <div aria-hidden="true" className="relative shrink-0" dir="ltr" style={{width: box, height: box}} data-testid="season-circle">
            <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
            <span className="absolute inset-0 grid place-items-center"><SeasonCrown size={crown} /></span>
            <div ref={marks}>
                {standing.map(({animal, x, y}) => (
                    <span key={animal.n} data-animal={animal.n} className="absolute left-1/2 top-1/2 block" style={{transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`}}>
                        <SeasonMarkArt animal={animal} size={size} />
                    </span>
                ))}
            </div>
        </div>
    );
}
