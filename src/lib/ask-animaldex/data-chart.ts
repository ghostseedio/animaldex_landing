/* Web twin of AnimalDex supabase/functions/_shared/animal-chart.ts (SHOWCASE, owner 2026-12-19) plus the decode half of
 * AnimalDex/Views/AnimalChatDataChartView.swift (hand-adapted: the imports, and `parseDataChartFence` for the web chat). Keep the
 * two in step. Pure: no I/O, no React, no server-only imports, so the chat component can import the types and the parse.
 *
 * ======================================================================================================================
 * THE INTERFACE (for the chat component, lane CHAT-BLOCKS)
 *
 * Real charts in an animal's reply. The animal never writes a number into one: it writes only which of ITS charts to draw,
 *
 *   ```animaldex-datachart
 *   {"of":"lesson"}
 *   ```
 *
 * and the stream route (`filterChartFences`, `chartFilteredSource`) puts the chart's real data in its place, from what
 * AnimalDex stores. The reply text the browser receives therefore carries the FILLED fence:
 *
 *   ```animaldex-datachart
 *   {"of":"stats","kind":"bar","title":"Me against the middle animal","subtitle":"...","y_max":100,
 *    "series":[{"name":"Me","points":[{"x":"Speed","y":71,"note":"faster than 87% of animals"}, ...]},
 *              {"name":"Middle animal","points":[{"x":"Speed","y":45}, ...]}],
 *    "annotations":[{"x":"Day 3","label":"..."}],      // optional, at most 4
 *    "x_label":"...", "y_label":"...",                  // optional
 *    "summary":"..."}                                   // optional, one line, for the list under the chart and the screen reader
 *   ```
 *
 *   of        "lesson" | "modes" | "stats" | "ark"   which of its charts this is (a stable id for the block's key)
 *   kind      "bar" | "line" | "area" | "step" | "threshold" | "ring"
 *               bar        categories side by side (x is a label, or a number); with two series, side by side per x
 *               line, area a trend over x (numbers, or categories in their order)
 *               step       a state timeline (the value holds until the next point)
 *               threshold  a line with its tipping point marked (the annotations say where)
 *               ring       shares of a whole (one series; each point is a slice: x its name, y its weight, note its description)
 *   x         a string (a category) OR a number (a time, a depth step); a chart is numeric on x only when EVERY x is a number
 *   y         a number; y_max, when set, is the top of the y axis (the axis runs 0..y_max; stats are 0-100)
 *   note      a point's own one-line note ("faster than 87% of animals"), drawn in the list under the chart
 *   series    1-3 series; each 1-24 points. A chart with a title and at least one point is renderable; any other is dropped
 *
 * The same fence is what the iOS app draws with Swift Charts (AnimalChatDataChartView.swift); a build that draws it says
 * "showcase" in `supported_visuals` (`SHOWCASE_VISUAL`), and only then is the animal told it may draw one.
 *
 *   parseDataChartFence(text)  the fence's body (or the whole fence, opener and closer included) -> DataChart | null
 *   dataChartNumericX(chart)   every x is a number: draw on a number axis, else as categories in their order
 *   dataChartNotes(chart)      the first series' points that carry a note, for the list under the chart
 *   dataChartSpokenSummary()   "title: summary", for a screen reader and for Copy
 * ======================================================================================================================
 *
 * The server half (below the interface): the chart menu the prompt offers, the fill from stored rows, the stream filter.
 *
 *   lesson  species_system_dynamics.visualization: the lesson's own chart (BAR / LINE / AREA / STATE_TIMELINE / THRESHOLD,
 *           2,593 species, each with points), title, axes, annotations and its one-line summary
 *   modes   system_dynamics.modes: how its energy splits between its operating modes (conceptual_weight), a ring
 *   stats   its game stats (canonical_game_stats) beside the middle animal of the whole catalogue (animal_stat_quantiles' 50th
 *           percentile), with where it stands ("faster than 87% of animals")
 *   ark     its kind on the Ark now (self facts): aboard, near it, its living young
 *
 * A chart this animal has no data for is never offered (chartMenu) and its fence is taken out. At most one a reply.
 * (The older `animaldex-chart` is the model's own conceptual sketch; a build that draws these real ones, "showcase" in
 * supported_visuals, is no longer told how to sketch one: see SHOWCASE_VISUAL.)
 */

