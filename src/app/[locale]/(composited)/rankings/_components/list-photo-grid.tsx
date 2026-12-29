import {CreditedFigure, SourcedSection, SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import Link from "@/app/[locale]/_components/link";
import type {ListBlock} from "@/data/list-extras/types";

/**
 * A list's large photos: one column on a phone, two on a computer, each under its place and name. The first two load at
 * once, the rest as the reader comes to them.
 */
export default function ListPhotoGrid({block}: {block: Extract<ListBlock, {kind: "photos"}>}) {
    return (
        <SourcedSection id={block.id} title={block.title} intro={block.intro}>
            <ol className="grid gap-x-6 gap-y-10 md:grid-cols-2">
                {block.items.map((item, index) => (
                    <li key={item.speciesSlug} className="flex min-w-0 flex-col gap-3">
                        <h3 className="text-xl font-semibold text-white">
                            {index + 1}. <Link href={`/animals/${item.speciesSlug}`} className="underline-offset-2 transition-colors hover:text-primary-100 hover:underline focus-visible:text-primary-100">{item.heading}</Link>
                        </h3>
                        <p className="text-base leading-7 text-ink-200">{item.text}</p>
                        <CreditedFigure photo={item.photo} sizes="(min-width: 1376px) 660px, (min-width: 768px) 50vw, 100vw" priority={index === 0} eager={index === 1} />
                        <div className="flex gap-x-2 text-sm leading-6">
                            <span className="shrink-0 text-ink-300">Source:</span>
                            <SourceLinks sources={item.sources} />
                        </div>
                    </li>
                ))}
            </ol>
        </SourcedSection>
    );
}
