"use client";

/**
 * One of the animal's REAL charts in its reply (SHOWCASE, owner 2026-12-19: "visual diagrams ... could be improved and more dynamic
 * and even include charts"; the web port of iOS `AnimalChatDataChartView`). The server fills every number from what AnimalDex stores
 * (its lesson's own chart from System Dynamics, where its energy goes between its modes, its stats beside the middle animal, its kind
 * on the Ark); the animal only chooses which one. Drawn here as SVG (no chart library), animated in (bars and lines grow from zero, a
 * ring turns in; still under Reduce Motion), on the thread's panel; a tap opens it large with its notes in a sheet.
 *
 * The fence and its decode are `ask-animaldex/data-chart.ts`; the numbers become shapes in `animal-chart-geometry.ts`.
 */

import {useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent} from "react";
import {createPortal} from "react-dom";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {ASK_DIAGRAM_PANEL_STYLE} from "@/components/ask-animaldex/assistant-markdown";
import {dataChartNotes, dataChartSpokenSummary, dataChartXLabel, type DataChart} from "@/lib/ask-animaldex/data-chart";
import {
    CHART_RULE,
    chartEase,
    chartPlot,
    chartSeriesColors,
    chartValueText,
    ringSlices,
    sectorPath,
    shortLabel,
    thinTicks,
    type Plot
} from "@/lib/animal-chart-geometry";

const GROW_MS = 900;
const GROW_DELAY_MS = 100;

function useReducedMotion(): boolean {
    const [reduce, setReduce] = useState(false);
    useEffect(() => {
        if (typeof window.matchMedia !== "function") return undefined;
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        setReduce(query.matches);
        const onChange = () => setReduce(query.matches);
        query.addEventListener?.("change", onChange);
        return () => query.removeEventListener?.("change", onChange);
    }, []);
    return reduce;
}

/** 0 to 1 as the chart animates in, once it is on screen (at once under Reduce Motion). */
function useGrow(ref: React.RefObject<Element>, delay: number): number {
    const reduce = useReducedMotion();
    const [progress, setProgress] = useState(0);
    const started = useRef(false);
    useEffect(() => {
        if (reduce) {
            setProgress(1);
            return undefined;
        }
        const node = ref.current;
        let frame = 0;
        let timer = 0;
        const run = () => {
            if (started.current) return;
            started.current = true;
            timer = window.setTimeout(() => {
                const begin = performance.now();
                const step = (now: number) => {
                    const t = (now - begin) / GROW_MS;
                    setProgress(chartEase(t));
                    if (t < 1) frame = requestAnimationFrame(step);
                };
                frame = requestAnimationFrame(step);
            }, delay);
        };
        if (!node || typeof IntersectionObserver === "undefined") {
            run();
            return () => {
                window.clearTimeout(timer);
                cancelAnimationFrame(frame);
            };
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                observer.disconnect();
                run();
            }
        }, {threshold: 0.2});
        observer.observe(node);
        return () => {
            observer.disconnect();
            window.clearTimeout(timer);
            cancelAnimationFrame(frame);
        };
    }, [reduce, delay, ref]);
    return progress;
}

/** The element's own width, so the chart's text stays its size however wide the reply column is. */
function useWidth(ref: React.RefObject<HTMLElement>, fallback: number): number {
    const [width, setWidth] = useState(fallback);
    useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        const read = () => {
            const next = Math.round(node.getBoundingClientRect().width);
            if (next > 0) setWidth(next);
        };
        read();
        if (typeof ResizeObserver === "undefined") return undefined;
        const observer = new ResizeObserver(read);
        observer.observe(node);
        return () => observer.disconnect();
    }, [ref]);
    return width;
}

function ChartIcon({kind}: {kind: DataChart["kind"]}) {
    return (
        <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0 text-primary-300" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {kind === "ring"
                ? <path d="M12 3a9 9 0 1 0 9 9h-9Zm3 .6A9 9 0 0 1 20.4 9H15Z" />
                : kind === "bar"
                    ? <path d="M5 20V11m7 9V4m7 16v-6M3 20h18" />
                    : <path d="m3 17 5-6 4 3 8-9M3 21h18" />}
        </svg>
    );
}

function ExpandIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
        </svg>
    );
}

function Header({chart, compact}: {chart: DataChart; compact: boolean}) {
    return (
        <div className="flex flex-col gap-[3px]">
            <div className="flex items-start gap-1.5">
                <span className="mt-[5px]"><ChartIcon kind={chart.kind} /></span>
                <h3 className={`min-w-0 text-[15px] font-bold leading-[21px] text-white ${compact ? "line-clamp-2" : ""}`}>{chart.title}</h3>
            </div>
            {chart.subtitle ? <p className={`text-[12px] leading-4 text-ink-300 ${compact ? "line-clamp-2" : ""}`}>{chart.subtitle}</p> : null}
        </div>
    );
}

function NoteRow({label, note}: {label: string; note: string}) {
    return (
        <p className="text-[12px] leading-4 text-ink-300">
            <span className="mr-1.5 font-semibold text-primary-300">{label}</span>
            {note}
        </p>
    );
}

/** The ring and the legend beside it. */
function Ring({chart, progress, large}: {chart: DataChart; progress: number; large: boolean}) {
    const size = 120;
    const slices = ringSlices(chart, size / 2);
    return (
        <div className="flex items-center gap-4">
            <svg
                viewBox={`0 0 ${size} ${size}`}
                width={size}
                height={size}
                className="shrink-0"
                style={{opacity: progress, transform: `rotate(${-90 * (1 - progress)}deg) scale(${0.7 + 0.3 * progress})`}}
                aria-hidden="true"
            >
                {slices.map((slice) => (
                    <path key={slice.label} d={sectorPath(size / 2, size / 2, size / 2 - 2, (size / 2 - 2) * 0.62, slice.start, slice.end)} fill={slice.color} stroke={slice.color} strokeWidth={3} strokeLinejoin="round" />
                ))}
            </svg>
            <ul className="flex min-w-0 flex-1 flex-col gap-2">
                {slices.map((slice) => (
                    <li key={slice.label} className="flex items-baseline gap-1.5">
                        <span aria-hidden="true" className="mt-1 h-2 w-2 shrink-0 self-start rounded-full" style={{backgroundColor: slice.color}} />
                        <span className="min-w-0">
                            <span className="block text-[12px] font-semibold leading-4 text-white">{slice.label} · {slice.percent}%</span>
                            {large && slice.note ? <span className="block text-[11px] leading-4 text-ink-300">{slice.note}</span> : null}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function PlotSvg({chart, plot, large}: {chart: DataChart; plot: Plot; large: boolean}) {
    const colors = chartSeriesColors(chart);
    const xTicks = thinTicks(plot.xTicks, plot.frame.right - plot.frame.left);
    const baseId = useId().replace(/:/g, "");
    return (
        <svg viewBox={`0 0 ${plot.width} ${plot.height}`} width={plot.width} height={plot.height} className="block max-w-full" aria-hidden="true">
            {plot.yTicks.map((tick) => (
                <g key={`y-${tick.label}`}>
                    <line x1={plot.frame.left} x2={plot.frame.right} y1={tick.at} y2={tick.at} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
                    <text x={plot.frame.left - 6} y={tick.at + 3} textAnchor="end" fontSize={10} fill="rgba(255,255,255,0.5)">{tick.label}</text>
                </g>
            ))}
            <line x1={plot.frame.left} x2={plot.frame.right} y1={plot.frame.bottom} y2={plot.frame.bottom} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />
            {plot.bars.map((bar, index) => (
                <g key={`${bar.series}-${bar.label}-${index}`}>
                    <rect x={bar.x} y={bar.y} width={bar.width} height={bar.height} rx={Math.min(5, bar.width / 2)} fill={bar.color} />
                    {plot.barValues && plot.bars.length <= 24 ? (
                        <text x={bar.x + bar.width / 2} y={bar.y - 3} textAnchor="middle" fontSize={10} fill="rgba(255,255,255,0.7)">{chartValueText(bar.value)}</text>
                    ) : null}
                </g>
            ))}
            {plot.lines.map((line, index) => (
                <g key={`${line.series}-${index}`}>
                    {line.areaD ? (
                        <>
                            <defs>
                                <linearGradient id={`${baseId}-a${index}`} x1="0" x2="0" y1="0" y2="1">
                                    <stop offset="0%" stopColor={colors[index]} stopOpacity={0.3} />
                                    <stop offset="100%" stopColor={colors[index]} stopOpacity={0.02} />
                                </linearGradient>
                            </defs>
                            <path d={line.areaD} fill={`url(#${baseId}-a${index})`} stroke="none" />
                        </>
                    ) : null}
                    <path d={line.d} fill="none" stroke={line.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
                    {line.dots.map((dot) => <circle key={dot.label} cx={dot.x} cy={dot.y} r={3.2} fill={line.color} />)}
                </g>
            ))}
            {plot.rules.map((rule) => (
                <g key={`rule-${rule.x}-${rule.label}`}>
                    <line x1={rule.x} x2={rule.x} y1={plot.frame.top} y2={plot.frame.bottom} stroke={CHART_RULE} strokeWidth={1} strokeDasharray="4 3" />
                    {large ? <text x={rule.x + 3} y={plot.frame.top - 4} fontSize={10} fill="rgba(255,255,255,0.7)">{shortLabel(rule.label, 24)}</text> : null}
                </g>
            ))}
            {xTicks.map((tick) => (
                <text key={`x-${tick.label}-${tick.at}`} x={tick.at} y={plot.frame.bottom + 14} textAnchor="middle" fontSize={10} fill="rgba(255,255,255,0.55)">{shortLabel(tick.label, large ? 16 : 10)}</text>
            ))}
        </svg>
    );
}

function Legend({chart}: {chart: DataChart}) {
    if (chart.series.length < 2 || chart.kind === "ring") return null;
    const colors = chartSeriesColors(chart);
    return (
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-hidden="true">
            {chart.series.map((series, index) => (
                <li key={series.name || index} className="flex items-center gap-1.5 text-[11px] leading-4 text-ink-300">
                    <span className="h-2 w-2 rounded-full" style={{backgroundColor: colors[index]}} />
                    {series.name}
                </li>
            ))}
        </ul>
    );
}

/** The plot at the width its box has, animated in. */
function Plotted({chart, large, height}: {chart: DataChart; large: boolean; height: number}) {
    const boxRef = useRef<HTMLDivElement | null>(null);
    const width = useWidth(boxRef, large ? 320 : 300);
    const progress = useGrow(boxRef, large ? 150 : GROW_DELAY_MS);
    const plot = useMemo(() => (chart.kind === "ring" ? null : chartPlot(chart, {width, height, large, progress})), [chart, width, height, large, progress]);
    return (
        <div ref={boxRef} className="w-full" style={{minHeight: chart.kind === "ring" ? undefined : height}}>
            {chart.kind === "ring" ? <Ring chart={chart} progress={progress} large={large} /> : plot ? <PlotSvg chart={chart} plot={plot} large={large} /> : null}
            <Legend chart={chart} />
        </div>
    );
}

/** The data as a table for a screen reader (the drawing is hidden from it): each series' x and y. */
function DataTable({chart}: {chart: DataChart}) {
    // The box is what hides it: a table takes the width its words need, whatever width it is given, and would make a phone's page wider.
    return (
        <div className="sr-only">
            <table>
                <caption>{dataChartSpokenSummary(chart)}</caption>
                <tbody>
                    {chart.series.flatMap((series, seriesIndex) => series.points.map((point, index) => (
                        <tr key={`${seriesIndex}-${index}`}>
                            <th scope="row">{[series.name, dataChartXLabel(point.x)].filter(Boolean).join(" · ")}</th>
                            <td>{chartValueText(point.y)}</td>
                            {point.note ? <td>{point.note}</td> : null}
                        </tr>
                    )))}
                </tbody>
            </table>
        </div>
    );
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The chart large, in a bottom sheet (iOS `.sheet` with medium and large detents): notes, annotations, the summary. */
function ChartSheet({chart, onClose}: {chart: DataChart; onClose: () => void}) {
    const words = useMatchWords();
    const panelRef = useRef<HTMLDivElement | null>(null);
    const notes = dataChartNotes(chart);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        panelRef.current?.focus();
        return () => {
            document.body.style.overflow = overflow;
            before?.focus?.();
        };
    }, []);
    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
            return;
        }
        if (event.key !== "Tab") return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (focusable.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === panel)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    };
    return createPortal(
        <div className="theme-dark fixed inset-0 z-[95] flex items-end justify-center bg-black/65 sm:items-center" onClick={onClose} role="presentation">
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={chart.title}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                onClick={(event) => event.stopPropagation()}
                className="max-h-[88svh] w-full max-w-lg overflow-y-auto border-t border-white/12 bg-[#08100b] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-3 font-sans outline-none sm:border"
                data-testid="chat-datachart-sheet"
            >
                <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/25" aria-hidden="true" />
                <div className="flex flex-col gap-4">
                    <Header chart={chart} compact={false} />
                    <Plotted chart={chart} large height={300} />
                    {notes.length > 0 ? (
                        <div className="flex flex-col gap-1.5">
                            {notes.map((item) => <NoteRow key={item.label} label={item.label} note={item.note} />)}
                        </div>
                    ) : null}
                    {chart.annotations.length > 0 ? (
                        <ul className="flex flex-col gap-1.5">
                            {chart.annotations.map((annotation) => (
                                <li key={`${annotation.x}-${annotation.label}`} className="flex items-baseline gap-1.5 text-[12px] leading-4 text-ink-300">
                                    <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 self-center rounded-full" style={{backgroundColor: CHART_RULE}} />
                                    {dataChartXLabel(annotation.x)}: {annotation.label}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    {chart.summary ? <p className="text-[15px] leading-6 text-white">{chart.summary}</p> : null}
                    <p className="text-[11px] leading-4 text-ink-400">{words.chartFromRecord}</p>
                </div>
                <DataTable chart={chart} />
                <button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-full bg-white/10 text-[15px] font-semibold text-white transition-colors hover:bg-white/15" data-testid="chat-datachart-close">
                    {words.done}
                </button>
            </div>
        </div>,
        document.body
    );
}

/**
 * The block in the reply: the chart on the thread's panel (title and subtitle, the plot growing in, the first note, "From its
 * AnimalDex record" with the expand mark); the whole of it is one button that opens it large.
 */
export default function AnimalChatDataChart({chart}: {chart: DataChart}) {
    const words = useMatchWords();
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    const notes = dataChartNotes(chart);
    const first = chart.kind === "ring" ? null : notes[0] ?? null;
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label={dataChartSpokenSummary(chart)}
                aria-haspopup="dialog"
                title={words.chartOpensLarge}
                className="flex w-full flex-col gap-2.5 border border-white/[0.08] text-left transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300"
                style={ASK_DIAGRAM_PANEL_STYLE}
                data-testid="chat-datachart"
                data-chart-of={chart.of}
                data-chart-kind={chart.kind}
            >
                <Header chart={chart} compact />
                <div aria-hidden="true">
                    <Plotted chart={chart} large={false} height={chart.kind === "ring" ? 140 : 160} />
                </div>
                {first ? <NoteRow label={first.label} note={first.note} /> : null}
                <span className="flex items-center justify-between gap-1 text-[11px] leading-4 text-ink-400" aria-hidden="true">
                    <span>{words.chartFromRecord}</span>
                    <ExpandIcon />
                </span>
            </button>
            {open ? <ChartSheet chart={chart} onClose={close} /> : null}
        </>
    );
}
