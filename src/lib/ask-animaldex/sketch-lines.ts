// Ported verbatim from the apps' supabase/functions/_shared/sketch-lines.ts (paths only).
/// A sketch that fits the phone.
///
/// The animals draw small sketches in a text block, and the apps draw that block as it is written: a line wider than the screen is cut off on
/// the right. The prompt says how wide a line may be, and a line can still come out wider ("Rest quietly → Pick the minute → Wash them all
/// fast"). So a line that does not fit a small phone is broken here, at its arrows: each step on a line of its own, the arrow leading it.
///
/// Left as they are: a line that fits, a line without arrows, every other block (code, the apps' own `animaldex-…` blocks), everything
/// outside a block, and a line that is part of a drawn box, whose arrows join what stands above and below it.
///
/// The answer arrives in pieces, and words on the screen never move: in such a block a line is shown up to its first arrow, the rest once
/// the line is written to its end and known to fit or not. One place for whole and streamed answers, so both come out the same.

import { followUpMarkerStart } from "@/lib/ask-animaldex/prompt";

/** How many characters fit across a small phone's sketch (a build that says less in `text_columns` gets less). */
export const SKETCH_COLUMNS = 36;

/** What a model calls a block of plain text. Anything else (`js`, `animaldex-flow`) is not a sketch. */
const SKETCH_LANGUAGES = new Set(["", "text", "txt", "plain", "plaintext", "ascii", "diagram"]);

/// A drawn arrow, with a shaft before it or not, needs no room around it; one typed as "->" or "=>" does, or it is part of a word.
const ARROW = /[ \t]*[─━═—–\-=]*[→⟶➜➔➝➡⇒⟹←⟵⇐↔⇄]\uFE0F?|[ \t]+[─━═—–\-=]+>(?=[ \t])/gu;
/// The end of a line still being written that may yet turn out to be an arrow, or the room before one.
const ARROW_BEGUN = /[ \t]*[─━═—–\-=]*>?$/u;
/// Lines, corners and bars: a box, a tree or a table.
const BOX = /[\u2500-\u257F|]/u;
/// Characters twice as wide as a letter in a monospaced font, and those with no width of their own.
const WIDE = /[\u1100-\u115F\u2E80-\u303E\u3041-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|\p{Emoji_Presentation}/u;
const NO_WIDTH = /[\p{Mn}\p{Me}\p{Cf}]/u;

function columns(line: string): number {
  let wide = 0;
  for (const letter of line) wide += NO_WIDTH.test(letter) ? 0 : WIDE.test(letter) ? 2 : 1;
  return wide;
}

/** Where a line may be broken: before each arrow that has a step in front of it. */
function arrows(line: string): Array<{ from: number; at: number }> {
  return [...line.matchAll(ARROW)]
    .map((found) => ({ from: found.index ?? 0, at: (found.index ?? 0) + found[0].length - found[0].trimStart().length }))
    .filter(({ from }) => line.slice(0, from).trim() !== "");
}

/** The line, or its steps one under the other when it is too wide. */
function fitted(line: string, limit: number): string {
  if (columns(line.trimEnd()) <= limit || BOX.test(line.replace(ARROW, ""))) return line;
  const room = line.slice(0, line.length - line.trimStart().length);
  let steps = "";
  let done = 0;
  for (const { from, at } of arrows(line)) {
    steps += `${line.slice(done, from)}\n${room}`;
    done = at;
  }
  return steps + line.slice(done);
}

/** Reads an answer as it is written: what may be shown of each piece. `limit`: characters across (SKETCH_COLUMNS at most). */
export function sketchFitter(limit: number = SKETCH_COLUMNS): { read: (delta: string) => string; end: () => string } {
  const most = Math.min(limit, SKETCH_COLUMNS);
  let block: "none" | "sketch" | "other" = "none";
  let boxed = false;
  let over = false; // Past the follow-up marker nothing is drawn any more.
  let line = "";
  let shown = 0;
  /** What of the line still being written can no longer change its place. */
  const settled = (): number => {
    if (block !== "sketch" || boxed || over || line.trimStart().startsWith("`")) return line.length;
    const first = arrows(line)[0];
    return first ? first.from : line.length - (ARROW_BEGUN.exec(line)?.[0].length ?? 0);
  };
  const ended = (): string => {
    const start = line.trim();
    const inSketch = block === "sketch" && !over && !start.startsWith("```");
    if (inSketch && BOX.test(line.replace(ARROW, ""))) boxed = true;
    const out = (inSketch && !boxed ? fitted(line, most) : line).slice(shown);
    if (followUpMarkerStart(line) >= 0) over = true;
    else if (start.startsWith("```")) {
      if (block !== "none") block = "none";
      else if (!(start.length > 6 && start.endsWith("```"))) {
        block = SKETCH_LANGUAGES.has(start.slice(3).trim().split(/\s+/)[0].toLowerCase()) ? "sketch" : "other";
        boxed = false;
      }
    }
    line = "";
    shown = 0;
    return out;
  };
  return {
    read(delta) {
      let out = "";
      const parts = delta.split("\n");
      parts.forEach((part, index) => {
        line += part;
        if (index < parts.length - 1) {
          out += `${ended()}\n`;
          return;
        }
        const to = Math.max(shown, settled());
        out += line.slice(shown, to);
        shown = to;
      });
      return out;
    },
    end: ended,
  };
}

/** A whole answer with its sketches fitted. */
export function fitSketches(answer: string, limit: number = SKETCH_COLUMNS): string {
  const fitter = sketchFitter(limit);
  return fitter.read(answer) + fitter.end();
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/** The model's answer with its sketches fitted while it arrives. */
export function sketchFittedSource(source: DeltaSource, limit: number = SKETCH_COLUMNS): DeltaSource {
  return async (emit) => {
    const fitter = sketchFitter(limit);
    await source((delta) => {
      const shown = fitter.read(delta);
      if (shown) emit(shown);
    });
    const rest = fitter.end();
    if (rest) emit(rest);
  };
}
