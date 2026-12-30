import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {fillHybrids, type PageHybridsWords} from "@/lib/page-hybrids-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

/** The head of a hybrid's or a fusion's page: the two animals, each a link to its own page, then what comes of them. */
export default function PairHead({animals, artworkAlt, back, title, name, answer, words}: {
    animals: Array<{slug: string; name: string; picture: string}>;
    /** The pictures' alt text, with {name} for the animal. */
    artworkAlt: string;
    /** The way back to the lab. */
    back: string;
    title: ReactNode;
    /** What the pair makes: the creature's name, or the lesson learned. */
    name: string;
    answer: string;
    words: PageHybridsWords;
}) {
    return (
        <header className="grid grid-cols-1 items-center gap-x-12 gap-y-4 md:grid-cols-2">
            <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 md:col-span-2 [&_a:hover]:text-white [&_a]:py-1">
                <Link href={back}>{words.title}</Link>
            </nav>
            {/* First in the page, second on the screen: the title is read before the pictures' names. */}
            <div className="order-last mt-2 flex min-w-0 flex-col items-start gap-3">
                <h1 className="page-title max-w-full">{title}</h1>
                <p className="max-w-full text-xl font-semibold text-white">{name}</p>
                <p className="max-w-xl text-lg leading-8 text-ink-200">{answer}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 [&_img]:mb-2 [&_img]:aspect-square [&_img]:w-full [&_img]:rounded-control [&_img]:bg-white/[0.06] [&_img]:object-contain [&_img]:p-4">
                {animals.map((animal) => (
                    <Link key={animal.slug} href={`/animals/${originalAnimalSlug(animal.slug)}`} className="min-w-0 font-semibold text-white hover:underline">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={animal.picture} alt={fillHybrids(artworkAlt, {name: animal.name})} width={256} height={256} />
                        {animal.name}
                    </Link>
                ))}
            </div>
        </header>
    );
}
