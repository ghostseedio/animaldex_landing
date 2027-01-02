import {paragraphsOf} from "@/lib/animal-cases";

/** "In plain words" of an animal's case: what it means for you, what the animal does, one real case. Each is a paragraph of its own. */
export default function PlainWords({text}: {text: string}) {
    return (
        <>
            <h3 className="label">In plain words</h3>
            <div className="mt-1 flex flex-col gap-3 text-lg leading-8 text-ink-100">
                {paragraphsOf(text).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
        </>
    );
}
