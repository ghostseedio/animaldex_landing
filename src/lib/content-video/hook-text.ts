// The opening caption of a planned hook (hook.ts): as big as it fits inside the rubric's safe area. No imports, so
// plan.ts (buildAss) and the tests can use it without a module cycle.

const FRAME_WIDTH = 1080;
const FRAME_HEIGHT = 1920;


/** Barlow Condensed ExtraBold advance widths (units per 1000 em), measured from public/video-fonts. */
const ADVANCE: Record<string, number> = {
    A: 508, B: 477, C: 470, D: 480, E: 441, F: 427, G: 473, H: 483, I: 235, J: 462, K: 505, L: 437, M: 558, N: 522, O: 479, P: 474, Q: 467, R: 481, S: 454,
    T: 485, U: 480, V: 506, W: 707, X: 490, Y: 492, Z: 419, "0": 456, "1": 294, "2": 451, "3": 446, "4": 508, "5": 450, "6": 451, "7": 422, "8": 446, "9": 446,
    " ": 200, "?": 462, "!": 289, "'": 188, "’": 211, ".": 235, ",": 223, "-": 337, ":": 298, "%": 761, "&": 624, "$": 454, "#": 626, "+": 437, "/": 444
};
/** The font's cap height over libass's line box (ascender 1000 + descender 200 = the font size): 700 / 1200. */
export const HOOK_CAP_RATIO = 700 / 1200;
/** The rubric's safe area on 1080x1920 (TikTok/Reels chrome): not the top 220 px, bottom 380 px or right 140 px. */
export const HOOK_SAFE = {top: 220, bottom: 380, left: 70, right: 140} as const;
export const HOOK_MIN_CAP_HEIGHT = 90;
const HOOK_TEXT_TOP = 268;
const HOOK_OUTLINE = 9;
/** Room for the 106% slam on frame 1 and the outline. */
const HOOK_LINE_MAX = Math.floor((FRAME_WIDTH - HOOK_SAFE.left - HOOK_SAFE.right - 2 * HOOK_OUTLINE) / 1.06);

export function hookTextWidth(text: string, fontSize: number) {
    let units = 0;
    for (const char of text.toUpperCase()) units += ADVANCE[char] ?? 480;
    return (units / 1000) * fontSize;
}

export type HookTextLayout = {fontSize: number; lines: string[]; capHeight: number; centerX: number; top: number; box: {left: number; top: number; right: number; bottom: number}};

/**
 * The opening caption, as big as it fits: the largest size from 190 px down to 156 px (cap height 91 px) at
 * which the words wrap into at most three lines inside the safe area; at 156 px a fourth line is allowed.
 */
export function hookTextLayout(text: string): HookTextLayout {
    const words = text.toUpperCase().split(/\s+/).filter(Boolean);
    const wrap = (size: number) => {
        const lines: string[] = [];
        for (const word of words) {
            const trial = lines.length ? `${lines.at(-1)} ${word}` : word;
            if (lines.length && hookTextWidth(trial, size) <= HOOK_LINE_MAX) lines[lines.length - 1] = trial;
            else lines.push(word);
        }
        return lines;
    };
    let fontSize = 190;
    let lines = wrap(fontSize);
    while (fontSize > 156 && (lines.length > 3 || lines.some((line) => hookTextWidth(line, fontSize) > HOOK_LINE_MAX))) {
        fontSize -= 2;
        lines = wrap(fontSize);
    }
    // A single word wider than the line at the smallest size is squeezed horizontally by the renderer (fscx), never shrunk.
    const centerX = Math.round((HOOK_SAFE.left + FRAME_WIDTH - HOOK_SAFE.right) / 2);
    const width = Math.min(HOOK_LINE_MAX, Math.max(...lines.map((line) => hookTextWidth(line, fontSize)))) + 2 * HOOK_OUTLINE;
    return {
        fontSize,
        lines,
        capHeight: Math.round(fontSize * HOOK_CAP_RATIO),
        centerX,
        top: HOOK_TEXT_TOP,
        box: {left: Math.round(centerX - width / 2), right: Math.round(centerX + width / 2), top: HOOK_TEXT_TOP, bottom: Math.round(HOOK_TEXT_TOP + lines.length * fontSize)}
    };
}

/** Whether a layout keeps the rubric: cap height ≥ 90 px and every pixel inside the safe area. */
export function hookTextInSafeArea(layout: HookTextLayout) {
    return layout.capHeight >= HOOK_MIN_CAP_HEIGHT
        && layout.box.left >= HOOK_SAFE.left
        && layout.box.right <= FRAME_WIDTH - HOOK_SAFE.right
        && layout.box.top >= HOOK_SAFE.top
        && layout.box.bottom <= FRAME_HEIGHT - HOOK_SAFE.bottom;
}