export const ANIMAL_CHART_FENCE = "animaldex-datachart";
export const DATA_CHART_FENCE = ANIMAL_CHART_FENCE;
/** The build draws real charts, the new next chips (lesson, domain, chart) and @mention choices (`supported_visuals`). */
export const SHOWCASE_VISUAL = "showcase";

export type ChartOf = "lesson" | "modes" | "stats" | "ark";
export const CHART_OFS: readonly ChartOf[] = ["lesson", "modes", "stats", "ark"];

export type ChartPoint = { x: string | number; y: number; note?: string };
export type ChartSeries = { name: string; points: ChartPoint[] };
/** What the chat draws: bar, line, area, step (a state timeline), threshold (a line with its tipping point marked), ring (shares of a whole). */
export type ChartKind = "bar" | "line" | "area" | "step" | "threshold" | "ring";
export const CHART_KINDS: readonly ChartKind[] = ["bar", "line", "area", "step", "threshold", "ring"];
export type ChartSpec = {
  of: ChartOf;
  kind: ChartKind;
  title: string;
  subtitle?: string;
  x_label?: string;
  y_label?: string;
  /** The y axis runs 0..y_max when set (stats are 0-100). */
  y_max?: number;
  series: ChartSeries[];
  annotations?: Array<{ x: string | number; label: string }>;
  summary?: string;
};

/** A chart as the chat decodes it from the fence (parseDataChartFence): `annotations` is always there; `of` is any string (a newer server's). */
export type DataChart = Omit<ChartSpec, "of" | "annotations"> & {
  of: string;
  annotations: Array<{ x: string | number; label: string }>;
};

const SERIES_MOST = 3;
const POINTS_MOST = 24;

function clean(value: unknown, max = 120): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\p{Cc}`]/gu, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const obj = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const xOf = (value: unknown): string | number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : clean(value, 40);

// ---------------------------------------------------------------------------------------------------------------------
// The decode half (what the chat reads from the fence)

/** The fence's JSON text: the body as it is, or the whole fence with its opener line and closing line taken off. */
function fenceBody(text: string): string {
  let body = text.trim();
  if (body.startsWith("```")) {
    const newline = body.indexOf("\n");
    // (The one-line form: ```animaldex-datachart {...}```.)
    const first = newline < 0 ? body : body.slice(0, newline);
    body = newline < 0 ? first.replace(/^```[\w-]*/, "") : body.slice(newline + 1);
    body = body.trim();
    if (body.endsWith("```")) body = body.slice(0, -3).trim();
  }
  return body;
}

/**
 * The fence's body as a chart, or null when it is not one the chat can draw. Lenient like the app's decoder: `of` defaults to
 * "lesson"; a series or a point that is not the documented shape is skipped; a chart with no title, an unknown kind or no point is
 * null (the block draws nothing rather than raw JSON). Accepts the body alone or the whole fence.
 */
export function parseDataChartFence(text: string): DataChart | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fenceBody(text));
  } catch {
    return null;
  }
  const v = obj(parsed);
  if (!v) return null;
  const kind = typeof v.kind === "string" ? v.kind.trim().toLowerCase() as ChartKind : null;
  if (!kind || !(CHART_KINDS as readonly string[]).includes(kind)) return null;
  const title = clean(v.title, 120);
  if (!title) return null;
  const series: ChartSeries[] = [];
  for (const raw of (Array.isArray(v.series) ? v.series : []).slice(0, SERIES_MOST)) {
    const s = obj(raw);
    const name = clean(s?.name, 60) ?? "";
    if (!s || !Array.isArray(s.points)) continue;
    const points: ChartPoint[] = [];
    for (const p of s.points.slice(0, POINTS_MOST)) {
      const point = obj(p);
      const y = num(point?.y);
      const x = xOf(point?.x);
      if (y === null || x === null) continue;
      const note = clean(point?.note, 120);
      points.push({ x, y, ...(note ? { note } : {}) });
    }
    series.push({ name, points });
  }
  if (!series.some((s) => s.points.length > 0)) return null;
  const annotations = (Array.isArray(v.annotations) ? v.annotations : []).slice(0, 4).flatMap((raw) => {
    const a = obj(raw);
    const label = clean(a?.label, 60);
    const x = xOf(a?.x);
    return label && x !== null ? [{ x, label }] : [];
  });
  const subtitle = clean(v.subtitle, 160);
  const xLabel = clean(v.x_label, 60);
  const yLabel = clean(v.y_label, 60);
  const yMax = num(v.y_max);
  const summary = clean(v.summary, 280);
  return {
    of: typeof v.of === "string" && v.of.trim() ? v.of.trim() : "lesson",
    kind,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(xLabel ? { x_label: xLabel } : {}),
    ...(yLabel ? { y_label: yLabel } : {}),
    ...(yMax !== null && yMax > 0 ? { y_max: yMax } : {}),
    series,
    annotations,
    ...(summary ? { summary } : {}),
  };
}

