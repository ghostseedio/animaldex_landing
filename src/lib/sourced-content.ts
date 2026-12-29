/**
 * The shapes our sourced parts are made of: a list's short tables, a matchup's facts, what people believed about an
 * animal, a photo or a film in an article. One shape each, so one component draws them everywhere
 * (_components/sourced-blocks.tsx), the text copies write them the same way (machine-copies/sourced.ts), and one test
 * can look over them all.
 */

/** A page that holds the fact: the exact page, not the front page of its site. */
export type SourceLink = {name: string; url: string};

/** What a cell says. A cell with sources of its own shows them under its words; the row's stand in the last column. */
export type SourcedCell = string | {text: string; href?: string; sources?: SourceLink[]};

export type SourcedRow = {
    /** The first cell names the row. */
    cells: SourcedCell[];
    sources?: SourceLink[];
    /** The animal the row is about: its drawing stands before the first cell, which links to its page. */
    speciesSlug?: string;
};

export type SourcedTable = {
    id: string;
    title: string;
    intro?: string;
    /** One name per cell. The column with the sources is added by itself. */
    columns: string[];
    rows: SourcedRow[];
    /** A ranking: the rows are numbered. */
    ranked?: boolean;
    /** Said once under the table: what was counted, or what is missing. */
    note?: string;
    /** Where the note's own facts come from. */
    noteSources?: SourceLink[];
};

/** A question people ask in these words, answered in two or three sentences. */
export type ShortAnswer = {question: string; answer: string; sources?: SourceLink[]};

export type PhotoCredit = {
    author: string;
    /** As its own page writes it: "CC BY-SA 4.0", "CC0", "Public domain". */
    licence: string;
    licenceUrl?: string;
    /** The photo's own page, where the licence was read. */
    sourceUrl: string;
    /** What we did to it: "Cropped." */
    changes?: string;
};

export type CreditedPhoto = PhotoCredit & {
    src: string;
    alt: string;
    width: number;
    height: number;
    caption?: string;
    /** Numbered points on the photo, placed in percent of its width and height; the words stand under it. */
    marks?: {x: number; y: number; text: string}[];
};

/** Somebody else's film, shown in the player of the site it is on, with its maker named. */
export type CreditedVideo = {youtubeId: string; title: string; channel: string; channelUrl: string; about?: string};

const OPEN_LICENCE = /^(Public domain|CC0( 1\.0)?|CC BY(-SA)? \d\.\d( [A-Za-z]+)?|Open Government Licence v\d\.\d)$/;

/** Words that belong in a note to a colleague, not on a page; "todo" in small letters is the Portuguese for "whole". */
const NOTE_TO_SELF = /\b(TODO|TBD|FIXME|SEO|NaN)\b|\btodo:/;
const LEFT_OVER = /\b(lorem ipsum|undefined|null)\b|\[\s*(source|citation|check)[^\]]*\]/i;

function textProblems(where: string, text: string | undefined): string[] {
    if (text === undefined) return [];
    if (!text.trim()) return [`${where}: empty`];
    return NOTE_TO_SELF.test(text) || LEFT_OVER.test(text) ? [`${where}: a note to ourselves in "${text.slice(0, 60)}"`] : [];
}

export function sourceProblems(where: string, sources: readonly SourceLink[] | undefined): string[] {
    return (sources ?? []).flatMap((source) => {
        if (!source.name.trim()) return [`${where}: a source without a name`];
        let url: URL;
        try {
            url = new URL(source.url);
        } catch {
            return [`${where}: ${source.url} is not an address`];
        }
        if (url.protocol !== "https:") return [`${where}: ${source.url} is not https`];
        return url.pathname === "/" && !url.search ? [`${where}: ${source.url} is a front page, not the page with the fact`] : [];
    });
}

export const cellText = (cell: SourcedCell) => (typeof cell === "string" ? cell : cell.text);
const cellSources = (cell: SourcedCell) => (typeof cell === "string" ? [] : cell.sources ?? []);

/** What is wrong with a table; nothing when every row says something, in every column, and can prove it. */
export function tableProblems(table: SourcedTable): string[] {
    return [
        ...textProblems(`${table.id} title`, table.title),
        ...textProblems(`${table.id} intro`, table.intro),
        ...textProblems(`${table.id} note`, table.note),
        ...(table.noteSources ? sourceProblems(`${table.id} note`, table.noteSources) : []),
        ...(table.rows.length === 0 ? [`${table.id}: no rows`] : []),
        ...table.rows.flatMap((row, index) => {
            const where = `${table.id} row ${index + 1}`;
            const sources = [...(row.sources ?? []), ...row.cells.flatMap(cellSources)];

            return [
                ...(row.cells.length === table.columns.length ? [] : [`${where}: ${row.cells.length} cells under ${table.columns.length} columns`]),
                ...row.cells.flatMap((cell) => textProblems(where, cellText(cell))),
                ...(sources.length > 0 ? sourceProblems(where, sources) : [`${where}: no source`])
            ];
        })
    ];
}

export function answerProblems(answer: ShortAnswer): string[] {
    return [
        ...textProblems("question", answer.question),
        ...textProblems(answer.question, answer.answer),
        ...sourceProblems(answer.question, answer.sources)
    ];
}

/** What is wrong with a photo. `isThere` looks for the file under public/. */
export function photoProblems(photo: CreditedPhoto, isThere: (src: string) => boolean): string[] {
    const where = photo.src;

    return [
        ...(photo.src.startsWith("/images/") && isThere(photo.src) ? [] : [`${where}: no such file`]),
        ...textProblems(`${where} alt`, photo.alt),
        ...textProblems(`${where} caption`, photo.caption),
        ...textProblems(`${where} author`, photo.author),
        ...(photo.width > 0 && photo.height > 0 ? [] : [`${where}: no size`]),
        ...(OPEN_LICENCE.test(photo.licence) ? [] : [`${where}: "${photo.licence}" is not a licence we may use`]),
        ...(photo.licenceUrl || photo.licence === "Public domain" ? [] : [`${where}: no link to its licence`]),
        ...sourceProblems(where, [{name: photo.author, url: photo.sourceUrl}, ...(photo.licenceUrl ? [{name: photo.licence, url: photo.licenceUrl}] : [])]),
        ...(photo.marks ?? []).flatMap((mark) => [
            ...(mark.x >= 0 && mark.x <= 100 && mark.y >= 0 && mark.y <= 100 ? [] : [`${where}: a mark outside the photo`]),
            ...textProblems(`${where} mark`, mark.text)
        ])
    ];
}

export function videoProblems(video: CreditedVideo): string[] {
    return [
        ...(/^[\w-]{11}$/.test(video.youtubeId) ? [] : [`${video.title}: "${video.youtubeId}" is not a film`]),
        ...textProblems("film title", video.title),
        ...textProblems("film channel", video.channel),
        ...textProblems(`${video.title} about`, video.about),
        ...sourceProblems(video.title, [{name: video.channel, url: video.channelUrl}])
    ];
}
