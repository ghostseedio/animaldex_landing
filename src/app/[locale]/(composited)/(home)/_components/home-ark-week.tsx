"use client";

import {useEffect, useRef, useState} from "react";
import {weekGround, WeekPainter} from "@/components/ark-week/painter";
import {EXAMPLE_DOTS, EXAMPLE_HOURS, EXAMPLE_MONDAY, exampleDotsAt, exampleWeekAt, readExample, type ExampleDots, type WeekDay} from "@/components/ark-week/example";
import {
    cameraTowards, eased, islandCamera, islandLies, part, poolCamera, poolDry, poolLies, SEA_DEEP, WEEK_AREAS, WEEK_PICTURES, type WeekCamera
} from "@/components/ark-week/picture";
import {useDrawing, WeekBar, WeekNumber, WeekRing, type WeekMark} from "@/components/ark-week/week-parts";
import {POOL_AT, POOL_GREEN, SOFT, WeekPicture, WeekSea} from "@/components/ark-week/week-stage";
import WeekStills from "@/components/ark-week/week-stills";

/**
 * "One is left standing": a week on the Ark as the reader scrolls. Every dot is an animal; the water falls, fewer and fewer are left, the last
 * ten stand at one pool, and one gets the crown. An example with made-up numbers, and it says so.
 *
 * What it says is in the page as a list of eight days, for whoever listens to the page or reads its code. That list is there to see, with a
 * picture each, and nothing moves: with reduced motion, without scripts, and where the words would cover the picture (very large words, a
 * phone held sideways).
 */

/** Along the way from 0 to 1: when the pool has taken the island's place, and between which two points the ten go one by one. */
const POOL = 0.72;
const GOES = [0.79, 0.95] as const;
const PAD = 16;
const HOUR = 3_600_000;
const TIMES = {startsAt: EXAMPLE_MONDAY, finalAt: EXAMPLE_MONDAY + EXAMPLE_HOURS * HOUR, endsAt: EXAMPLE_MONDAY + (EXAMPLE_HOURS + 3) * HOUR};
/** Below 1,024 pixels the words stand under the picture: this much of the height is theirs at most. */
const FOR_WORDS = 0.68;
/** Where all of the island has to be seen: beside the words, above them on a phone (they need 21rem there). */
const ROOM = "inset-x-0 top-0 h-[max(45%,calc(100%-21rem))] lg:inset-y-0 lg:left-[36%] lg:right-0 lg:h-auto";

function momentAt(way: number) {
    const hour = EXAMPLE_HOURS * part(0, POOL, way), isPool = way >= POOL, gone = part(GOES[0], GOES[1], way);
    const left = isPool ? 10 - Math.floor(gone * 9 + 1e-6) : exampleWeekAt(hour).left;
    return {left, now: isPool ? TIMES.finalAt + gone * 3 * HOUR : TIMES.startsAt + hour * HOUR, step: left === 1 ? 7 : isPool ? 6 : Math.min(Math.floor(hour / 24), 5)};
}