/** Every x is a number: drawn on a number axis (else as categories, in their order). */
export function dataChartNumericX(chart: Pick<DataChart, "series">): boolean {
  return chart.series.every((s) => s.points.every((p) => typeof p.x === "number"));
}

/** An x as its label ("From a fish below", 12, 1.5). */
export function dataChartXLabel(x: string | number): string {
  return typeof x === "number" ? (Number.isInteger(x) ? String(x) : x.toFixed(1)) : x;
}

/** The first series' points that carry a note ("Speed · faster than 87% of animals"), for the list under the chart. */
export function dataChartNotes(chart: Pick<DataChart, "series">): Array<{ label: string; note: string }> {
  return (chart.series[0]?.points ?? []).flatMap((p) => (p.note ? [{ label: dataChartXLabel(p.x), note: p.note }] : []));
}

/** What a screen reader (and Copy) says in place of the drawing. */
export function dataChartSpokenSummary(chart: Pick<DataChart, "title" | "summary">): string {
  return [chart.title, chart.summary].filter(Boolean).join(": ");
}

// ---------------------------------------------------------------------------------------------------------------------
// The server half: charts from stored data

const STORED_KIND: Readonly<Record<string, ChartKind>> = {
  BAR: "bar",
  LINE: "line",
  AREA: "area",
  STATE_TIMELINE: "step",
  THRESHOLD: "threshold",
};

/**
 * CHAT-TUNE (owner 2026-12-19: "Conceptual AnimalDex framework view of directional visibility, not measured optics." reads too technical): the
 * stored subtitles of the lesson charts are one technical English sentence (2,589 of 2,593 say conceptual, framework or not measured). The
 * chart keeps its honesty in plain, short words in the reader's language (`words.lessonNote`: "An idea, not a measurement"); a subtitle that
 * is already plain (it says none of those) is kept as it is. The chart's own title says what it shows. Twin of the apps' animal-chart.ts.
 */
const TECHNICAL_SUBTITLE = /\b(conceptual|framework|not\s+(?:a\s+)?measured|notional|illustrati\w+)\b/i;

/** The same words in its axis labels: "Conceptual conspicuousness" is "Conspicuousness", "Share of insects (conceptual)" is "Share of insects". */
export function plainAxisLabel(label: string | null): string | null {
  if (!label) return label;
  let text = label.replace(/\s*\(\s*conceptual\s*\)\s*$/i, "").replace(/^conceptual\s+/i, "").trim();
  if (!text) return label;
  if (text !== label) text = text.charAt(0).toUpperCase() + text.slice(1);
  return text;
}

/** The lesson's own stored chart (species_system_dynamics.visualization), or null when it is not the documented shape. */
export function lessonChart(visualization: unknown, words: ChartWords = CHART_WORDS_EN): ChartSpec | null {
  const v = obj(visualization);
  const kind = v && typeof v.type === "string" ? STORED_KIND[v.type.toUpperCase()] : undefined;
  const title = clean(v?.title, 90);
  if (!v || !kind || !title || !Array.isArray(v.series)) return null;
  const series: ChartSeries[] = [];
  for (const raw of v.series.slice(0, SERIES_MOST)) {
    const s = obj(raw);
    const name = clean(s?.name ?? s?.label, 60);
    if (!s || !name || !Array.isArray(s.points)) continue;
    const points: ChartPoint[] = [];
    for (const p of s.points.slice(0, POINTS_MOST)) {
      const point = obj(p);
      const y = num(point?.y);
      const x = xOf(point?.x);
      if (y === null || x === null) continue;
      points.push({ x, y });
    }
    if (points.length >= 2 || (kind === "bar" && points.length >= 1)) series.push({ name, points });
  }
  if (series.length === 0) return null;
  const annotations = (Array.isArray(v.annotations) ? v.annotations : []).slice(0, 4).flatMap((raw) => {
    const a = obj(raw);
    const label = clean(a?.label, 60);
    const x = xOf(a?.x);
    return label && x !== null ? [{ x, label }] : [];
  });
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  const stored = clean(v.subtitle, 160);
  const subtitle = !stored || TECHNICAL_SUBTITLE.test(stored) ? words.lessonNote : stored;
  const xLabel = plainAxisLabel(clean(obj(v.x_axis)?.label, 60));
  const yLabel = plainAxisLabel(clean(obj(v.y_axis)?.label, 60));
  const summary = clean(v.text_summary, 280);
  return {
    of: "lesson",
    kind,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(xLabel ? { x_label: xLabel } : {}),
    ...(yLabel ? { y_label: yLabel } : {}),
    ...(ys.every((y) => y >= 0 && y <= 100) ? { y_max: 100 } : {}),
    series,
    ...(annotations.length > 0 ? { annotations } : {}),
    ...(summary ? { summary } : {}),
  };
}


