/** A section's head, the same everywhere: a numbered plate label over a hairline, the title, a line of intro. */
export default function SectionHead({index, eyebrow, title, intro, id}: {index: string; eyebrow: string; title: string; intro?: string; id: string}) {
    return (
        <header className="grid gap-y-4 md:grid-cols-12 md:gap-x-8">
            <p className="flex items-center gap-3 border-t border-line-200 pt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300 md:col-span-12">
                <span className="text-primary-200 [font-variant-numeric:tabular-nums]">{index}</span>
                <span>{eyebrow}</span>
            </p>
            <h2 id={id} className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:col-span-7 md:text-6xl">{title}</h2>
            {intro ? <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{intro}</p> : null}
        </header>
    );
}
