type SectionHeadProps = {
    /** Which step of the app's loop the section shows: 1 photograph, 2 learn, 3 watch. */
    step?: number;
    label?: string;
    title: string;
    intro?: string;
    id: string;
};

/** The step a section shows, as a person says it: "1 Photograph it". */
export function StepLabel({step, label}: {step?: number; label: string}) {
    return (
        <p className="flex items-center gap-2.5 text-[1.0625rem] font-semibold leading-6 text-ink-200">
            {step ? <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-400 text-[0.9375rem] font-bold text-canvas-950 [font-variant-numeric:tabular-nums]">{step}</span> : null}
            {label}
        </p>
    );
}

/** A section's head, the same everywhere: the step it shows (or nothing), the title, and a line beside it. */
export default function SectionHead({step, label, title, intro, id}: SectionHeadProps) {
    return (
        <header className="grid grid-cols-1 gap-y-4 md:grid-cols-12 md:gap-x-8">
            {label ? <div className="md:col-span-12"><StepLabel step={step} label={label} /></div> : null}
            <h2 id={id} className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white md:col-span-7 md:text-6xl">{title}</h2>
            {intro ? <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{intro}</p> : null}
        </header>
    );
}
