"use client";

import {useEffect, useRef, useState} from "react";
import type {SpeciesStats} from "@/data/species-stats";
import {countsTowardStatTotal} from "@/lib/stat-total";

type SpeciesRadarMetric = {
    id: keyof SpeciesStats | "total";
    title: string;
    shortTitle: string;
    value: number;
    tint: string;
    delta: number;
};

const STAT_ORDER: Array<{
    key: keyof SpeciesStats;
    shortTitle: string;
    tint: string;
}> = [
    {key: "dominance", shortTitle: "DOM", tint: "rgba(239, 68, 68, 0.92)"},
    {key: "speed", shortTitle: "SPD", tint: "#A7F432"},
    {key: "size", shortTitle: "SIZE", tint: "#9454fa"},
    {key: "intelligence", shortTitle: "INT", tint: "rgba(34, 211, 238, 0.92)"},
    {key: "rarity", shortTitle: "RAR", tint: "rgba(251, 146, 60, 0.92)"}
];

const RING_LEVELS = 5;
const MAX_CHART_WIDTH = 400;

function angleForIndex(index: number, total: number) {
    const base = -Math.PI / 2;

    return base + index * ((2 * Math.PI) / total);
}

function axisPoint(centerX: number, centerY: number, radius: number, index: number, total: number) {
    const angle = angleForIndex(index, total);

    return {
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius
    };
}

function polygonPath(centerX: number, centerY: number, radius: number, sides: number, scale: number) {
    const scaledRadius = radius * scale;
    const points = Array.from({length: sides}, (_, index) =>
        axisPoint(centerX, centerY, scaledRadius, index, sides)
    );

    return points
        .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
        .join(" ")
        .concat(" Z");
}

function radarPlotPath(centerX: number, centerY: number, radius: number, values: number[]) {
    const points = values.map((value, index) => {
        const normalized = Math.max(0, Math.min(100, value)) / 100;

        return axisPoint(centerX, centerY, radius * normalized, index, values.length);
    });

    if (points.length === 0) {
        return "";
    }

    return points
        .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
        .join(" ")
        .concat(" Z");
}

function buildMetrics(
    stats: SpeciesStats,
    baseStats: SpeciesStats | null,
    labels: Record<keyof SpeciesStats, string>
): SpeciesRadarMetric[] {
    const statMetrics = STAT_ORDER.map((stat) => ({
        id: stat.key,
        title: labels[stat.key],
        shortTitle: stat.shortTitle,
        value: stats[stat.key],
        tint: stat.tint,
        delta: Math.max(0, stats[stat.key] - (baseStats?.[stat.key] ?? stats[stat.key]))
    }));

    // Total = dominance + speed + size + intelligence. Rarity is a fact about the species, not a skill
    // (owner decision 388), so it stays on the chart and in the legend but is never summed.
    const totalMetrics = statMetrics.filter((metric) => countsTowardStatTotal(metric.id));
    const totalValue = totalMetrics.reduce((sum, metric) => sum + metric.value, 0);
    const totalDelta = totalMetrics.reduce((sum, metric) => sum + metric.delta, 0);

    return [
        ...statMetrics,
        {
            id: "total",
            title: "Total",
            shortTitle: "TOT",
            value: totalValue,
            tint: "rgb(var(--c-white) / 0.92)",
            delta: totalDelta
        }
    ];
}

