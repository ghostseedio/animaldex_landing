/**
 * The words of an article's part that is written as HTML: a chart, a quiz, or a section made by hand in the admin. The
 * page draws such a part in a frame, with a script, so a reader that runs no scripts sees nothing of it. The text copy
 * (machine-copies/articles.ts) and the page's own <noscript> say it in words.
 */
import {formatNumber, readEmbedSpec, type EmbedSpec} from "@/lib/blog-generator/embeds";

export type PartWords =
    | {kind: "heading"; text: string}
    | {kind: "text"; text: string}
    | {kind: "list"; items: string[]}
    | {kind: "table"; columns: string[]; rows: string[][]};

export type HtmlPart = {title: string; words: PartWords[]; links: {text: string; href: string}[]};

export function htmlPartInWords(title: string, html: string): HtmlPart {
    const spec = readEmbedSpec(html);
    if (spec) return {title: spec.title, words: embedInWords(spec), links: []};

    // Words in small tags beside each other stay apart; links beside each other are cards, each with its own line.
    const seen = html.replace(UNSEEN, " ").replace(/<\/span>\s*<span/gi, "</span> <span").replace(/<\/a>\s*<a\s/gi, "</a><div></div><a ");
    const links = [...seen.matchAll(/<a\s[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
        .map(([, href, inside]) => ({text: oneLine(inside.replace(/<[^>]+>/g, " ")), href: decoded(href)}))
        .filter((link) => link.text);
    return {title, words: withoutOwnTitle(title, sectionInWords(seen)), links};
}

function embedInWords(spec: EmbedSpec): PartWords[] {
    switch (spec.kind) {
        case "bar":
            return [
                listed(spec.bars.filter((bar) => Number.isFinite(bar.value)).map((bar) => `${bar.label}: ${formatNumber(bar.value)} ${spec.unit}${bar.note ? ` (${bar.note})` : ""}`)),
                ...underneath(spec.caption)
            ];
        case "duel":
            return [
                {kind: "table", columns: ["Compared", spec.left, spec.right], rows: spec.metrics.map((metric) => [metric.label, metric.leftLabel || formatNumber(metric.left), metric.rightLabel || formatNumber(metric.right)])},
                ...underneath(spec.caption)
            ];
        case "timeline":
            return [listed(spec.events.map((event) => `${event.when}: ${oneText([event.title, event.body])}`)), ...underneath(spec.caption)];
        case "quiz":
            return [listed(spec.questions.filter((question) => question.options[question.answer]).map((question) => oneText([question.question, question.options[question.answer], question.explanation])))];
        case "flipcards":
            return [listed(spec.cards.map((card) => /[.!?:]$/.test(card.front.trim()) ? `${card.front} ${card.back}` : `${card.front}: ${card.back}`))];
    }
}

const listed = (items: string[]): PartWords => ({kind: "list", items: items.map(oneLine)});
const underneath = (text?: string): PartWords[] => text ? [{kind: "text", text}] : [];

/** What nobody reads: styles, scripts, drawings and remarks. */
const UNSEEN = /<!--[\s\S]*?-->|<(style|script|svg|noscript|template)\b[\s\S]*?<\/\1\s*>/gi;
/** Tags that stand inside a line. Every other tag ends one. */
const IN_LINE = /^(a|abbr|b|br|cite|code|em|i|img|label|mark|q|s|small|span|strong|sub|sup|time|u|wbr)$/;

/** Headings, paragraphs, lists and tables in the order of the page. The words of a card stand together in its list item. */
function sectionInWords(html: string): PartWords[] {
    const words: PartWords[] = [];
    let line = "";
    let item: string[] | null = null;
    let cell: string[] | null = null;
    let row: {cells: string[]; heads: number} | null = null;
    let grid: {columns: string[]; rows: string[][]} | null = null;
    let listDepth = 0;
    let items: string[] = [];

    const endLine = (kind: "heading" | "text" = "text") => {
        const text = oneLine(line);
        line = "";
        if (text) (cell ?? item)?.push(text) ?? words.push({kind, text});
    };

    for (const token of html.split(/(<[^>]+>)/)) {
        const tag = token.match(/^<(\/?)([a-z][a-z0-9]*)/i);
        if (!tag) {
            line += token;
            continue;
        }
        const name = tag[2].toLowerCase();
        const closes = tag[1] === "/";
        if (IN_LINE.test(name)) {
            if (name === "br") line += " ";
            continue;
        }

        endLine(closes && /^h[1-6]$/.test(name) ? "heading" : "text");
        if (name === "ul" || name === "ol") {
            listDepth += closes ? -1 : 1;
            if (closes && listDepth === 0 && items.length > 0) {
                words.push({kind: "list", items});
                items = [];
            }
        } else if (name === "li" && listDepth === 1) {
            if (closes && item?.length) items.push(oneText(item));
            item = closes ? null : [];
        } else if (name === "table") {
            if (closes && grid?.rows.length) words.push({kind: "table", ...grid});
            grid = closes ? null : {columns: [], rows: []};
        } else if (name === "tr" && grid) {
            if (closes && row?.cells.length) {
                if (row.heads === row.cells.length && grid.columns.length === 0) grid.columns = row.cells;
                else grid.rows.push(row.cells);
            }
            row = closes ? null : {cells: [], heads: 0};
        } else if ((name === "td" || name === "th") && row) {
            if (closes && cell) {
                row.cells.push(oneText(cell));
                row.heads += name === "th" ? 1 : 0;
            }
            cell = closes ? null : [];
        }
    }
    endLine();
    return words;
}

/** The part's own heading, and the small line above it, are said already by whoever shows the part. */
function withoutOwnTitle(title: string, words: PartWords[]): PartWords[] {
    const own = words.findIndex((piece) => piece.kind === "heading" && piece.text.toLowerCase() === oneLine(title).toLowerCase());
    return own >= 0 && own <= 2 ? words.slice(own + 1) : words;
}

/** One text of several: "Air", "Peregrine falcon" → "Air. Peregrine falcon". */
function oneText(texts: readonly string[]): string {
    return texts.map(oneLine).filter(Boolean).map((text, index, all) => index === all.length - 1 || /[.!?…:]["'’”)]*$/.test(text) ? text : `${text}.`).join(" ");
}

const NAMED: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
    times: "×", deg: "°", middot: "·", bull: "•", rarr: "→", larr: "←", minus: "−", frac12: "½", eacute: "é", sup2: "²", asymp: "≈"
};

function decoded(text: string): string {
    return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z0-9]+));/gi, (whole, decimal, hex, name) => {
        if (name) return NAMED[name] ?? whole;
        const code = decimal ? Number(decimal) : parseInt(hex, 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
}

function oneLine(text: string): string {
    return decoded(text).replace(/\s+/g, " ").trim();
}
