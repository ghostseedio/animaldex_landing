/** The sourced parts of a page (sourced-content.ts) in its plain-text copy: the same rows, the same sources, the same credits. */
import {animalLink} from "@/lib/machine-copies/catalogue";
import {pageUrl} from "@/lib/machine-copies/links";
import {blocks, link, plain, section, sentence, table} from "@/lib/machine-copies/markdown";
import type {CreditedPhoto, CreditedVideo, ShortAnswer, SourcedCell, SourcedTable, SourceLink} from "@/lib/sourced-content";
import {getAbsoluteAssetUrl} from "@/lib/site";

export function sourcesInText(sources: readonly SourceLink[] | undefined): string {
    return (sources ?? []).map((source) => link(source.name, source.url)).join(", ");
}

function cellInText(cell: SourcedCell): string {
    if (typeof cell === "string") return plain(cell);
    const text = cell.href ? link(cell.text, cell.href.startsWith("/") ? pageUrl(cell.href) : cell.href) : plain(cell.text);
    return cell.sources?.length ? `${text} (${sourcesInText(cell.sources)})` : text;
}

/** A table without its heading. */
export function sourcedRows(data: SourcedTable): string | null {
    const withSources = data.rows.some((row) => row.sources?.length);

    return table(
        [...(data.ranked ? ["Rank"] : []), ...data.columns, ...(withSources ? ["Source"] : [])],
        data.rows.map((row, index) => [
            ...(data.ranked ? [String(index + 1)] : []),
            ...row.cells.map((cell, at) => at === 0 && row.speciesSlug ? animalLink(row.speciesSlug, typeof cell === "string" ? cell : cell.text) : cellInText(cell)),
            ...(withSources ? [sourcesInText(row.sources)] : [])
        ])
    );
}

export function sourcedSection(data: SourcedTable): string | null {
    const sources = sourcesInText(data.noteSources);

    return section(data.title, data.intro && sentence(data.intro), sourcedRows(data), data.note && `${sentence(data.note)}${sources ? ` Source: ${sources}.` : ""}`);
}

export function shortAnswers(title: string, items: readonly ShortAnswer[], intro?: string): string | null {
    return section(title, intro && sentence(intro), ...items.map((item) => {
        const sources = sourcesInText(item.sources);
        return `**${plain(item.question)}** ${sentence(item.answer)}${sources ? ` Source: ${sources}.` : ""}`;
    }));
}

export function photoInText(photo: CreditedPhoto): string | null {
    const marks = (photo.marks ?? []).map((mark, index) => `${index + 1}. ${sentence(mark.text)}`).join(" ");

    return blocks(
        `![${plain(photo.alt)}](${getAbsoluteAssetUrl(photo.src)})`,
        [photo.caption && sentence(photo.caption), marks, `Photo: ${link(photo.author, photo.sourceUrl)}, ${photo.licenceUrl ? link(photo.licence, photo.licenceUrl) : plain(photo.licence)}.`].filter(Boolean).join(" ")
    );
}

export function videoInText(video: CreditedVideo): string {
    return `${video.about ? `${sentence(video.about)} ` : ""}Video: ${link(video.title, `https://www.youtube.com/watch?v=${video.youtubeId}`)}, by ${link(video.channel, video.channelUrl)}.`;
}