/// The words a chart prints, in the reader's language (I18N-AUDIT, 2026-12-19). Server keys `chart.*` in public.server_strings
/// (migration 20270250100000, English and the 44 app languages); English here is the fallback key by key, so a chart never loses a
/// label for want of a translation. `{1}` in a note is the percentage.
export type ChartWords = {
  statsTitle: string; statsSubtitle: string; me: string; middle: string;
  speed: string; smarts: string; strength: string; rarity: string;
  noteSpeed: string; noteSmarts: string; noteStrength: string; noteRarity: string;
  modesTitle: string; modesShare: string;
  arkTitle: string; arkAboard: string; arkNear: string; arkYoung: string; arkSeries: string;
  /// CHAT-TUNE: the one plain line under a lesson chart's title (its stored subtitle is a technical sentence, in English).
  lessonNote: string;
};
export const CHART_WORDS_EN: ChartWords = {
  statsTitle: "Me against the middle animal",
  statsSubtitle: "My AnimalDex stats beside the middle of every animal in AnimalDex.",
  me: "Me",
  middle: "Middle animal",
  speed: "Speed", smarts: "Smarts", strength: "Strength", rarity: "Rarity",
  noteSpeed: "faster than {1}% of animals",
  noteSmarts: "smarter than {1}% of animals",
  noteStrength: "stronger than {1}% of animals",
  noteRarity: "rarer than {1}% of animals",
  modesTitle: "Where my energy goes",
  modesShare: "Share",
  arkTitle: "My kind on the Ark right now",
  arkAboard: "My kind aboard",
  arkNear: "Near me",
  arkYoung: "My young",
  arkSeries: "Animals",
  lessonNote: "An idea, not a measurement",
};
/// ChartWords field -> its public.server_strings key.
export const CHART_WORD_KEYS: Readonly<Record<keyof ChartWords, string>> = {
  statsTitle: "chart.stats.title", statsSubtitle: "chart.stats.subtitle", me: "chart.stats.me", middle: "chart.stats.middle",
  speed: "chart.stat.speed", smarts: "chart.stat.intelligence", strength: "chart.stat.dominance", rarity: "chart.stat.rarity",
  noteSpeed: "chart.note.speed", noteSmarts: "chart.note.intelligence", noteStrength: "chart.note.dominance", noteRarity: "chart.note.rarity",
  modesTitle: "chart.modes.title", modesShare: "chart.modes.series",
  arkTitle: "chart.ark.title", arkAboard: "chart.ark.aboard", arkNear: "chart.ark.near", arkYoung: "chart.ark.young", arkSeries: "chart.ark.series",
  lessonNote: "chart.lesson.note",
};
/// The words from a `{key: text}` answer (server_texts / server_texts_for_locale), English for any key that is missing, empty or
/// (for the notes) lacks its `{1}`.
export function chartWordsFrom(texts: Record<string, unknown> | null | undefined): ChartWords {
  const out = { ...CHART_WORDS_EN };
  if (!texts || typeof texts !== "object") return out;
  for (const field of Object.keys(CHART_WORD_KEYS) as Array<keyof ChartWords>) {
    const text = texts[CHART_WORD_KEYS[field]];
    if (typeof text !== "string" || !text.trim() || text.length > 160) continue;
    if (field.startsWith("note") && !text.includes("{1}")) continue;
    out[field] = text.trim();
  }
  return out;
}

