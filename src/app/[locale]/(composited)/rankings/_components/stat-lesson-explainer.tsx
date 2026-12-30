import Link from "@/app/[locale]/_components/link";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import type {StatLesson, StatLessonExample} from "@/lib/stat-lessons";

type StatLessonExplainerProps = {
    lesson: StatLesson;
    /** What a high and a low number mean for the animal's lesson. */
    high: string;
    low: string;
    highLabel: string;
    lowLabel: string;
};

/** One stat read as a lesson: an animal near the top of its 0 to 100 scale beside one near the foot of it. */
export default function StatLessonExplainer({lesson, high, low, highLabel, lowLabel}: StatLessonExplainerProps) {
    return (
        <div className="grid max-w-2xl grid-cols-2 gap-x-4 md:gap-x-8">
            <StatExample label={highLabel} example={lesson.high} tint={lesson.tint} text={high} />
            <StatExample label={lowLabel} example={lesson.low} tint={lesson.tint} text={low} />
        </div>
    );
}

function StatExample({label, example, tint, text}: {label: string; example: StatLessonExample; tint: string; text: string}) {
    return (
        <div className="min-w-0">
            <Link href={`/animals/${example.pageSlug ?? example.slug}`} className="block max-w-[11rem]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={speciesPictureSrc(example.slug)} alt="" width={176} height={176} loading="lazy" decoding="async" className="aspect-square w-full rounded-control bg-white/[0.06] object-contain p-3" />
                <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-tag bg-white/10">
                    <span className="block h-full" style={{width: `${example.value}%`, backgroundColor: tint}} />
                </span>
                <span className="mt-2 block text-[1.0625rem] font-semibold leading-[1.375rem] text-white">{example.name}</span>
            </Link>
            <p className="label mt-0.5">{label} · {example.value}</p>
            <p className="mt-2 text-base leading-7 text-ink-200">{text}</p>
        </div>
    );
}
