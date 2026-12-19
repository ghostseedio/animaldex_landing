/**
 * The drawing half of an animal's real chart in a reply (SHOWCASE 2026-12-19; iOS `AnimalChatDataChartPlot`, which draws with
 * Swift Charts): the fence's numbers (`ask-animaldex/data-chart.ts`) become SVG primitives: bars side by side per category, lines
 * (smooth, or stepped for a state timeline), areas, a threshold's dashed rules, and a ring of shares. `progress` runs 0 to 1 as the
 * chart animates in: bars and lines grow from zero, a ring turns in. Pure, so it is tested; the React component only draws it.
 */

import {dataChartNumericX, dataChartXLabel, type DataChart} from "@/lib/ask-animaldex/data-chart";

/** The animal's own series first (neon); the others in the app's order (iOS `palette`). */
export const CHART_PALETTE = ["#A7F432", "#9B7BFF", "#5AD7F0", "#F5A340", "#EE6FA8", "#6EE7B7"] as const;
/** "The middle animal" beside the animal's own stays quiet (iOS: white 28%). */
export const CHART_QUIET = "rgba(255, 255, 255, 0.28)";
/** The annotations' dashed rules (iOS: violet 70%). */
export const CHART_RULE = "rgba(155, 123, 255, 0.7)";

type ChartShape = Pick<DataChart, "kind" | "series" | "y_max" | "annotations" | "of">;

export type Pt = {x: number; y: number};

/** The series' colours: the animal's own first (neon); on the stats chart the middle animal beside it stays quiet. */
export function chartSeriesColors(chart: Pick<DataChart, "series" | "of">): string[] {
    return chart.series.map((_, index) => (chart.of === "stats" && index === 1 ? CHART_QUIET : CHART_PALETTE[index % CHART_PALETTE.length]));
}

/** The top of the y axis: the chart's own `y_max`, else a tenth over its highest value; never under 1. */
export function chartYTop(chart: Pick<DataChart, "series" | "y_max">): number {
    const most = Math.max(0, ...chart.series.flatMap((series) => series.points.map((point) => point.y)));
    return Math.max(chart.y_max ?? most * 1.1, 1);
}

/** The categories in order of first appearance, across every series. */
export function chartCategories(chart: Pick<DataChart, "series">): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const series of chart.series) {
        for (const point of series.points) {
            const label = dataChartXLabel(point.x);
            if (!seen.has(label)) {
                seen.add(label);
                out.push(label);
            }
        }
    }
    return out;
}

/** Round, readable tick values from 0 to `top` (at most `count + 1` of them). */
export function niceTicks(top: number, count = 4): number[] {
    if (!(top > 0)) return [0];
    const rough = top / count;
    const power = 10 ** Math.floor(Math.log10(rough));
    const unit = [1, 2, 2.5, 5, 10].map((step) => step * power).find((step) => step >= rough) ?? power * 10;
    const ticks: number[] = [];
    for (let value = 0; value <= top + unit * 0.001; value += unit) ticks.push(Math.round(value * 1e6) / 1e6);
    return ticks;
}

/** A smooth line through the points (Catmull-Rom as cubic Béziers, as Swift Charts' `.catmullRom`). */
export function catmullRomPath(points: Pt[]): string {
    if (points.length === 0) return "";
    if (points.length === 1) return `M ${r(points[0].x)} ${r(points[0].y)}`;
    let d = `M ${r(points[0].x)} ${r(points[0].y)}`;
    for (let index = 0; index < points.length - 1; index += 1) {
        const p0 = points[Math.max(index - 1, 0)];
        const p1 = points[index];
        const p2 = points[index + 1];
        const p3 = points[Math.min(index + 2, points.length - 1)];
        d += ` C ${r(p1.x + (p2.x - p0.x) / 6)} ${r(p1.y + (p2.y - p0.y) / 6)}, ${r(p2.x - (p3.x - p1.x) / 6)} ${r(p2.y - (p3.y - p1.y) / 6)}, ${r(p2.x)} ${r(p2.y)}`;
    }
    return d;
}

/** A state timeline: each value holds until the next point (`.stepEnd`). */
export function stepEndPath(points: Pt[]): string {
    if (points.length === 0) return "";
    let d = `M ${r(points[0].x)} ${r(points[0].y)}`;
    for (let index = 1; index < points.length; index += 1) d += ` H ${r(points[index].x)} V ${r(points[index].y)}`;
    return d;
}