export default function SpeciesRadarStats({
    stats,
    baseStats = null,
    labels,
    wide = false
}: {
    stats: SpeciesStats;
    baseStats?: SpeciesStats | null;
    labels: Record<keyof SpeciesStats, string>;
    /** A public page: the words in full round the chart, the numbers in a small table under it. */
    wide?: boolean;
}) {
    const chartHostRef = useRef<HTMLDivElement | null>(null);
    const [chartWidth, setChartWidth] = useState(320);
    const chartMetrics = STAT_ORDER.map((stat) => ({
        ...stat,
        title: labels[stat.key],
        value: stats[stat.key]
    }));
    const legendMetrics = buildMetrics(stats, baseStats, labels);
    const chartHeight = 288;
    const centerX = chartWidth / 2;
    const centerY = chartHeight / 2;
    // The words in full need more room at the sides of a small phone.
    const chartRadius = wide ? Math.min(chartWidth * 0.36, 115) : Math.max(96, Math.min(chartWidth, chartHeight) * 0.4);
    const plotValues = chartMetrics.map((metric) => metric.value);
    const plotPath = radarPlotPath(centerX, centerY, chartRadius, plotValues);
    const plotPoints = plotValues.map((value, index) => {
        const normalized = Math.max(0, Math.min(100, value)) / 100;

        return axisPoint(centerX, centerY, chartRadius * normalized, index, plotValues.length);
    });

    useEffect(() => {
        const host = chartHostRef.current;
        if (!host) return;

        const updateWidth = () => {
            setChartWidth(Math.max(240, Math.min(MAX_CHART_WIDTH, Math.round(host.getBoundingClientRect().width))));
        };
        updateWidth();
        const observer = new ResizeObserver(updateWidth);
        observer.observe(host);
        return () => observer.disconnect();
    }, []);

    return (
        <div className={`flex flex-col gap-2.5 ${wide ? "" : "px-2"}`}>
            <div ref={chartHostRef} className="overflow-visible py-1">
                <svg
                    viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                    className="mx-auto h-72 w-full max-w-[400px]"
                    role="img"
                    aria-label="Species stats radar chart"
                >
                    <defs>
                        <linearGradient id="species-radar-fill" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#A7F432" stopOpacity="0.24" />
                            <stop offset="100%" stopColor="#9454fa" stopOpacity="0.18" />
                        </linearGradient>
                        <linearGradient id="species-radar-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#A7F432" />
                            <stop offset="100%" stopColor="#9454fa" />
                        </linearGradient>
                    </defs>

                    {Array.from({length: RING_LEVELS}, (_, index) => {
                        const level = index + 1;

                        return (
                            <path
                                key={level}
                                d={polygonPath(centerX, centerY, chartRadius, chartMetrics.length, level / RING_LEVELS)}
                                fill="none"
                                style={{stroke: level === RING_LEVELS ? "rgb(var(--c-white) / 0.14)" : "rgb(var(--c-white) / 0.07)"}}
                                strokeWidth="1"
                            />
                        );
                    })}

                    {chartMetrics.map((metric, index) => {
                        const outerPoint = axisPoint(centerX, centerY, chartRadius, index, chartMetrics.length);
                        const labelPoint = axisPoint(centerX, centerY, chartRadius + (wide && (index === 1 || index === 4) ? 26 : 18), index, chartMetrics.length);

                        return (
                            <g key={metric.key}>
                                <line
                                    x1={centerX}
                                    y1={centerY}
                                    x2={outerPoint.x}
                                    y2={outerPoint.y}
                                    strokeWidth="1"
                                    style={{stroke: "rgb(var(--c-white) / 0.1)"}}
                                />
                                <text
                                    x={labelPoint.x}
                                    y={labelPoint.y}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    strokeWidth="2"
                                    paintOrder="stroke"
                                    // The halo lifts labels off a dark chart; the light theme drops it.
                                    style={wide
                                        ? {fill: "rgb(var(--c-ink-200))", fontSize: "13px", fontWeight: 600}
                                        : {fill: "rgb(var(--c-white) / 0.62)", stroke: "var(--radar-label-halo, rgba(0, 0, 0, 0.55))", fontSize: "9px", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase"}}
                                >
                                    {wide ? metric.title : metric.shortTitle}
                                </text>
                            </g>
                        );
                    })}

                    <path d={plotPath} fill="url(#species-radar-fill)" />
                    <path
                        d={plotPath}
                        fill="none"
                        stroke="url(#species-radar-stroke)"
                        strokeWidth="2.8"
                        strokeLinejoin="round"
                    />

                    {plotPoints.map((point, index) => {
                        const metric = chartMetrics[index];

                        return (
                            <g key={`${metric.key}-point`}>
                                <circle cx={point.x} cy={point.y} r="4.5" fill={metric.tint} />
                            </g>
                        );
                    })}
                </svg>
            </div>

            {wide ? (
                <dl className="grid grid-cols-3 gap-x-4 gap-y-4 border-t border-white/10 pt-4 sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-white [&_dt]:flex [&_dt]:items-center [&_dt]:gap-1.5 [&_dt]:text-[0.8125rem] [&_dt]:font-medium [&_dt]:text-ink-300 [&_i]:h-2 [&_i]:w-2 [&_i]:shrink-0 [&_i]:rounded-full">
                    {legendMetrics.map((metric) => (
                        <div key={metric.id}>
                            <dt><i aria-hidden="true" style={{backgroundColor: metric.tint}} />{metric.title}</dt>
                            <dd>{metric.value}</dd>
                        </div>
                    ))}
                </dl>
            ) : (
                // Flush on the card (iOS IOS-14): one band of columns split by
                // hairlines, not a grid of small inset boxes.
                <div className="-mx-2 flex border-t border-white/[0.09]" data-testid="stats-flush-band">
                    {legendMetrics.map((metric, index) => (
                        <div key={metric.id} className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 py-3 ${index > 0 ? "border-l border-white/[0.09]" : ""}`}>
                            <span className="flex max-w-full items-center gap-[5px]">
                                <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{backgroundColor: metric.tint}} />
                                <span className="truncate text-[10px] font-semibold text-white/[0.62]">{metric.title}</span>
                            </span>
                            <span className="flex items-baseline gap-[3px]">
                                <span className="text-base font-extrabold tabular-nums text-white">{metric.value}</span>
                                {metric.delta > 0 ? <span className="text-[10px] font-bold text-primary-400">+{metric.delta}</span> : null}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
