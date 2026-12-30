import Link from "@/app/[locale]/_components/link";
import type {AnimalCase} from "@/lib/animal-cases";

/** The short version of an animal's case, under its lesson: the answer, the clues it rests on, and the way to the whole. */
export default function SpeciesCaseShort({data, href}: {data: AnimalCase; href: string}) {
    return (
        <div className="mt-10 max-w-[52rem]">
            <h3 className="part-title-sm">How we found this lesson</h3>
            <p className="mt-2 text-lg font-semibold leading-8 text-white">{data.sentence}</p>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 leading-7 text-ink-200">
                {data.strongestClues.map((clue) => <li key={clue.clue}>{clue.text}</li>)}
            </ul>
            {data.darkSide ? <p className="mt-3 leading-7 text-ink-200"><span className="font-semibold text-ink-100">Its dark side: </span>{data.darkSide}</p> : null}
            <Link href={`${href}#case`} className="btn btn-second mt-5">See the full case</Link>
        </div>
    );
}
