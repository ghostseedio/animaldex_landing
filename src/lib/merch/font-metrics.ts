/**
 * Tiny TrueType advance-width reader (cmap format 4 + hmtx) so the T-shirt generator can fit text to a
 * width before Satori draws it. Kerning is ignored; callers keep a few percent of slack.
 */
export type FontMetrics = {unitsPerEm: number; advance: (codePoint: number) => number};

export function readFontMetrics(data: Buffer): FontMetrics {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const numTables = view.getUint16(4);
    const tables = new Map<string, number>();
    for (let i = 0; i < numTables; i++) {
        const rec = 12 + i * 16;
        const tag = String.fromCharCode(view.getUint8(rec), view.getUint8(rec + 1), view.getUint8(rec + 2), view.getUint8(rec + 3));
        tables.set(tag, view.getUint32(rec + 8));
    }
    const head = tables.get("head");
    const hhea = tables.get("hhea");
    const hmtx = tables.get("hmtx");
    const cmap = tables.get("cmap");
    if (head === undefined || hhea === undefined || hmtx === undefined || cmap === undefined) throw new Error("font_tables_missing");
    const unitsPerEm = view.getUint16(head + 18);
    const numberOfHMetrics = view.getUint16(hhea + 34);

    // Find a format-4 Unicode subtable.
    const numSub = view.getUint16(cmap + 2);
    let sub = -1;
    for (let i = 0; i < numSub; i++) {
        const platform = view.getUint16(cmap + 4 + i * 8);
        const encoding = view.getUint16(cmap + 6 + i * 8);
        const offset = view.getUint32(cmap + 8 + i * 8);
        if (view.getUint16(cmap + offset) === 4 && (platform === 3 || platform === 0) && (encoding === 1 || platform === 0)) {
            sub = cmap + offset;
            break;
        }
    }
    if (sub < 0) throw new Error("font_cmap4_missing");
    const segX2 = view.getUint16(sub + 6);
    const endCodes = sub + 14;
    const startCodes = endCodes + segX2 + 2;
    const idDeltas = startCodes + segX2;
    const idRangeOffsets = idDeltas + segX2;

    const glyphFor = (cp: number): number => {
        if (cp > 0xffff) return 0;
        for (let i = 0; i < segX2 / 2; i++) {
            const end = view.getUint16(endCodes + i * 2);
            if (cp > end) continue;
            const start = view.getUint16(startCodes + i * 2);
            if (cp < start) return 0;
            const delta = view.getInt16(idDeltas + i * 2);
            const rangeOffsetPos = idRangeOffsets + i * 2;
            const rangeOffset = view.getUint16(rangeOffsetPos);
            if (rangeOffset === 0) return (cp + delta) & 0xffff;
            const glyph = view.getUint16(rangeOffsetPos + rangeOffset + (cp - start) * 2);
            return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
        }
        return 0;
    };
    const cache = new Map<number, number>();
    const advance = (cp: number) => {
        const hit = cache.get(cp);
        if (hit !== undefined) return hit;
        const glyph = glyphFor(cp);
        const idx = Math.min(glyph, numberOfHMetrics - 1);
        const value = view.getUint16(hmtx + idx * 4);
        cache.set(cp, value);
        return value;
    };
    return {unitsPerEm, advance};
}

/** Width in px of `text` at `size` px, plus `letterSpacingEm` per character. */
export function textWidth(metrics: FontMetrics, text: string, size: number, letterSpacingEm = 0): number {
    let units = 0;
    let count = 0;
    for (const ch of text) {
        units += metrics.advance(ch.codePointAt(0) ?? 32);
        count++;
    }
    return (units / metrics.unitsPerEm) * size + letterSpacingEm * size * Math.max(0, count - 1);
}

/** Largest size in [min, max] at which `text` fits `width`; null when it does not fit even at `min`. */
export function fitSize(metrics: FontMetrics, text: string, width: number, max: number, min: number, letterSpacingEm = 0): number | null {
    const atOne = textWidth(metrics, text, 1, letterSpacingEm);
    if (atOne <= 0) return max;
    const size = Math.floor(Math.min(max, width / atOne));
    return size >= min ? size : null;
}

/** Greedy word wrap into at most `maxLines` lines at `size`; null when it does not fit. */
export function wrapLines(metrics: FontMetrics, text: string, width: number, size: number, maxLines: number): string[] | null {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (textWidth(metrics, next, size) <= width) {
            line = next;
            continue;
        }
        if (!line) return null; // a single word wider than the line
        lines.push(line);
        line = word;
        if (textWidth(metrics, line, size) > width) return null;
    }
    if (line) lines.push(line);
    return lines.length <= maxLines ? lines : null;
}
