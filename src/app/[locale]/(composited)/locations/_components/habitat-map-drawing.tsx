"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import type {CSSProperties} from "react";
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
import {
    HABITAT_DOT_RADIUS,
    HABITAT_LABEL_FONT_SIZE,
    HABITAT_LABEL_HEIGHT,
    HABITAT_NUMBER_SIZE,
    HABITAT_PHONE_DOT_RADIUS,
    HABITAT_VIEW_HEIGHT,
    HABITAT_VIEW_WIDTH,
    type HabitatPoint
} from "@/lib/habitat-map-geometry";
import {mapAnimalPicture} from "@/lib/animal-map-paths";
import {fillLocationsWords} from "@/lib/page-locations-words";
import {speciesImagePath} from "@/lib/species-image-path";

const PIN_EDGE = 2.5;

/** An animal of a zone; without a place (`at`) it stands only in the list. `picture` is the name of its small picture on the map, where that is not its slug. */
export type HabitatPin = {slug: string; name: string; at?: HabitatPoint; picture?: string; art?: string; tier?: string};
export type HabitatZone = {
    name: string;
    habitat: string;
    /** "12 animals mapped here". */
    count: string;
    /** The zone's outline as an SVG path. */
    area: string;
    label: [x: number, y: number, width: number];
    /** Where the zone's number stands on a phone, in place of its name. */
    number: HabitatPoint;
    /** From a zone that stands beside its place to that place. */
    line?: [from: HabitatPoint, to: HabitatPoint];
    pins: HabitatPin[];
};

type HabitatMapDrawingProps = {
    title: string;
    description: string;
    footnote: string;
    /** The picture in words, for people who cannot see it. */
    summary: string;
    zoneLabel: string;
    /** A pin's tooltip while battle tiers are shown. */
    tierTitle: string;
    /** How wide the picture is (it is 620 high), and an animal in it on a computer and on a phone. */
    width: number;
    pinSizes: [computer: number, phone: number];
    /** Coastlines as SVG paths: the mainland, then its islands. */
    land: string[];
    /** Land far away from the rest, in a frame of its own. */
    inset?: {frame: [x: number, y: number, width: number, height: number]; land: string[]};
    zones: HabitatZone[];
};

const ZONE_TONES = ["#21C05E", "#38bdf8", "#f59e0b", "#a78bfa", "#fb7185", "#2dd4bf", "#a3e635", "#f0abfc", "#cbd5e1"];

/** The grid behind the coast: eight columns and five rows, in one path. */
const GRID = [
    ...Array.from({length: 9}, (_, index) => `M${(HABITAT_VIEW_WIDTH / 8) * index} 0V${HABITAT_VIEW_HEIGHT}`),
    ...Array.from({length: 6}, (_, index) => `M0 ${(HABITAT_VIEW_HEIGHT / 5) * index}H${HABITAT_VIEW_WIDTH}`)
].join("");

/**
 * Everything the pins and zones share. Each pin stands at 0,0 of its own group, so one clip circle serves them all.
 * A phone shows only the picture, without the sea beside it, and the pins larger.
 */
