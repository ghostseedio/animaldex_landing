// Web twin of AnimalDex supabase/functions/_shared/reply-shape.ts (app commit b38200213). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// What a model hangs on its answer in a shape of its own, put back into ours.
///
/// The owner, 26 December 2026: under a tortoise's answer stood `<script type="application/json"> { "follow_ups": [ "How does your metabolism
/// …" ] } </script>`, word for word. The model had written its follow-up questions as it knows them from web pages instead of after our line
/// (§§FOLLOW_UPS§§), and nobody looked for that. Once in 21 days, and in any language and with any model it can come again.
///
/// ownShape finds where such a tail begins (a script or json tag, an object that starts with follow-ups, a "Follow-ups:" heading), ends the
/// answer there and writes the questions after our line. An answer in our shape comes back as it is. While an answer is still arriving, what
/// may yet become such a tail is held back; what has gone out only ever grows. A block of the model's own making goes the same way
/// (withoutStrangeBlocks).

const TAIL_START = new RegExp(
  [
    // <script type="application/json">, <json>, <follow_ups>, </answer>: no animal writes a tag of these.
    "<\\/?(?:script|json|follow[\\w-]*|answer|output|response)\\b[^>]*>?",
    // ```json { "follow_ups": [ … or the same without a fence.
    "(?:```(?:json)?\\s*)?\\{\\s*\"follow[\\s_-]?ups?(?:_prompts)?\"\\s*:",
    // A line of its own: Follow-ups: / **Follow-up questions:**
    "(?<=^|\\n)[ \\t]*[*#_ ]*\"?follow[ _-]?ups?(?: questions| prompts)?\"?[*_ ]*:[*_ ]*(?=\\s*(?:\\n|\\[|$))",
  ].join("|"),
  "i",
);
/// The end of a text still arriving that may become the start of one (no more than that, or every sentence with an F would wait).
const FOLLOW = "f(?:o(?:l(?:l(?:o(?:w(?:[ _-]?(?:u(?:p(?:s?(?: [a-z]*)?)?)?)?)?)?)?)?)?)?";
const MAY_START = new RegExp(
  `(?:<\\/?[a-z_-]*|(?:\`\`\`(?:json)?\\s*)?\\{\\s*(?:"[a-z _-]*"?\\s*)?|\`{1,3}(?:j(?:s(?:on?)?)?)?\\s*|(?<=^|\\n)[ \\t]*(?:[*#_ ]*"?${FOLLOW}"?[*_ ]*|[*#_]+"?))$`,
  "i",
);
/// Our own hidden lines (NEXT:, INTENT:, …) after the questions stay.
const HIDDEN_LINE = /^[A-Z][A-Z_]{2,}:/;

