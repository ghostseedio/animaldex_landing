import Link from "@/app/[locale]/_components/link";
import type {ArkCauseBar, ArkPlaceCard} from "@/lib/ark-rankings-text";

/**
 * The sections the two Ark ranking pages add to the shared ranking components (hero, table, methodology, related
 * rankings, entry cards): places with their daily losses, the causes of death, a strip of totals and the link into the
 * Ark. Server components: every word and number arrives formatted, in the reader's language.
 */

const TREND = {more: "text-orange-300", less: "text-emerald-300", steady: "text-ink-300"};

/** The days of one place's losses as a line: oldest on the left, the last day dotted. Time runs left to right in every language. */
function Sparkline({values, label}: {values: number[]; label: string}) {
    const width = 160;
    const height = 44;
    const pad = 4;
    const top = Math.max(...values, 0.5);
    const points = values.map((value, index) => {
        const x = values.length > 1 ? pad + (index * (width - pad * 2)) / (values.length - 1) : width / 2;
        const y = height - pad - (value / top) * (height - pad * 2);
        return [x, y] as const;
    });
    const last = points[points.length - 1];
    return (
        <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} className="w-full" style={{direction: "ltr"}}>
            <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="currentColor" strokeOpacity="0.25" />
            <polyline points={points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {last ? <circle cx={last[0]} cy={last[1]} r="4" fill="currentColor" /> : null}
        </svg>
    );
}

export function ArkPlaceCards({title, description, cards, openLabel}: {title: string; description: string; cards: ArkPlaceCard[]; openLabel: string}) {
    return (
        <section aria-labelledby="ark-places-heading">
            <h2 id="ark-places-heading" className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <div className="mt-5 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
                {cards.map((card) => (
                    <article key={card.place} data-place={card.place} className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 py-4">
                        <div className="min-w-0 flex-[1_1_10rem]">
                            <h3 className="font-sans text-[1.0625rem] font-semibold leading-6 text-white">{card.name}</h3>
                            <p className="part-title-sm mt-1">{card.alive ?? "–"}</p>
                            <p className="mt-1.5 text-[0.9375rem] leading-5 text-ink-300">{card.line}</p>
                        </div>
                        <div className={`flex w-[96px] shrink-0 flex-col items-center gap-1.5 text-center ${TREND[card.trend]}`}>
                            <Sparkline values={card.series} label={card.seriesLabel} />
                            <p className="text-[0.8125rem] font-semibold leading-4">{card.trendText}</p>
                        </div>
                    </article>
                ))}
            </div>
            <Link href="/ark" className="link mt-4 inline-block">{openLabel}</Link>
        </section>
    );
}

export function ArkCauses({title, description, bars, notes}: {title: string; description: string; bars: ArkCauseBar[]; notes: string[]}) {
    return (
        <section aria-labelledby="ark-causes-heading">
            <h2 id="ark-causes-heading" className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <ul className="mt-5 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
                {bars.map((bar) => (
                    <li key={bar.cause} data-cause={bar.cause} className="border-t border-white/10 py-4">
                        <p className="text-[1.0625rem] font-semibold leading-6 text-white">{bar.name}</p>
                        <p className="mt-0.5 text-[0.9375rem] leading-5 text-ink-300">{bar.line}</p>
                        <div className="mt-3 h-2 overflow-hidden rounded-tag bg-white/10" role="presentation">
                            <div className="h-full rounded-tag bg-primary-400" style={{width: `${Math.round(bar.share * 100)}%`}} />
                        </div>
                    </li>
                ))}
            </ul>
            <ul className="mt-2 flex max-w-[44rem] flex-col gap-2 text-[0.9375rem] leading-6 text-ink-300">
                {notes.filter(Boolean).map((note) => (
                    <li key={note}>{note}</li>
                ))}
            </ul>
        </section>
    );
}

/** Three figures side by side. */
export function ArkStatStrip({title, items}: {title: string; items: Array<{label: string; value: string}>}) {
    return (
        <section aria-labelledby="ark-totals-heading">
            <h2 id="ark-totals-heading" className="part-title">{title}</h2>
            <dl className="mt-5 grid max-w-3xl grid-cols-3 gap-x-6 border-t border-white/10 pt-4">
                {items.map((item) => (
                    <div key={item.label} className="flex flex-col-reverse justify-end">
                        <dt className="text-[0.9375rem] leading-5 text-ink-300">{item.label}</dt>
                        <dd className="part-title">{item.value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

export function ArkOpenCta({title, body, button}: {title: string; body: string; button: string}) {
    return (
        <section>
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{body}</p>
            <Link href="/ark" className="btn btn-main mt-5">
                {button}
            </Link>
        </section>
    );
}

export function ArkUnavailable({text}: {text: string}) {
    return <p className="box max-w-3xl text-base leading-7 text-ink-200">{text}</p>;
}
