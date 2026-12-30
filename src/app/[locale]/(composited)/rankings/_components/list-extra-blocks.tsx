import {SourcedSection, SourcedTableSection, SourcedTableView, SourceLinks, type SourcedTableLabels} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import ListPhotoGrid from "@/app/[locale]/(composited)/rankings/_components/list-photo-grid";
import Link from "@/app/[locale]/_components/link";
import type {ListBlock} from "@/data/list-extras/types";

/** Where the list's own short tables and answers stand on the page: the full ranking between them is a hundred rows long. */
export function ListJumpLinks({blocks, label = "On this page"}: {blocks: readonly ListBlock[]; label?: string}) {
    if (blocks.length === 0) return null;

    return (
        <nav aria-label={label} className="flex flex-wrap items-center gap-2">
            <span className="label mr-1">{label}</span>
            {blocks.map((block) => {
                const {id, title} = block.kind === "table" ? block.table : block;
                return <a key={id} href={`#${id}`} className="chip chip-link">{title}</a>;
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
                    <Link href={block.more.href} className="link w-fit">{block.more.text}</Link>
                </SourcedSection>
            ) : <SourcedTableSection key={block.table.id} table={block.table} {...labels} />) : (
                <SourcedSection key={block.id} id={block.id} title={block.title} intro={block.intro}>
                    <div className="flex max-w-[44rem] flex-col gap-8">
                        {block.items.map((item) => (
                            <div key={item.question} className="flex flex-col gap-2">
                                <h3 className="part-title-sm">{item.question}</h3>
                                <p className="leading-7 text-ink-200">{item.answer}</p>
                                {item.sources?.length ? <SourceLinks sources={item.sources} /> : null}
                            </div>
                        ))}
                    </div>
                </SourcedSection>
            ))}
        </>
    );
}
