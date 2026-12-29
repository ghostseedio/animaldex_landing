import Link from "@/app/[locale]/_components/link";
import {splitSpeciesLinks} from "@/lib/species-text-links";

/**
 * A text with links to the other animals it names (marked in it by species-text-links). The links take their look from
 * the block around them, so none carries its own classes.
 */
export default function SpeciesText({text}: {text: string}) {
    return (
        <>
            {splitSpeciesLinks(text).map((part, index) => (
                typeof part === "string" ? part : <Link key={index} href={`/animals/${part.slug}`}>{part.text}</Link>
            ))}
        </>
    );
}