/** How its energy splits between its modes (system_dynamics.modes[].conceptual_weight), as a ring; null with fewer than two weighted modes. */
export function modesChart(modes: unknown, archetype?: unknown, words: ChartWords = CHART_WORDS_EN): ChartSpec | null {
  if (!Array.isArray(modes)) return null;
  const points: ChartPoint[] = [];
  for (const raw of modes.slice(0, 6)) {
    const m = obj(raw);
    const weight = num(m?.conceptual_weight);
    const label = clean(m?.label, 80);
    if (!m || weight === null || weight <= 0 || !label) continue;
    // "Wading • Deliberate • Bright": the first word names the mode, the rest describe it.
    const parts = label.split(/\s*[•·|]\s*/).filter(Boolean);
    const rest = parts.slice(1).join(", ");
    points.push({ x: parts[0] ?? label, y: Math.round(weight), ...(rest ? { note: rest } : {}) });
  }
  if (points.length < 2) return null;
  const arch = clean(archetype, 60);
  return {
    of: "modes",
    kind: "ring",
    title: words.modesTitle,
    ...(arch ? { subtitle: arch } : {}),
    series: [{ name: words.modesShare, points }],
  };
}

/** The 0..100 share of the catalogue below `value` on its 101-value grid (animal_stat_quantiles), or null. */
export function percentileOf(grid: unknown, value: number): number | null {
  if (!Array.isArray(grid) || grid.length !== 101 || grid.some((g) => typeof g !== "number" || !Number.isFinite(g))) return null;
  let below = 0;
  for (const g of grid as number[]) if (g < value) below += 1;
  return Math.max(0, Math.min(99, below - 1 < 0 ? 0 : below - 1));
}

const STAT_ORDER = ["speed", "intelligence", "dominance", "rarity"] as const;
const STAT_LABEL_KEY = { speed: "speed", intelligence: "smarts", dominance: "strength", rarity: "rarity" } as const;
const STAT_NOTE_KEY = { speed: "noteSpeed", intelligence: "noteSmarts", dominance: "noteStrength", rarity: "noteRarity" } as const;

/** Its stats beside the middle animal of the catalogue; null without stats or the catalogue's spread. */
export function statsChart(
  stats: Record<string, unknown> | null | undefined,
  quantiles: Record<string, unknown> | null | undefined,
  words: ChartWords = CHART_WORDS_EN,
): ChartSpec | null {
  if (!stats || !quantiles) return null;
  const me: ChartPoint[] = [];
  const middle: ChartPoint[] = [];
  for (const key of STAT_ORDER) {
    const value = num(stats[key]);
    const grid = quantiles[key];
    const p = value === null ? null : percentileOf(grid, value);
    if (value === null || p === null) continue;
    me.push({ x: words[STAT_LABEL_KEY[key]], y: Math.round(value), note: words[STAT_NOTE_KEY[key]].replace("{1}", String(p)) });
    middle.push({ x: words[STAT_LABEL_KEY[key]], y: Math.round((grid as number[])[50]) });
  }
  if (me.length < 2) return null;
  return {
    of: "stats",
    kind: "bar",
    title: words.statsTitle,
    subtitle: words.statsSubtitle,
    y_max: 100,
    series: [{ name: words.me, points: me }, { name: words.middle, points: middle }],
  };
}

/** Its kind on the Ark now (self facts), or null when it is not aboard and alive. */
export function arkChart(self: {
  status?: string | null;
  kind?: { aboard?: number | null; nearMe?: number | null } | null;
  family?: { livingYoung?: number | null } | null;
} | null | undefined, words: ChartWords = CHART_WORDS_EN): ChartSpec | null {
  if (!self || self.status !== "alive") return null;
  const aboard = num(self.kind?.aboard);
  if (aboard === null || aboard <= 0) return null;
  const points: ChartPoint[] = [{ x: words.arkAboard, y: aboard }];
  const near = num(self.kind?.nearMe);
  if (near !== null) points.push({ x: words.arkNear, y: near });
  const young = num(self.family?.livingYoung);
  if (young !== null && young > 0) points.push({ x: words.arkYoung, y: young });
  if (points.length < 2) return null;
  return { of: "ark", kind: "bar", title: words.arkTitle, series: [{ name: words.arkSeries, points }] };
}

export type AnimalCharts = Partial<Record<ChartOf, ChartSpec>>;