export default function HomeArkWeek({days, ten, template, example, language}: {
    days: readonly WeekDay[];
    ten: readonly WeekMark[];
    /** "{n} left" */
    template: string;
    /** "An example week" */
    example: string;
    language: string;
}) {
    const track = useRef<HTMLDivElement | null>(null), stage = useRef<HTMLDivElement | null>(null), room = useRef<HTMLDivElement | null>(null);
    const map = useRef<HTMLDivElement | null>(null), pool = useRef<HTMLDivElement | null>(null);
    const islandCanvas = useRef<HTMLCanvasElement | null>(null), poolCanvas = useRef<HTMLCanvasElement | null>(null);
    const painters = useRef<{island: WeekPainter; pool: WeekPainter} | null>(null);
    const animals = useRef<{all: ExampleDots; spots: Float32Array} | null>(null);
    const words = useRef<HTMLDivElement | null>(null);
    const [way, setWay] = useState(0);
    const [isCalm, setCalm] = useState(false);
    const [isTight, setTight] = useState(false);
    const isStill = isCalm || isTight;

    useEffect(() => {
        const query = window.matchMedia("(prefers-reduced-motion: reduce)"), look = () => setCalm(query.matches);
        look();
        query.addEventListener("change", look);
        // (Only a new width asks again: a phone's own bar changes the height with every scroll. While the week is hidden, its last height counts.)
        let width = 0, need = 0;
        const measure = () => {
            if (window.innerWidth === width) return;
            width = window.innerWidth;
            need = words.current?.offsetHeight || need;
            setTight(need > (window.innerHeight - 64) * (width < 1024 ? FOR_WORDS : 1));
        };
        measure();
        window.addEventListener("resize", measure);
        return () => {
            query.removeEventListener("change", look);
            window.removeEventListener("resize", measure);
        };
    }, []);

    const draw = useDrawing(stage, () => {
        if (!track.current || !stage.current || !room.current || !map.current || !pool.current || !painters.current) return;
        const box = track.current.getBoundingClientRect(), outer = stage.current.getBoundingClientRect(), inner = room.current.getBoundingClientRect();
        // (Nothing to draw while it is far off, or not there at all.)
        if (outer.width === 0 || box.bottom < -200 || box.top > window.innerHeight + 200) return;
        const at = Math.min(Math.max(-(box.top - 64) / Math.max(box.height - outer.height, 1), 0), 1);
        const lies = {left: inner.left - outer.left, top: inner.top - outer.top, width: inner.width, height: inner.height};

        const from = islandCamera(WEEK_AREAS.wild, PAD, lies), middle = {x: lies.left + lies.width / 2, y: lies.top + lies.height / 2};
        const camera: WeekCamera = cameraTowards(from, WEEK_PICTURES.island.water, middle, 2.1, eased(part(0.12, POOL + 0.05, at)));
        // The picture goes with the camera: from where the style sheet has put it (`from`) to where it is now.
        const grows = camera.scale / from.scale;
        map.current.style.transform = `translate(${camera.x - from.x * grows - lies.left * (1 - grows)}px, ${camera.y - from.y * grows - lies.top * (1 - grows)}px) scale(${grows})`;
        const isIsland = at < POOL + 0.06, isPool = at > POOL - 0.03, hour = EXAMPLE_HOURS * part(0, POOL, at);
        pool.current.style.opacity = String(part(POOL - 0.02, POOL + 0.05, at));
        pool.current.style.visibility = isPool ? "visible" : "hidden";
        if (isIsland) {
            const {all, spots} = animals.current ?? {};
            painters.current.island.paint({camera, dry: exampleWeekAt(hour).dry, dots: spots, count: all && spots ? exampleDotsAt(all, hour, spots) : 0});
        }
        if (isPool) painters.current.pool.paint({camera: poolCamera(POOL_AT, {...lies, left: 0, top: 0}), dry: poolDry(10 - 9 * part(GOES[0], GOES[1], at))});
        // (A thousand steps are as fine as anybody can see in the words.)
        setWay(Math.round(at * 1000) / 1000);
    });

    useEffect(() => {
        if (isStill || !islandCanvas.current || !poolCanvas.current) return undefined;
        const island = new WeekPainter(islandCanvas.current, "island"), last = new WeekPainter(poolCanvas.current, "pool");
        painters.current = {island, pool: last};
        window.addEventListener("scroll", draw, {passive: true});
        window.addEventListener("resize", draw);
        draw();
        // What moves is fetched when the reader comes near.
        let off = false;
        const near = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            near.disconnect();
            void fetch(EXAMPLE_DOTS).then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(String(answer.status))))).then((bytes) => {
                if (off) return;
                const all = readExample(bytes);
                animals.current = {all, spots: new Float32Array(all.count * 2)};
                draw();
            }).catch(() => undefined);
            void Promise.all([weekGround("island"), weekGround("pool")]).then((grounds) => {
                [island.ground, last.ground] = grounds;
                if (!off) draw();
            });
        }, {rootMargin: "100% 0px"});
        if (track.current) near.observe(track.current);
        return () => {
            off = true;
            near.disconnect();
            window.removeEventListener("scroll", draw);
            window.removeEventListener("resize", draw);
        };
    }, [draw, isStill]);

    const {left, now, step} = momentAt(way);
    return (
        <>
            <div ref={track} aria-hidden="true" className={`h-[440vh] motion-reduce:hidden [@media(scripting:none)]:hidden ${isStill ? "hidden" : "relative"}`} data-week="">
                <div ref={stage} className="theme-dark sticky top-16 isolate h-[calc(100svh-4rem)] w-full overflow-hidden" style={{background: SEA_DEEP}}>
                    <div ref={room} className={`absolute [container-type:size] ${ROOM}`}>
                        <div ref={map} className="absolute inset-0 origin-top-left will-change-transform" style={islandLies(WEEK_AREAS.wild, PAD)}>
                            <WeekSea />
                            <WeekPicture view="island" alt="" />
                        </div>
                    </div>
                    <canvas ref={islandCanvas} className="pointer-events-none absolute inset-0 h-full w-full" />
                    <div ref={pool} className="invisible absolute inset-0 opacity-0" style={{background: POOL_GREEN}}>
                        <div className={`absolute overflow-hidden [container-type:size] ${ROOM} ${SOFT}`}>
                            <div className="absolute inset-0" style={poolLies(POOL_AT)}><WeekPicture view="pool" alt="" /></div>
                            <canvas ref={poolCanvas} className="absolute inset-0 h-full w-full" />
                        </div>
                        <div className={`absolute [container-type:size] ${ROOM}`}>
                            <div className="absolute inset-0" style={poolLies(POOL_AT)}><WeekRing ten={ten} left={left} language={language} /></div>
                        </div>
                    </div>
                    <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(3,16,28,0.94)_17rem,rgba(3,16,28,0)_27rem)] lg:bg-[linear-gradient(to_right,rgba(3,16,28,0.92)_18%,rgba(3,16,28,0)_54%)]" />
                    <div className="absolute inset-0 mx-auto flex w-full max-w-[88rem] flex-col justify-end px-4 md:px-8">
                        <div ref={words} className="flex w-full max-w-[30rem] flex-col gap-3 pb-24 md:pb-12 lg:max-w-[26rem]">
                            <p><span className="chip !bg-[#07100B]/75 !text-white">{example}</span></p>
                            <p className="font-display text-2xl font-bold leading-8 text-white">{days[step].day}</p>
                            <WeekNumber number={left} template={template} language={language} />
                            {/* (All eight in one place: it is as high as the longest of them, and nothing moves when they change.) */}
                            <div className="grid text-lg leading-7 text-white/90 md:text-xl md:leading-8">
                                {days.map(({line}, index) => <p key={index} className={`transition-opacity duration-300 [grid-area:1/1] [text-wrap:balance] ${index === step ? "opacity-100" : "opacity-0"}`}>{line}</p>)}
                            </div>
                            <div className="mt-2"><WeekBar times={TIMES} now={now} language={language} /></div>
                        </div>
                    </div>
                </div>
            </div>
            <div className="mx-auto w-full max-w-[88rem]">
                <div className={isStill ? undefined : "sr-only motion-reduce:not-sr-only [@media(scripting:none)]:not-sr-only"}>
                    <p className="chip mb-4 ml-4 md:ml-8">{example}</p>
                    <WeekStills days={days} isHidden={!isStill} />
                </div>
            </div>
        </>
    );
}
