"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
import {HABITAT_LABEL_FONT_SIZE, HABITAT_LABEL_HEIGHT, HABITAT_NUMBER_SIZE, HABITAT_VIEW_HEIGHT, HABITAT_VIEW_WIDTH} from "@/lib/habitat-map-geometry";
import {fillLocationsWords} from "@/lib/page-locations-words";
import {speciesImagePath} from "@/lib/species-image-path";

const PIN_RADIUS = 13;

export type HabitatPin = {slug: string; name: string; x: number; y: number; art?: string; tier?: string};
export type HabitatZone = {
    name: string;
    habitat: string;
    /** "12 animals mapped here". */
    count: string;
    /** The zone's outline as an SVG path. */
    area: string;
    label: [x: number, y: number, width: number];
    /** Where the zone's number stands on a phone, in place of its name. */
    number: [x: number, y: number];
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
    /** Coastlines as SVG paths: the mainland, then its islands. */
    land: string[];
    zones: HabitatZone[];
};

const ZONE_TONES = ["#21C05E", "#38bdf8", "#f59e0b", "#a78bfa", "#fb7185", "#2dd4bf"];

/** The grid behind the coast: eight columns and five rows, in one path. */
const GRID = [
    ...Array.from({length: 9}, (_, index) => `M${(HABITAT_VIEW_WIDTH / 8) * index} 0V${HABITAT_VIEW_HEIGHT}`),
    ...Array.from({length: 6}, (_, index) => `M0 ${(HABITAT_VIEW_HEIGHT / 5) * index}H${HABITAT_VIEW_WIDTH}`)
].join("");

/** Everything the pins and zones share. Each pin stands at 0,0 of its own group, so one clip circle serves them all. */
const STYLE = `
#habitat-map .habitat-zone > path { fill-opacity: .2; stroke-opacity: .75; stroke-width: 2; stroke-dasharray: 9 6; transition: fill-opacity 200ms ease, stroke-opacity 200ms ease; }
#habitat-map .habitat-zone:hover > path { fill-opacity: .42; stroke-opacity: 1; }
#habitat-map .habitat-zone g > g { transition: transform 160ms ease; transform-origin: center; transform-box: fill-box; }
#habitat-map .habitat-zone g > g:hover { transform: scale(1.18); }
#habitat-map .habitat-zone circle { fill: #05100a; fill-opacity: .85; stroke-width: 2.5; }
#habitat-map .habitat-zone image { clip-path: url(#habitat-pin); }
#habitat-map .habitat-numbers { display: none; }
@media (max-width: 767px) { #habitat-map .habitat-names { display: none; } #habitat-map .habitat-numbers { display: inline; } }
@media (prefers-reduced-motion: reduce) { #habitat-map .habitat-zone > path, #habitat-map .habitat-zone g > g { transition: none; } }
`;

/** The animals of a zone: chips with a small picture. Their look is said once, on the list: a map has up to seventy. */
const PINS = [
    "mt-3 flex flex-wrap gap-2 text-sm font-semibold text-ink-100",
    "[&_a:hover]:bg-white/[0.14] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:gap-2 [&_a]:rounded-tag [&_a]:bg-white/[0.08] [&_a]:px-2.5 [&_img]:h-7 [&_img]:w-7 [&_img]:object-contain"
].join(" ");

/** The drawn habitat map: zones with their animals, and under it a fold-out for each zone with a link for every animal. */
export default function HabitatMapDrawing({title, description, footnote, summary, zoneLabel, tierTitle, land, zones}: HabitatMapDrawingProps) {
    const toned = zones.map((zone, index) => ({...zone, tone: ZONE_TONES[index % ZONE_TONES.length]}));

    return (
        <section id="habitat-map" className="scroll-mt-24">
            <style dangerouslySetInnerHTML={{__html: STYLE}} />
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>

            <div className="mt-5">
                <svg viewBox={`0 0 ${HABITAT_VIEW_WIDTH} ${HABITAT_VIEW_HEIGHT}`} className="h-auto w-full rounded-control" role="img" aria-label={summary}>
                    <defs>
                        <linearGradient id="habitat-sea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#0b1a24" />
                            <stop offset="100%" stopColor="#071219" />
                        </linearGradient>
                        <linearGradient id="habitat-land" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#1d2a20" />
                            <stop offset="100%" stopColor="#141d17" />
                        </linearGradient>
                        <clipPath id="habitat-pin"><circle r={PIN_RADIUS} /></clipPath>
                    </defs>
                    <rect width={HABITAT_VIEW_WIDTH} height={HABITAT_VIEW_HEIGHT} fill="url(#habitat-sea)" />
                    <path d={GRID} stroke="#fff" strokeOpacity="0.015" />
                    <g fill="url(#habitat-land)" stroke="#3f6b4d" strokeWidth="1.5">
                        {land.map((outline, index) => <path key={index} d={outline} />)}
                    </g>

                    {toned.map((zone, index) => (
                        <g key={index} className="habitat-zone" fill={zone.tone} stroke={zone.tone}>
                            <path d={zone.area} />
                            {zone.pins.map((pin) => (
                                <g key={pin.slug} transform={`translate(${pin.x} ${pin.y})`}>
                                    <g>
                                        <circle r={PIN_RADIUS + 1.5} />
                                        <image href={pin.art ?? speciesImagePath(pin.slug)} x={-PIN_RADIUS} y={-PIN_RADIUS} width={PIN_RADIUS * 2} height={PIN_RADIUS * 2} />
                                        <title>{pin.tier ? fillLocationsWords(tierTitle, {name: pin.name, tier: pin.tier, zone: zone.name}) : `${pin.name}, ${zone.name}`}</title>
                                    </g>
                                </g>
                            ))}
                        </g>
                    ))}

                    {/* Labels are drawn last, on a solid chip: with this many pins a plain text label disappears into the artwork behind it. */}
                    <g className="habitat-names" pointerEvents="none">
                        {toned.map(({name, label: [x, y, width], tone}, index) => (
                            <g key={index} fill={tone}>
                                <rect x={x - width / 2} y={y - HABITAT_LABEL_HEIGHT / 2} width={width} height={HABITAT_LABEL_HEIGHT} rx={HABITAT_LABEL_HEIGHT / 2} fill="#05100a" fillOpacity="0.92" stroke={tone} strokeOpacity="0.5" />
                                <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="font-display" fontSize={HABITAT_LABEL_FONT_SIZE} fontWeight="700" letterSpacing="0.3">{name}</text>
                            </g>
                        ))}
                    </g>
                    <g className="habitat-numbers" pointerEvents="none" fill="#07100B" fontSize="40" fontWeight="700" textAnchor="middle">
                        {toned.map(({number: [x, y], tone}, index) => (
                            <g key={index}>
                                <circle cx={x} cy={y} r={HABITAT_NUMBER_SIZE / 2 - 2} fill={tone} stroke="#05100a" strokeWidth="4" />
                                <text x={x} y={y} dominantBaseline="central">{index + 1}</text>
                            </g>
                        ))}
                    </g>
                </svg>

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