const STYLE = `
#habitat-map .habitat-frame { aspect-ratio: ${HABITAT_VIEW_WIDTH} / ${HABITAT_VIEW_HEIGHT}; }
#habitat-map .habitat-lines { stroke-width: 2; }
#habitat-map .habitat-lines path + path { stroke-width: ${HABITAT_DOT_RADIUS * 2}; }
#habitat-map .habitat-zone > path { fill-opacity: .2; stroke-opacity: .75; stroke-width: 2; stroke-dasharray: 9 6; transition: fill-opacity 200ms ease, stroke-opacity 200ms ease; }
#habitat-map .habitat-zone:hover > path { fill-opacity: .42; stroke-opacity: 1; }
#habitat-map .habitat-zone g > g { --size: 1; transform: scale(var(--size)); transition: transform 160ms ease; transform-origin: center; transform-box: fill-box; }
#habitat-map .habitat-zone g > g:hover { transform: scale(calc(var(--size) * 1.18)); }
#habitat-map .habitat-zone circle { fill: #05100a; fill-opacity: .85; stroke-width: ${PIN_EDGE}; }
#habitat-map .habitat-zone image { clip-path: url(#habitat-pin); }
#habitat-map .habitat-numbers { display: none; }
@media (max-width: 767px) {
  #habitat-map .habitat-frame { aspect-ratio: var(--map-width) / ${HABITAT_VIEW_HEIGHT}; }
  #habitat-map .habitat-zone g > g { --size: var(--phone-pin); }
  #habitat-map .habitat-lines { stroke-width: 4; }
  #habitat-map .habitat-lines path + path { stroke-width: ${HABITAT_PHONE_DOT_RADIUS * 2}; }
  #habitat-map .habitat-names { display: none; }
  #habitat-map .habitat-numbers { display: inline; }
}
@media (prefers-reduced-motion: reduce) { #habitat-map .habitat-zone > path, #habitat-map .habitat-zone g > g { transition: none; } }
`;

/** The animals of a zone: chips with a small picture. Their look is said once, on the list: a map has up to seventy. */
const PINS = [
    "mt-3 flex flex-wrap gap-2 text-sm font-semibold text-ink-100",
    "[&_a:hover]:bg-white/[0.14] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:gap-2 [&_a]:rounded-tag [&_a]:bg-white/[0.08] [&_a]:px-2.5 [&_img]:h-7 [&_img]:w-7 [&_img]:object-contain"
].join(" ");