/** What the prompt (and the next chip) may offer: each chart this animal has, in a few words, with its real values. */
export function chartMenu(charts: AnimalCharts): Array<{ of: ChartOf; about: string }> {
  const out: Array<{ of: ChartOf; about: string }> = [];
  const lesson = charts.lesson;
  if (lesson) out.push({ of: "lesson", about: `your lesson's own chart, "${lesson.title}" (${lesson.kind})${lesson.summary ? `: ${lesson.summary}` : ""}` });
  if (charts.modes) {
    out.push({ of: "modes", about: `where your energy goes between your modes (${charts.modes.series[0].points.map((p) => `${p.x} ${p.y}`).join(", ")})` });
  }
  if (charts.stats) {
    out.push({ of: "stats", about: `your stats beside the middle animal (${charts.stats.series[0].points.map((p) => `${p.x} ${p.y}, ${p.note}`).join("; ")})` });
  }
  if (charts.ark) out.push({ of: "ark", about: `your kind on the Ark right now (${charts.ark.series[0].points.map((p) => `${p.x} ${p.y}`).join(", ")})` });
  return out;
}

/** The turn's chart lines (user turn, not cached): only for a build that draws them and an animal that has one. */
export function chartPromptLines(charts: AnimalCharts): string[] {
  const menu = chartMenu(charts);
  if (menu.length === 0) return [];
  return [
    `chart_options — real charts of you the app can draw from your record: ${JSON.stringify(menu)}.`,
    "Draw one (at most one a reply) when they ask to see it, or when it shows your point better than words: on its own lines,",
    "```" + ANIMAL_CHART_FENCE,
    '{"of":"<one of the of values above>"}',
    "```",
    "with one short line before it on what to look at. The app fills in the real numbers: never write numbers, axes or data",
    "yourself, never claim a number that is not in this menu, and never draw an animaldex-chart sketch instead.",
  ];
}

/** The full fence the stream sends in place of the animal's `{"of": …}`. */
export function chartFence(spec: ChartSpec): string[] {
  return ["```" + ANIMAL_CHART_FENCE, JSON.stringify(spec), "```"];
}

const OPENER = "```" + ANIMAL_CHART_FENCE;

function ofIn(body: string): ChartOf | null {
  const match = /"of"\s*:\s*"([a-z]+)"/.exec(body);
  return match && (CHART_OFS as readonly string[]).includes(match[1]) ? match[1] as ChartOf : null;
}

/**
 * The reply as it may be shown, for the text received so far: the first chart fence naming a chart this animal has is
 * filled with its data; every other one of these fences is taken out. While one is open, or the last line could still
 * become one, that part is held back. Every other fence passes as it is. Each answer for a longer `raw` starts with the
 * answer for a shorter one, so it can be streamed. `final`: the reply is complete (an unclosed chart fence is dropped).
 */
