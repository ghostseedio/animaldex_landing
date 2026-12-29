/**
 * Small pieces of Markdown for the plain-text copies. Each piece takes values that may be missing and leaves itself out
 * when it has nothing to say, so a copy never carries an empty heading, "undefined" or "null".
 */
export type Piece = string | null | undefined | false;

/** The characters Markdown reads as markup, kept as characters. */
export function escaped(value: string): string {
    return value.replace(/[\\`*[\]]/g, "\\$&").replace(/<(?=[a-z/!])/gi, "&lt;");
}

/** Running text on one line. */
export function plain(value: string | null | undefined): string {
    return escaped((value ?? "").replace(/\s+/g, " ").trim());
}

/** Running text that ends as a sentence. Our lists hold fragments ("Bushy tail") next to full sentences. */
export function sentence(value: string | null | undefined): string {
    const text = plain(value);
    return !text || /[.!?…:]["'’”)\\\]]*$/.test(text) ? text : `${text}.`;
}

export function link(label: string, url: string): string {
    // Some readers end the link at the first bracket of an address, as in older DOIs: "S0960-9822(99)80089-X".
    const address = url.replace(/\(/g, "%28").replace(/\)/g, "%29");
    return `[${plain(label)}](${address})`;
}

/** Bullets, one per line. */
export function list(items: readonly Piece[]): string | null {
    const lines = items.filter((item): item is string => Boolean(item)).map((item) => `- ${item}`);
    return lines.length > 0 ? lines.join("\n") : null;
}

/** "- **Diet:** Rodents, rabbits, birds." A row without a value is not shown. The values are Markdown already. */
export function facts(rows: readonly (readonly [label: string, value: Piece])[]): string | null {
    return list(rows.map(([label, value]) => value ? `**${label}:** ${value}` : null));
}

export function table(headers: readonly string[], rows: readonly (readonly string[])[]): string | null {
    if (rows.length === 0) return null;
    const line = (cells: readonly string[]) => `| ${cells.map((cell) => (cell || "-").replace(/\|/g, "\\|")).join(" | ")} |`;
    return [line(headers), `|${headers.map(() => " --- |").join("")}`, ...rows.map(line)].join("\n");
}

/** The pieces that are there, a blank line apart. */
export function blocks(...pieces: readonly Piece[]): string | null {
    const kept = pieces.filter((piece): piece is string => Boolean(piece));
    return kept.length > 0 ? kept.join("\n\n") : null;
}

/** A heading with what stands under it; nothing at all when nothing does. */
export function section(title: string, ...pieces: readonly Piece[]): string | null {
    const body = blocks(...pieces);
    return body ? `## ${plain(title)}\n\n${body}` : null;
}

export type FrontMatter = {title: string; url: string; type: string} & Record<string, string | number | null | undefined>;

/** A whole copy: front matter (YAML), one title, then the pieces. */
export function markdownDocument(front: FrontMatter, title: string, ...pieces: readonly Piece[]): string {
    // A JSON string is a YAML string too, whatever is in it.
    const fields = Object.entries(front)
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
    return `${blocks(`---\n${fields.join("\n")}\n---`, `# ${plain(title)}`, ...pieces)}\n`;
}

/** The day of a date in our data ("2026-08-13T05:01:00.525774+00:00" → "2026-08-13"); null when there is none. */
export function day(value: string | null | undefined): string | null {
    return value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

/** Each text once, compared without case, spaces at the ends or a last full stop. */
export function distinct(values: readonly (string | null | undefined)[]): string[] {
    const seen = new Set<string>();
    return values.flatMap((value) => {
        const text = value?.trim();
        const key = text?.toLowerCase().replace(/\.$/, "");
        if (!text || !key || seen.has(key)) return [];
        seen.add(key);
        return [text];
    });
}