/** The drawn habitat map: zones with their animals, and under it a fold-out for each zone with a link for every animal. */
export default function HabitatMapDrawing({title, description, footnote, summary, zoneLabel, tierTitle, width, pinSizes, land, inset, zones}: HabitatMapDrawingProps) {
    const toned = zones.map((zone, index) => ({...zone, tone: ZONE_TONES[index % ZONE_TONES.length]}));
    const pinRadius = (pinSizes[0] - PIN_EDGE) / 2;
    const pictureRadius = pinRadius - PIN_EDGE / 2;
    /** The pictures are cut to the animal: a little smaller than the circle, so that nose and tail stay inside. */
    const pictureSize = Math.round(pictureRadius * 18) / 10;
    /** On a phone the whole width of the picture is shown, so a narrow one needs smaller numbers. */
    const numberScale = width / HABITAT_VIEW_WIDTH;

    return (
        <section id="habitat-map" className="scroll-mt-24">
            <style dangerouslySetInnerHTML={{__html: STYLE}} />
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>

            <div className="mt-5">
                <div className="habitat-frame relative overflow-hidden rounded-control bg-[#091720]" style={{"--map-width": width, "--phone-pin": pinSizes[1] / pinSizes[0]} as CSSProperties}>
                    <svg viewBox={`0 0 ${width} ${HABITAT_VIEW_HEIGHT}`} className="absolute inset-0 h-full w-full" role="img" aria-label={summary}>
                        <defs>
                            <linearGradient id="habitat-sea" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#0b1a24" />
                                <stop offset="100%" stopColor="#071219" />
                            </linearGradient>
                            <linearGradient id="habitat-land" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor="#1d2a20" />
                                <stop offset="100%" stopColor="#141d17" />
                            </linearGradient>
                            <clipPath id="habitat-pin"><circle r={pictureRadius} /></clipPath>
                        </defs>
                        <g transform={`translate(${(width - HABITAT_VIEW_WIDTH) / 2} 0)`}>
                            <rect width={HABITAT_VIEW_WIDTH} height={HABITAT_VIEW_HEIGHT} fill="url(#habitat-sea)" />
                            <path d={GRID} stroke="#fff" strokeOpacity="0.015" />
                        </g>
                        {inset ? <rect x={inset.frame[0]} y={inset.frame[1]} width={inset.frame[2]} height={inset.frame[3]} fill="#0b1a24" stroke="#fff" strokeOpacity="0.25" /> : null}
                        <g fill="url(#habitat-land)" stroke="#3f6b4d" strokeWidth="1.5">
                            {[...land, ...(inset?.land ?? [])].map((outline, index) => <path key={index} d={outline} />)}
                        </g>
                        <g className="habitat-lines" strokeLinecap="round">
                            {toned.map(({line, tone}, index) => line ? (
                                <g key={index} stroke={tone}>
                                    <path d={`M${line[0].join(" ")}L${line[1].join(" ")}`} />
                                    <path d={`M${line[1].join(" ")}h.01`} />
                                </g>
                            ) : null)}
                        </g>

                        {toned.map((zone, index) => (
                            <g key={index} className="habitat-zone" fill={zone.tone} stroke={zone.tone}>
                                <path d={zone.area} />
                                {zone.pins.map((pin) => pin.at ? (
                                    <g key={pin.slug} transform={`translate(${pin.at.join(" ")})`}>
                                        <g>
                                            <circle r={pinRadius} />
                                            <image href={mapAnimalPicture(pin.picture ?? pin.slug)} x={-pictureSize / 2} y={-pictureSize / 2} width={pictureSize} height={pictureSize} />
                                            <title>{pin.tier ? fillLocationsWords(tierTitle, {name: pin.name, tier: pin.tier, zone: zone.name}) : `${pin.name}, ${zone.name}`}</title>
                                        </g>
                                    </g>
                                ) : null)}
                            </g>
                        ))}

                        {/* Labels are drawn last, on a solid chip: with this many pins a plain text label disappears into the artwork behind it. */}
                        <g className="habitat-names" pointerEvents="none">
                            {toned.map(({name, label: [x, y, chipWidth], tone}, index) => (
                                <g key={index} fill={tone}>
                                    <rect x={x - chipWidth / 2} y={y - HABITAT_LABEL_HEIGHT / 2} width={chipWidth} height={HABITAT_LABEL_HEIGHT} rx={HABITAT_LABEL_HEIGHT / 2} fill="#05100a" fillOpacity="0.92" stroke={tone} strokeOpacity="0.5" />
                                    <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="font-display" fontSize={HABITAT_LABEL_FONT_SIZE} fontWeight="700" letterSpacing="0.3">{name}</text>
                                </g>
                            ))}
                        </g>
                        <g className="habitat-numbers" pointerEvents="none" fill="#07100B" fontSize={40 * numberScale} fontWeight="700" textAnchor="middle">
                            {toned.map(({number: [x, y], tone}, index) => (
                                <g key={index}>
                                    <circle cx={x} cy={y} r={(HABITAT_NUMBER_SIZE / 2 - 2) * numberScale} fill={tone} stroke="#05100a" strokeWidth={4 * numberScale} />
                                    <text x={x} y={y} dominantBaseline="central">{index + 1}</text>
                                </g>
                            ))}
                        </g>
                    </svg>
                </div>

                <div className="mt-3 border-t border-white/10">
                    {toned.map((zone, index) => (
                        <details key={index} className="fold">
                            <summary>
                                <span className="grid h-[24px] w-[24px] shrink-0 place-items-center rounded-full text-[14px] font-bold text-[#07100B] md:h-[12px] md:w-[12px]" style={{background: zone.tone}} aria-hidden="true"><span className="md:hidden">{index + 1}</span></span>
                                <h3 className="flex-1">{zone.name} <span className="block text-[0.9375rem] font-medium leading-5 text-ink-300">{zone.count}</span></h3>
                            </summary>
                            <div className="!max-w-none">
                                <p>{zoneLabel}: {zone.habitat}</p>
                                <ul className={PINS}>
                                    {zone.pins.map((pin) => (
                                        <li key={pin.slug}>
                                            <Link href={`/animals/${pin.slug}`}>
                                                <img src={pin.art ?? speciesImagePath(pin.slug)} alt="" width={28} height={28} loading="lazy" decoding="async" />
                                                {pin.name}{" "}
                                                {pin.tier ? <TierBadge tier={pin.tier} size="sm" /> : null}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </details>
                    ))}
                </div>
            </div>

            <p className="label-sm mt-3 max-w-[44rem]">{footnote}</p>
        </section>
    );
}
