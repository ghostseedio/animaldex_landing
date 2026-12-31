"use client";

import {useEffect, useRef, type CSSProperties, type ReactNode} from "react";
import {useReducedMotion} from "@/components/season/season-parts";
import {eased, islandCamera, islandLies, poolCamera, poolLies, readDots, SEA, SEA_DEEP, WEEK_AREAS, WEEK_PICTURES, whole, type WeekView} from "@/components/ark-week/picture";
import {weekGround, WeekPainter} from "@/components/ark-week/painter";
import {useDrawing} from "@/components/ark-week/week-parts";

const PAD = 16;
export const POOL_GREEN = "#0c1a12";
export const POOL_AT = {x: 0.5, y: 0.5};
/** The pool's picture ends softly where the words begin: under it on a phone, left of it where there is room. */
export const SOFT = "[mask-image:linear-gradient(to_top,transparent,#000_30%)] lg:[mask-image:linear-gradient(to_right,transparent,#000_40%)]";

/** (React knows the attribute, its types do not.) */
const FETCH_FIRST = {fetchPriority: "high"} as const;

/** The picture itself, for the page as it is delivered; the canvas over it comes with the script. */
export function WeekPicture({view, alt, isFirst = false, style}: {view: WeekView; alt: string; isFirst?: boolean; style?: CSSProperties}) {
    const {src, width, height} = WEEK_PICTURES[view];
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            // (Whether it may wait stands before its address, or the browser asks for it at once.)
            loading={isFirst ? "eager" : "lazy"}
            decoding="async"
            src={src}
            alt={alt}
            width={width}
            height={height}
            {...(isFirst ? FETCH_FIRST : {})}
            draggable={false}
            className="absolute select-none"
            style={{...whole(view), ...style}}
        />
    );
}

/** The sea goes on to the left and right of the picture, as far as the stage does. */
export const WeekSea = () => <div aria-hidden="true" className="absolute left-[-100vw] right-[-100vw]" style={{top: "var(--y)", height: `calc(${WEEK_PICTURES.island.height} * var(--u))`, background: SEA}} />;

/** Under the island the picture's sea runs out into the stage's own, so that nobody sees where the picture ends. */
const SEA_END = 0.87;
const WeekSeaEnds = () => (
    <div
        aria-hidden="true"
        className="absolute left-[-100vw] right-[-100vw]"
        style={{
            top: `calc(var(--y) + ${WEEK_PICTURES.island.height * SEA_END} * var(--u))`,
            height: `calc(${WEEK_PICTURES.island.height * (1 - SEA_END)} * var(--u) + 1px)`,
            background: `linear-gradient(to bottom, transparent, ${SEA_DEEP})`
        }}
    />
);

/**
 * Both islands with a dot for everybody still in, or the last pool, from above and as wide as the page. `room`: the part of the stage in which
 * all of it has to be seen; the words stand in the rest. On opening, the water falls from full to where it is today.
 */
export default function WeekStage({view, room, dots = null, dry, alt, className = "", children, overPicture}: {
    view: WeekView;
    room: string;
    dots?: string | null;
    dry: number;
    alt: string;
    className?: string;
    children: ReactNode;
    /** What lies on the picture and moves with it (`on`). */
    overPicture?: ReactNode;
}) {
    const stage = useRef<HTMLDivElement | null>(null), box = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null);
    const painter = useRef<WeekPainter | null>(null), shown = useRef(0);
    const spots = useRef(new Float32Array(0));
    const reduced = useReducedMotion(), isIsland = view === "island";

    const draw = useDrawing(stage, () => {
        if (!stage.current || !box.current || !canvas.current) return;
        painter.current ??= new WeekPainter(canvas.current, view);
        const outer = stage.current.getBoundingClientRect(), inner = box.current.getBoundingClientRect(), {width, height} = inner;
        // (The island's canvas is as wide as the stage: there are animals in the sea, too. The pool's is as wide as its picture.)
        const camera = isIsland
            ? islandCamera(WEEK_AREAS.both, PAD, {left: inner.left - outer.left, top: inner.top - outer.top, width, height})
            : poolCamera(POOL_AT, {left: 0, top: 0, width, height});
        painter.current.paint({camera, dry: shown.current, dots: spots.current});
    });

    useEffect(() => {
        spots.current = readDots(dots);
        draw();
    }, [dots, draw]);

    useEffect(() => {
        let frame = 0, off = false;
        void weekGround(view).then((ground) => {
            if (off || !ground || !painter.current) return;
            painter.current.ground = ground;
            const from = shown.current, begins = performance.now() + (from === 0 ? 450 : 0), takes = reduced ? 1 : 1300;
            const step = (now: number) => {
                const way = Math.min(Math.max((now - begins) / takes, 0), 1);
                shown.current = from + (dry - from) * eased(way);
                draw();
                if (way < 1) frame = requestAnimationFrame(step);
            };
            frame = requestAnimationFrame(step);
        });
        return () => {
            off = true;
            cancelAnimationFrame(frame);
        };
    }, [draw, dry, reduced, view]);

    const lies = isIsland ? islandLies(WEEK_AREAS.both, PAD) : poolLies(POOL_AT);
    const water = <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
    return (
        <div ref={stage} className={`theme-dark relative isolate overflow-hidden ${className}`} style={{background: isIsland ? SEA_DEEP : POOL_GREEN}}>
            <div className={`absolute [container-type:size] ${room} ${isIsland ? "" : `overflow-hidden ${SOFT}`}`} ref={box}>
                <div className="absolute inset-0" style={lies}>
                    {isIsland ? <WeekSea /> : null}
                    <WeekPicture view={view} alt={alt} isFirst />
                    {isIsland ? <WeekSeaEnds /> : null}
                </div>
                {isIsland ? null : water}
            </div>
            {isIsland ? water : null}
            {overPicture ? <div className={`pointer-events-none absolute [container-type:size] ${room}`}><div className="absolute inset-0" style={lies}>{overPicture}</div></div> : null}
            {children}
        </div>
    );
}