export function filterChartFences(raw: string, charts: AnimalCharts, final: boolean, drew?: (of: ChartOf) => void): string {
  const lines = raw.split("\n");
  const out: string[] = [];
  let inOther = false;
  let done = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const last = index === lines.length - 1;
    const trimmed = line.trim();
    if (inOther) {
      out.push(line);
      if (trimmed === "```" && (!last || final)) inOther = false;
      continue;
    }
    if (!final && last && trimmed.startsWith("`") && (OPENER.startsWith(trimmed) || trimmed.startsWith(OPENER))) {
      // Could still become (or is the start of) a chart fence: hold it.
      out.push("");
      break;
    }
    if (trimmed.startsWith(OPENER)) {
      // (Also the one-line form: ```animaldex-datachart {"of":"stats"}```.)
      const after = trimmed.slice(OPENER.length);
      const inline = after.includes("{") && after.endsWith("```") ? after.slice(0, -3) : null;
      let close = index;
      if (inline === null) {
        close = -1;
        for (let j = index + 1; j < lines.length; j++) {
          if (lines[j].trim() === "```" && (j < lines.length - 1 || final)) {
            close = j;
            break;
          }
        }
        if (close < 0) {
          if (!final) out.push("");
          break;
        }
      }
      const of = ofIn(inline ?? `${after}\n${lines.slice(index + 1, close).join("\n")}`);
      const spec = of ? charts[of] : undefined;
      if (!done && spec) {
        done = true;
        out.push(...chartFence(spec));
        drew?.(spec.of);
      }
      index = close;
      continue;
    }
    if (trimmed.startsWith("```") && !(trimmed.length > 6 && trimmed.endsWith("```"))) inOther = true;
    out.push(line);
  }
  return out.join("\n");
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/** The model's stream with its chart fences filled (filterChartFences). Null: the source as it is. */
export function chartFilteredSource(source: DeltaSource, charts: AnimalCharts | null, drew?: (of: ChartOf) => void): DeltaSource {
  if (!charts) return source;
  return async (emit) => {
    let raw = "";
    let sent = "";
    let told = false;
    const once = (of: ChartOf) => {
      if (!told) {
        told = true;
        drew?.(of);
      }
    };
    const push = (final: boolean) => {
      const shown = filterChartFences(raw, charts, final, once);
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

type Admin = { from: (table: string) => any };

/** The lesson's stored chart (one small read; never fails a turn). */
export async function loadLessonVisualization(admin: Admin, speciesProfileId: string): Promise<unknown> {
  try {
    const { data, error } = await admin.from("species_system_dynamics").select("visualization")
      .eq("species_profile_id", speciesProfileId).maybeSingle();
    return error ? null : (data as { visualization?: unknown } | null)?.visualization ?? null;
  } catch {
    return null;
  }
}

/**
 * What the web reads where the app's client already holds it (its System Dynamics, posted with the request): the lesson's stored chart and
 * the parts of the `species_system_dynamics` row the other charts and the domain offer read, in the shape `buildAnimalCharts` and
 * `crossDomainTitles` take (`archetype_name`, `modes` with `label` and `conceptual_weight`, `cross_domain` with `domain_title`).
 * One small read; never fails a turn (a missing row is nothing).
 */
export async function loadLessonChartData(admin: Admin, speciesProfileId: string): Promise<{visualization: unknown; dynamics: Record<string, unknown> | null}> {
  try {
    const { data, error } = await admin.from("species_system_dynamics").select("visualization, archetype, frequency_profile, cross_domain_matrix")
      .eq("species_profile_id", speciesProfileId).maybeSingle();
    const row = error ? null : obj(data);
    if (!row) return { visualization: null, dynamics: null };
    const modes = (Array.isArray(obj(row.frequency_profile)?.modes) ? obj(row.frequency_profile)!.modes as unknown[] : []).flatMap((raw) => {
      const mode = obj(raw);
      return mode ? [{ label: mode.label, conceptual_weight: mode.conceptual_weight ?? mode.weight }] : [];
    });
    const crossDomain = (Array.isArray(row.cross_domain_matrix) ? row.cross_domain_matrix as unknown[] : []).flatMap((raw) => {
      const mapping = obj(raw);
      return mapping ? [{ domain_title: mapping.domain ?? mapping.domain_title, entries: mapping.entries }] : [];
    });
    return { visualization: row.visualization ?? null, dynamics: { archetype_name: obj(row.archetype)?.name ?? null, modes, cross_domain: crossDomain } };
  } catch {
    return { visualization: null, dynamics: null };
  }
}

/** Every chart this animal has now. */
export function buildAnimalCharts(input: {
  visualization: unknown;
  dynamics: Record<string, unknown> | null | undefined;
  stats: Record<string, unknown> | null | undefined;
  quantiles: Record<string, unknown> | null | undefined;
  arkSelf?: Parameters<typeof arkChart>[0];
  /** The reader's language for the labels the chart prints (`chartWordsFrom`); English when absent. */
  words?: ChartWords;
}): AnimalCharts {
  const words = input.words ?? CHART_WORDS_EN;
  const out: AnimalCharts = {};
  const lesson = lessonChart(input.visualization, words);
  if (lesson) out.lesson = lesson;
  const modes = modesChart(input.dynamics?.modes, input.dynamics?.archetype_name, words);
  if (modes) out.modes = modes;
  const stats = statsChart(input.stats, input.quantiles, words);
  if (stats) out.stats = stats;
  const ark = arkChart(input.arkSelf, words);
  if (ark) out.ark = ark;
  return out;
}

/** The real areas of life its lesson is worked out in (system_dynamics.cross_domain domain_title), for the "domain" offer. */
export function crossDomainTitles(dynamics: Record<string, unknown> | null | undefined): string[] {
  const list = Array.isArray(dynamics?.cross_domain) ? dynamics!.cross_domain as unknown[] : [];
  const out: string[] = [];
  for (const raw of list) {
    const item = obj(raw);
    const title = clean(item?.domain_title, 40);
    const entries = Array.isArray(item?.entries) ? item!.entries as unknown[] : [];
    if (title && entries.length > 0 && !out.includes(title)) out.push(title);
  }
  return out;
}