function questionsIn(tail: string): string[] {
  const body = tail.replace(TAIL_START, "\n");
  // (A name before a colon is no question; it is read along, or its last quote would be taken for a first.)
  const quoted = [...body.matchAll(/"((?:[^"\\\n]|\\.)+)"(\s*:)?/g)].filter((m) => !m[2]).map((m) => {
    try {
      return JSON.parse(`"${m[1]}"`) as string;
    } catch {
      return m[1];
    }
  });
  const lines = body.split("\n").map((line) => line.trim()).filter((line) => line && !HIDDEN_LINE.test(line) && !/[<>{}[\]]|```/.test(line));
  return (quoted.length > 0 ? quoted : lines.map((line) => line.replace(/^[-*\d.)\s]+/, ""))).map((q) => q.trim())
    .filter((q) => q.length > 1 && q.length <= 120).slice(0, 3);
}

/// A block of ours: our cards and pictures, and the plain drawing we ask for.
const OUR_BLOCK = /^(?:text|animaldex-[a-z0-9-]+)$/i;
/// What only a drawing holds: it stays, whatever its block is called.
const DRAWN = /[\u2190-\u21ff\u2500-\u257f\u25b2-\u25c4]|--?>|<--?|\s\|\s/;
/// A line of a machine's: "ark", "action: come", "{", "\"id\": 3".
const CODE_LINE = /^\s*(?:[a-z][a-z0-9_.-]*(?: [a-z][a-z0-9_.-]*){0,2}\s*[:=].*|[a-z][a-z0-9_.-]*|[{}[\]<"].*)$/;

/**
 * A block the model made up. A dog told to come wrote, after its sentence, a block of its own with "ark" and "action: come" in it (live, 26
 * December 2026), and the apps show such a block word for word. Lines for a machine go; words that were only framed lose the frame; a drawing
 * stays. While it is still arriving, it waits.
 */
function withoutStrangeBlocks(raw: string, marker: string, final: boolean): string {
  let out = "", rest = raw;
  while (true) {
    const open = /(^|\n)[ \t]*```/.exec(rest);
    if (!open) return out + rest;
    const from = open.index + open[1].length;
    const lineEnd = rest.indexOf("\n", from);
    const opening = rest.slice(open.index + open[0].length, lineEnd < 0 ? undefined : lineEnd).trim();
    if (lineEnd < 0 && !final && !opening.includes("```")) return out + rest.slice(0, from).trimEnd();
    if (OUR_BLOCK.test(opening)) {
      const close = /\n[ \t]*```[^\n]*/.exec(lineEnd < 0 ? "" : rest.slice(lineEnd));
      if (!close) return out + rest;
      const end = lineEnd + close.index + close[0].length;
      out += rest.slice(0, end);
      rest = rest.slice(end);
      continue;
    }
    // Where it ends: its own line of marks (or on the line it began), our follow-up line, or the answer's end.
    const oneLine = opening.indexOf("```");
    const close = oneLine >= 0 || lineEnd < 0 ? null : /\n[ \t]*```[^\n]*/.exec(rest.slice(lineEnd));
    const ours = lineEnd < 0 ? -1 : rest.indexOf(marker, lineEnd);
    if (oneLine < 0 && !close && ours < 0 && !final) return out + rest.slice(0, from).trimEnd();
    const inside = oneLine >= 0
      ? opening.slice(0, oneLine)
      : (/\s/.test(opening) ? `${opening}\n` : "") + (lineEnd < 0 ? "" : rest.slice(lineEnd + 1, close ? lineEnd + close.index : ours >= 0 ? ours : undefined));
    const end = oneLine >= 0 ? (lineEnd < 0 ? rest.length : lineEnd) : close ? lineEnd + close.index + close[0].length : ours >= 0 ? ours : rest.length;
    const lines = inside.split("\n").filter((line) => line.trim());
    if (lines.some((line) => DRAWN.test(line))) {
      out += rest.slice(0, end);
      rest = rest.slice(end);
      continue;
    }
    const words = lines.every((line) => CODE_LINE.test(line)) ? "" : inside.trim();
    const before = (out + rest.slice(0, from)).trimEnd();
    const after = rest.slice(end).replace(/^\s+/, "");
    out = [before, words].filter(Boolean).join("\n\n");
    if (!after) return out;
    rest = `${out ? (after.startsWith(marker) ? "\n" : "\n\n") : ""}${after}`;
  }
}

/// `marker`: our line. `final`: nothing more comes.
export function ownShape(raw: string, marker: string, final = true): string {
  const tailAt = raw.search(TAIL_START);
  raw = tailAt < 0 ? withoutStrangeBlocks(raw, marker, final) : withoutStrangeBlocks(raw.slice(0, tailAt), marker, true) + raw.slice(tailAt);
  const at = raw.search(TAIL_START);
  if (at < 0) {
    if (final) return raw;
    // (The space at the end waits too: before such a tail it is not said.)
    const open = raw.search(MAY_START);
    // (The end of a card or a picture of ours is no start of anything.)
    const closes = raw[open] === "`" && raw.slice(0, open).split("```").length % 2 === 0;
    return open < 0 || closes ? raw.trimEnd() : raw.slice(0, open).trimEnd();
  }
  const own = raw.indexOf(marker);
  if (own >= 0 && own < at) {
    // Our line, and after it the questions in the other shape.
    const head = raw.slice(0, own + marker.length);
    return final ? tidy(head, raw.slice(own + marker.length)) : head;
  }
  const said = raw.slice(0, at).trimEnd();
  if (!final) return said;
  const tail = own >= 0 ? raw.slice(at, own) + raw.slice(own + marker.length) : raw.slice(at);
  return tidy(`${said}\n${marker}`, tail);
}

function tidy(head: string, tail: string): string {
  const hidden = tail.split("\n").map((line) => line.trim()).filter((line) => HIDDEN_LINE.test(line));
  return [head, ...questionsIn(tail), ...hidden].join("\n");
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/// The same for an answer that is streaming.
export function ownShapeSource(source: DeltaSource, marker: string): DeltaSource {
  return async (emit) => {
    let raw = "", sent = "";
    const push = (final: boolean) => {
      const shown = ownShape(raw, marker, final);
      if (shown.length > sent.length && shown.startsWith(sent)) {
        emit(shown.slice(sent.length));
        sent = shown;
      }
    };
    await source((delta) => {
      if (!delta) return;
      raw += delta;
      push(false);
    });
    push(true);
  };
}
