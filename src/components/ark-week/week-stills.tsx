import type {WeekDay} from "@/components/ark-week/example";

/**
 * The days side by side: pushed with a finger or the arrow keys on a phone, all at once where there is room.
 * `isHidden`: only for whoever listens to the page, as long as nobody asks for less motion. Then it is no stop for the keyboard.
 */
export default function WeekStills({days, isHidden = false, heading: Heading = "h3"}: {days: readonly WeekDay[]; isHidden?: boolean; heading?: "h3" | "h4"}) {
    return (
        <ol tabIndex={isHidden ? undefined : 0} className={`${isHidden ? "motion-reduce:overflow-x-auto [@media(scripting:none)]:overflow-x-auto" : "overflow-x-auto"} flex snap-x snap-mandatory scroll-px-4 gap-3 overscroll-x-contain px-4 pb-2 md:scroll-px-8 md:px-8 lg:grid lg:grid-cols-4 lg:gap-x-4 lg:gap-y-8 lg:overflow-visible`}>
            {days.map(({day, left, line, src}, index) => (
                <li key={index} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-auto">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" width={960} height={720} loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded-control object-cover" />
                    <Heading className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 font-display text-xl font-bold leading-7 text-white">
                        <span>{day}</span> <span className="tabular-nums text-ink-300">{left}</span>
                    </Heading>
                    <p className="text-base leading-6 text-ink-200">{line}</p>
                </li>
            ))}
        </ol>
    );
}
