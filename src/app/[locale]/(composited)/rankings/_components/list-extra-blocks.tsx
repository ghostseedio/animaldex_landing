import {SourcedSection, SourcedTableSection, SourcedTableView, SourceLinks, type SourcedTableLabels} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import ListPhotoGrid from "@/app/[locale]/(composited)/rankings/_components/list-photo-grid";
import Link from "@/app/[locale]/_components/link";
import type {ListBlock} from "@/data/list-extras/types";

/** Where the list's own short tables and answers stand on the page: the full ranking between them is a hundred rows long. */
export function ListJumpLinks({blocks, label = "On this page"}: {blocks: readonly ListBlock[]; label?: string}) {
    if (blocks.length === 0) return null;

    return (
        <nav aria-label={label} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-base leading-7">
            <span className="text-ink-300">{label}:</span>
            {blocks.map((block) => {
                const {id, title} = block.kind === "table" ? block.table : block;
                return <a key={id} href={`#${id}`} className="text-primary-200 underline underline-offset-2 transition-colors hover:text-primary-100 focus-visible:text-primary-100">{title}</a>;
            })}
        </nav>
    );
}

/** A list's own short tables and answers (src/data/list-extras), each a section of the page. */
export default function ListExtraBlocks({blocks, ...labels}: {blocks?: readonly ListBlock[]} & SourcedTableLabels) {
    return (
        <>
            {blocks?.map((block) => block.kind === "photos" ? <ListPhotoGrid key={block.id} block={block} /> : block.kind === "table" ? (block.more ? (
                <SourcedSection key={block.table.id} id={block.table.id} title={block.table.title} intro={block.table.intro}>
                    <SourcedTableView table={block.table} {...labels} />
                    <Link href={block.more.href} className="w-fit text-sm font-semibold text-primary-200 underline underline-offset-2 transition-colors hover:text-primary-100 focus-visible:text-primary-100">{block.more.text}</Link>
                </SourcedSection>
            ) : <SourcedTableSection key={block.table.id} table={block.table} {...labels} />) : (
                <SourcedSection key={block.id} id={block.id} title={block.title} intro={block.intro}>
                    <div className="flex max-w-3xl flex-col gap-6">
                        {block.items.map((item) => (
                            <div key={item.question} className="flex flex-col gap-2">
                                <h3 className="text-xl font-semibold text-white">{item.question}</h3>
                                <p className="text-base leading-7 text-ink-200">{item.answer}</p>
                                {item.sources?.length ? <SourceLinks sources={item.sources} /> : null}
                            </div>
                        ))}
                    </div>
                </SourcedSection>
            ))}
        </>
    );
}
