"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
import {HABITAT_LABEL_FONT_SIZE, HABITAT_LABEL_HEIGHT, HABITAT_VIEW_HEIGHT, HABITAT_VIEW_WIDTH} from "@/lib/habitat-map-geometry";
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

const ZONE_TONES = [
    {fill: "#21C05E", text: "text-primary-200", dot: "bg-primary-400"},
    {fill: "#38bdf8", text: "text-sky-200", dot: "bg-sky-400"},
    {fill: "#f59e0b", text: "text-amber-200", dot: "bg-amber-400"},
    {fill: "#a78bfa", text: "text-violet-200", dot: "bg-violet-400"},
    {fill: "#f43f5e", text: "text-rose-200", dot: "bg-rose-400"},
    {fill: "#2dd4bf", text: "text-teal-200", dot: "bg-teal-400"}
];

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
@media (prefers-reduced-motion: reduce) { #habitat-map .habitat-zone > path, #habitat-map .habitat-zone g > g { transition: none; } }
`;

/** The drawn habitat map: zones with their animals, and under it the same zones in words with a link for every animal. */
export default function HabitatMapDrawing({title, description, footnote, summary, zoneLabel, tierTitle, land, zones}: HabitatMapDrawingProps) {
    const toned = zones.map((zone, index) => ({...zone, tone: ZONE_TONES[index % ZONE_TONES.length]}));

    return (
        <section id="habitat-map" className="scroll-mt-24">
            <style dangerouslySetInnerHTML={{__html: STYLE}} />
            <div className="max-w-3xl">
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
                <p className="mt-3 text-base leading-7 text-ink-300 md:text-lg">{description}</p>
            </div>

            <div className="mt-6 overflow-hidden border border-line-300 bg-canvas-900">
                <svg viewBox={`0 0 ${HABITAT_VIEW_WIDTH} ${HABITAT_VIEW_HEIGHT}`} className="h-auto w-full" role="img" aria-label={summary}>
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
                        <g key={index} className="habitat-zone" fill={zone.tone.fill} stroke={zone.tone.fill}>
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
                    {toned.map(({name, label: [x, y, width], tone}, index) => (
                        <g key={index} pointerEvents="none" fill={tone.fill}>
                            <rect x={x - width / 2} y={y - HABITAT_LABEL_HEIGHT / 2} width={width} height={HABITAT_LABEL_HEIGHT} rx={HABITAT_LABEL_HEIGHT / 2} fill="#05100a" fillOpacity="0.92" stroke={tone.fill} strokeOpacity="0.5" />
                            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="font-display" fontSize={HABITAT_LABEL_FONT_SIZE} fontWeight="700" letterSpacing="0.3">{name}</text>
                        </g>
                    ))}
                </svg>

                <div className="grid gap-px border-t border-line-300 bg-line-300 md:grid-cols-2 xl:grid-cols-3 [&_li>a]:inline-flex [&_li>a]:items-center [&_li>a]:gap-2 [&_li>a]:border [&_li>a]:border-line-300 [&_li>a]:bg-surface-900/70 [&_li>a]:px-1.5 [&_li>a]:py-1 [&_li>a]:text-sm [&_li>a]:text-ink-100 [&_li>a]:transition [&_li>a:hover]:border-primary-500/50 [&_li>a:hover]:text-white [&_li_img]:h-[22px] [&_li_img]:w-[22px] [&_li_img]:shrink-0 [&_li_img]:rounded-full [&_li_img]:bg-surface-800 [&_li_img]:object-contain [&_li_img]:ring-1 [&_li_img]:ring-white/15">
                    {toned.map((zone, index) => (
                        <div key={index} className="flex flex-col gap-3 bg-canvas-900 p-5">
                            <div className="flex items-start gap-3">
                                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${zone.tone.dot}`} aria-hidden="true" />
                                <div>
                                    <p className={`text-xs font-black uppercase tracking-[0.14em] ${zone.tone.text}`}>{zoneLabel}</p>
                                    <h3 className="mt-1 font-display text-xl font-bold leading-tight text-white">{zone.name}</h3>
                                </div>
                            </div>
                            <p className="text-sm leading-6 text-ink-300">{zone.habitat}</p>
                            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-400">{zone.count}</p>
                            <ul className="flex flex-wrap gap-2">
                                {zone.pins.map((pin) => (
                                    <li key={pin.slug}>
                                        <Link href={`/animals/${pin.slug}`}>
                                            <img src={pin.art ?? speciesImagePath(pin.slug)} alt="" width={22} height={22} loading="lazy" decoding="async" />
                                            {pin.name}
                                            {pin.tier ? <TierBadge tier={pin.tier} size="sm" /> : null}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </div>

            <p className="mt-3 text-sm leading-6 text-ink-400">{footnote}</p>
        </section>
    );
}