/** The area under a line, closed down to the baseline. */
export function areaPath(linePath: string, points: Pt[], baseline: number): string {
    if (!linePath || points.length === 0) return "";
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath} L ${r(last.x)} ${r(baseline)} L ${r(first.x)} ${r(baseline)} Z`;
}

function r(value: number): string {
    return String(Math.round(value * 100) / 100);
}

// MARK: - The ring

export type RingSlice = {
    label: string;
    value: number;
    note: string | null;
    /** 0 to 100, rounded (the legend's "Nap · 42%"). */
    percent: number;
    color: string;
    /** Radians clockwise from twelve o'clock, with the slices' small gaps taken off. */
    start: number;
    end: number;
};

/** The ring's slices: each point's share of the whole, in order, with a 2 px-ish gap between them (iOS `angularInset: 2`). */
export function ringSlices(chart: Pick<DataChart, "series">, radius = 60): RingSlice[] {
    const points = chart.series[0]?.points ?? [];
    const total = Math.max(points.reduce((sum, point) => sum + Math.max(point.y, 0), 0), 1);
    const gap = points.length > 1 ? 2 / Math.max(radius, 1) : 0;
    let cursor = 0;
    return points.map((point, index) => {
        const share = Math.max(point.y, 0) / total;
        const start = cursor * Math.PI * 2 + gap / 2;
        cursor += share;
        const end = Math.max(cursor * Math.PI * 2 - gap / 2, start);
        return {
            label: dataChartXLabel(point.x),
            value: point.y,
            note: point.note ?? null,
            percent: Math.round((point.y / total) * 100),
            color: CHART_PALETTE[index % CHART_PALETTE.length],
            start,
            end
        };
    });
}

/** A donut sector from `start` to `end` (radians clockwise from twelve o'clock) between two radii. */
export function sectorPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
    if (end - start < 1e-4) return "";
    const point = (radius: number, angle: number) => `${r(cx + radius * Math.sin(angle))} ${r(cy - radius * Math.cos(angle))}`;
    const large = end - start > Math.PI ? 1 : 0;
    // A full ring (one slice): two half arcs, since one arc cannot start and end in the same place.
    if (end - start > Math.PI * 2 - 1e-3) {
        return `M ${point(outer, 0)} A ${outer} ${outer} 0 1 1 ${point(outer, Math.PI)} A ${outer} ${outer} 0 1 1 ${point(outer, 0)} M ${point(inner, 0)} A ${inner} ${inner} 0 1 0 ${point(inner, Math.PI)} A ${inner} ${inner} 0 1 0 ${point(inner, 0)} Z`;
    }
    return `M ${point(outer, start)} A ${outer} ${outer} 0 ${large} 1 ${point(outer, end)} L ${point(inner, end)} A ${inner} ${inner} 0 ${large} 0 ${point(inner, start)} Z`;
}

// MARK: - The plot

export type PlotBar = {x: number; y: number; width: number; height: number; color: string; series: string; label: string; value: number};
export type PlotLine = {series: string; color: string; d: string; areaD: string | null; dots: Array<Pt & {label: string; value: number}>};
export type PlotRule = {x: number; label: string};
export type PlotTick = {at: number; label: string};

export type Plot = {
    width: number;
    height: number;
    /** The drawing area inside the axes. */
    frame: {left: number; right: number; top: number; bottom: number};
    yTop: number;
    yTicks: PlotTick[];
    xTicks: PlotTick[];
    bars: PlotBar[];
    lines: PlotLine[];
    rules: PlotRule[];
    /** Whether a value is written over each bar (a large chart, or one series). */
    barValues: boolean;
};

const FRAME_TOP = 14;
const FRAME_BOTTOM = 22;

/**
 * Where everything sits in a `width` x `height` box. A large chart shows its y axis; a compact one hides it (as iOS does). The
 * x axis labels the categories (or numbers). `progress` scales every value: 0 is flat on the baseline, 1 is the chart.
 */
export function chartPlot(chart: ChartShape, options: {width: number; height: number; large?: boolean; progress?: number}): Plot {
    const {width, height} = options;
    const large = Boolean(options.large);
    const progress = Math.min(Math.max(options.progress ?? 1, 0), 1);
    const frame = {left: large ? 34 : 8, right: width - 10, top: FRAME_TOP + (large && chart.annotations.length > 0 ? 8 : 0), bottom: height - FRAME_BOTTOM};
    const yTop = chartYTop(chart);
    const colors = chartSeriesColors(chart);
    const scaleY = (value: number) => frame.bottom - (Math.min(Math.max(value, 0), yTop) / yTop) * progress * (frame.bottom - frame.top);
    // Ticks stay where the full chart puts them (only the marks grow).
    const fixedY = (value: number) => frame.bottom - (value / yTop) * (frame.bottom - frame.top);
    const yTicks: PlotTick[] = large ? niceTicks(yTop).map((value) => ({at: fixedY(value), label: dataChartXLabel(value)})) : [];
    const plot: Plot = {width, height, frame, yTop, yTicks, xTicks: [], bars: [], lines: [], rules: [], barValues: large || chart.series.length === 1};
    const span = frame.right - frame.left;

    if (chart.kind === "bar") {
        const categories = chartCategories(chart);
        const band = span / Math.max(categories.length, 1);
        const group = band * 0.72;
        const each = group / Math.max(chart.series.length, 1);
        categories.forEach((label, index) => {
            plot.xTicks.push({at: frame.left + band * (index + 0.5), label});
        });
        chart.series.forEach((series, seriesIndex) => {
            for (const point of series.points) {
                const label = dataChartXLabel(point.x);
                const index = categories.indexOf(label);
                if (index < 0) continue;
                const x = frame.left + band * index + (band - group) / 2 + each * seriesIndex;
                const y = scaleY(point.y);
                plot.bars.push({
                    x: x + Math.min(1, each * 0.08),
                    y,
                    width: Math.max(each - Math.min(2, each * 0.16), 1),
                    height: Math.max(frame.bottom - y, 0),
                    color: colors[seriesIndex],
                    series: series.name,
                    label,
                    value: point.y
                });
            }
        });
        return plot;
    }

    if (chart.kind === "ring") return plot;

    const numeric = dataChartNumericX(chart);
    const categories = chartCategories(chart);
    let xOf: (x: string | number) => number;
    if (numeric) {
        const xs = chart.series.flatMap((series) => series.points.map((point) => Number(point.x)));
        const low = Math.min(...xs);
        const high = Math.max(...xs);
        const sweep = high > low ? high - low : 1;
        xOf = (x) => frame.left + 6 + ((Number(x) - low) / sweep) * (span - 12);
        const ticks = niceTicks(high - low, 4).map((offset) => low + offset);
        plot.xTicks = ticks.filter((value) => value <= high + 1e-9).map((value) => ({at: xOf(value), label: dataChartXLabel(value)}));
        for (const annotation of chart.annotations) {
            if (typeof annotation.x === "number") plot.rules.push({x: xOf(annotation.x), label: annotation.label});
        }
    } else {
        const band = span / Math.max(categories.length, 1);
        xOf = (x) => frame.left + band * (Math.max(categories.indexOf(dataChartXLabel(x)), 0) + 0.5);
        categories.forEach((label, index) => plot.xTicks.push({at: frame.left + band * (index + 0.5), label}));
    }
    chart.series.forEach((series, seriesIndex) => {
        const points = [...series.points].sort((a, b) => (numeric ? Number(a.x) - Number(b.x) : 0));
        const at = points.map((point) => ({x: xOf(point.x), y: scaleY(point.y)}));
        const d = chart.kind === "step" ? stepEndPath(at) : catmullRomPath(at);
        plot.lines.push({
            series: series.name,
            color: colors[seriesIndex],
            d,
            areaD: chart.kind === "area" ? areaPath(d, at, frame.bottom) : null,
            dots: numeric ? [] : points.map((point, index) => ({...at[index], label: dataChartXLabel(point.x), value: point.y}))
        });
    });
    return plot;
}

/** Labels that would crowd each other are thinned: every nth one, always the first. */
export function thinTicks(ticks: PlotTick[], width: number, labelWidth = 44): PlotTick[] {
    if (ticks.length === 0) return ticks;
    const room = Math.max(Math.floor(width / labelWidth), 1);
    if (ticks.length <= room) return ticks;
    const step = Math.ceil(ticks.length / room);
    return ticks.filter((_, index) => index % step === 0);
}

/** A long category name cut for the axis ("Photosynthesi…"). */
export function shortLabel(label: string, most = 10): string {
    return label.length > most ? `${label.slice(0, most - 1).trimEnd()}…` : label;
}

/** The value as written over a bar ("42", "1.5"). */
export function chartValueText(value: number): string {
    return Math.round(value) === value ? String(Math.round(value)) : value.toFixed(1);
}

/** The ease of the grow-in (iOS: a spring that settles in about 0.9 s): out-cubic, 0 at the start and 1 at the end. */
export function chartEase(t: number): number {
    const x = Math.min(Math.max(t, 0), 1);
    return 1 - (1 - x) ** 3;
}
