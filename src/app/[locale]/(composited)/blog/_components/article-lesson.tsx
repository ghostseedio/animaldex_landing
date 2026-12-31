import Link from "@/app/[locale]/_components/link";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import type {ArticleLesson as Lesson} from "@/data/symbolism-articles";

/** Over the text of a symbolism article: the way to the animal's lesson page. English only, like the lessons. */
export default function ArticleLesson({data}: {data: Lesson}) {
    return (
        <section className="max-w-[44rem]">
            <h2 className="label mb-2">Its lesson</h2>
            <ul className="picks !grid-cols-1">
                <li>
                    <Link href={`/animal-powers/${data.slug}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img loading="lazy" decoding="async" src={speciesPictureSrc(data.slug)} alt="" width={64} height={64} />
                        <div>
                            <h3>{data.title}</h3>
                            <p>{data.text}</p>
                        </div>
                    </Link>
                </li>
            </ul>
        </section>
    );
}
