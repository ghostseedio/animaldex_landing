import assert from "node:assert/strict";
import test from "node:test";

// Real charts in the animal's reply (SHOWCASE 2026-12-19), ported from the apps' _shared/animal-chart.test.ts, plus the decode half
// the chat component reads (`parseDataChartFence`).
import {
    arkChart,
    buildAnimalCharts,
    CHART_WORDS_EN,
    CHART_WORD_KEYS,
    chartWordsFrom,
    chartFence,
    chartFilteredSource,
    chartMenu,
    chartPromptLines,
    crossDomainTitles,
    dataChartNotes,
    dataChartNumericX,
    dataChartSpokenSummary,
    filterChartFences,
    lessonChart,
    modesChart,
    plainAxisLabel,
    parseDataChartFence,
    percentileOf,
    statsChart
} from "@/lib/ask-animaldex/data-chart";

// The Great Egret's stored chart (species_system_dynamics.visualization, prod 2026-12-19).
const egret = {
    type: "BAR",
    title: "How the same plumage reads",
    series: [{name: "Conspicuousness", points: [{x: "From a fish below", y: 22}, {x: "From another egret", y: 82}, {x: "From a hunter above", y: 88}]}],
    x_axis: {label: "Viewing direction"},
    y_axis: {label: "Conceptual conspicuousness"},
    subtitle: "Conceptual AnimalDex framework view of directional visibility, not measured optics.",
    annotations: [{x: "From a hunter above", label: "The cost of being white"}],
    text_summary: "The plumage conceals from below and advertises in every other direction."
};
const egretModes = [
    {role: "wade", label: "Wading • Deliberate • Bright", frequency: "LOW", conceptual_weight: 85},
    {role: "strike", label: "Striking • Spearing • Fish", frequency: "HIGH", conceptual_weight: 15}
];
const grid = Array.from({length: 101}, (_, i) => i);

test("the lesson's stored chart comes through as it is stored, never made up", () => {
    const chart = lessonChart(egret)!;
    assert.equal(chart.kind, "bar");
    assert.equal(chart.title, "How the same plumage reads");
    assert.deepEqual(chart.series[0].points.map((p) => p.y), [22, 82, 88]);
    assert.deepEqual(chart.annotations, [{x: "From a hunter above", label: "The cost of being white"}]);
    assert.equal(chart.y_max, 100);
    assert.equal(lessonChart({...egret, type: "STATE_TIMELINE"})!.kind, "step");
    assert.equal(lessonChart({...egret, type: "PIE"}), null);
    assert.equal(lessonChart({...egret, series: []}), null);
    assert.equal(lessonChart(null), null);
});

// CHAT-TUNE (owner 2026-12-19): the stored subtitle is a technical English sentence; the chart says it in plain, short words.
test("a lesson chart's technical subtitle becomes one plain note in the reader's language; a plain one stays; axes lose 'Conceptual'", () => {
    const chart = lessonChart(egret)!;
    assert.equal(chart.subtitle, "An idea, not a measurement");
    assert.equal(chart.y_label, "Conspicuousness");
    assert.equal(chart.x_label, "Viewing direction");
    const de = chartWordsFrom({"chart.lesson.note": "Eine Idee, keine Messung"});
    assert.equal(lessonChart(egret, de)!.subtitle, "Eine Idee, keine Messung");
    assert.equal(lessonChart(egret, chartWordsFrom({"chart.lesson.note": "  "}))!.subtitle, "An idea, not a measurement");
    for (const subtitle of [
        "Conceptual AnimalDex model of hoof function, not measured biomechanical data.",
        "Conceptual states from buried larva to attached adult in flowing water",
        "Conceptual framework values for one foraging bout, not measurements",
        "Conceptual AnimalDex model of population against intervention, not a measured programme record.",
    ]) assert.equal(lessonChart({...egret, subtitle})!.subtitle, "An idea, not a measurement", subtitle);
    assert.equal(lessonChart({...egret, subtitle: "The cat alternates long controlled states with short decisive bursts."})!.subtitle, "The cat alternates long controlled states with short decisive bursts.");
    assert.equal(lessonChart({...egret, subtitle: undefined})!.subtitle, "An idea, not a measurement");
    assert.equal(plainAxisLabel("Conceptual share of skull volume"), "Share of skull volume");
    assert.equal(plainAxisLabel("Share of exploratory attempts (conceptual)"), "Share of exploratory attempts");
    assert.equal(plainAxisLabel("Conceptual"), "Conceptual");
    assert.equal(plainAxisLabel(null), null);
    assert.equal(buildAnimalCharts({visualization: egret, dynamics: null, stats: null, quantiles: null, words: de}).lesson!.subtitle, "Eine Idee, keine Messung");
});

test("modes become a ring of where its energy goes; stats sit beside the middle animal", () => {
    const ring = modesChart(egretModes, "White Against the Sky")!;
    assert.equal(ring.kind, "ring");
    assert.deepEqual(ring.series[0].points.map((p) => [p.x, p.y]), [["Wading", 85], ["Striking", 15]]);
    assert.equal(modesChart([egretModes[0]]), null);
    assert.equal(percentileOf(grid, 88), 87);
    const stats = statsChart({speed: 88, intelligence: 40, dominance: 30, rarity: 10, size: 50}, {speed: grid, intelligence: grid, dominance: grid, rarity: grid})!;
    assert.deepEqual(stats.series[0].points[0], {x: "Speed", y: 88, note: "faster than 87% of animals"});
    assert.equal(stats.series[1].points[0].y, 50);
    assert.equal(statsChart({speed: 88}, null), null);
    assert.equal(arkChart({status: "alive", kind: {aboard: 12, nearMe: 3}, family: {livingYoung: 0}})!.series[0].points.length, 2);
    assert.equal(arkChart({status: "gone", kind: {aboard: 12, nearMe: 3}}), null);
});

test("the prompt menu lists only what it has, with its real values", () => {
    const charts = buildAnimalCharts({visualization: egret, dynamics: {modes: egretModes}, stats: null, quantiles: null});
    assert.deepEqual(Object.keys(charts), ["lesson", "modes"]);
    assert.deepEqual(chartMenu(charts).map((m) => m.of), ["lesson", "modes"]);
    assert.ok(chartPromptLines(charts).join("\n").includes("never write numbers"));
    assert.deepEqual(chartPromptLines({}), []);
    assert.deepEqual(crossDomainTitles({cross_domain: [{domain_title: "Music", entries: [{}]}, {domain_title: "Art", entries: []}]}), ["Music"]);
});

test("the stream fills the one chart fence with real data, drops the rest, and holds a fence still arriving", () => {
    const charts = buildAnimalCharts({visualization: egret, dynamics: {modes: egretModes}, stats: null, quantiles: null});
    const raw = 'Look at this.\n```animaldex-datachart\n{"of":"lesson"}\n```\nAnd this.\n```animaldex-datachart\n{"of":"modes"}\n```\nDone.';
    const out = filterChartFences(raw, charts, true);
    assert.ok(out.includes('"title":"How the same plumage reads"'));
    assert.ok(!out.includes('"of":"modes"'));
    assert.ok(out.endsWith("Done."));
    // Unknown chart: taken out. Other fences pass.
    assert.equal(filterChartFences('Hi\n```animaldex-datachart\n{"of":"stats"}\n```\nBye', charts, true), "Hi\nBye");
    assert.equal(filterChartFences("A\n```animaldex-flow\n{}\n```\nB", charts, true), "A\n```animaldex-flow\n{}\n```\nB");
    // Still arriving: held.
    assert.equal(filterChartFences('A\n```animaldex-datachart\n{"of":"les', charts, false), "A\n");
    assert.equal(filterChartFences("A\n```anim", charts, false), "A\n");
    // One-line form.
    assert.ok(filterChartFences('A\n```animaldex-datachart {"of":"lesson"}```\nB', charts, true).includes("How the same plumage reads"));
});

test("streamed in small pieces, the shown text only grows and ends the same", async () => {
    const charts = buildAnimalCharts({visualization: egret, dynamics: null, stats: null, quantiles: null});
    const raw = 'See how I shine.\n```animaldex-datachart\n{"of":"lesson"}\n```\nThat is my lesson.';
    const pieces = raw.match(/.{1,3}/gs)!;
    let shown = "";
    const drew: string[] = [];
    await chartFilteredSource(async (emit) => {
        for (const piece of pieces) emit(piece);
    }, charts, (of) => drew.push(of))((delta) => {
        shown += delta;
    });
    assert.equal(shown, filterChartFences(raw, charts, true));
    assert.deepEqual(drew, ["lesson"]);
});

test("the chat decodes the filled fence (body or whole fence), lenient like the app", () => {
    const charts = buildAnimalCharts({visualization: egret, dynamics: {modes: egretModes}, stats: null, quantiles: null});
    const fence = chartFence(charts.lesson!).join("\n");
    const whole = parseDataChartFence(fence)!;
    const body = parseDataChartFence(chartFence(charts.lesson!)[1])!;
    assert.deepEqual(whole, body);
    assert.equal(whole.of, "lesson");
    assert.equal(whole.kind, "bar");
    assert.equal(whole.title, "How the same plumage reads");
    assert.equal(whole.y_max, 100);
    assert.equal(whole.x_label, "Viewing direction");
    assert.equal(whole.annotations.length, 1);
    assert.equal(dataChartNumericX(whole), false);
    assert.equal(dataChartSpokenSummary(whole), "How the same plumage reads: The plumage conceals from below and advertises in every other direction.");
    // The one-line form, and a ring with notes.
    const ring = parseDataChartFence("```animaldex-datachart " + JSON.stringify(charts.modes) + "```")!;
    assert.equal(ring.kind, "ring");
    assert.deepEqual(dataChartNotes(ring), [{label: "Wading", note: "Deliberate, Bright"}, {label: "Striking", note: "Spearing, Fish"}]);
    // Numbers on x, `of` missing (the app's default), a bad point skipped.
    const line = parseDataChartFence('{"kind":"line","title":"Over time","series":[{"name":"a","points":[{"x":1,"y":2},{"x":2,"y":"no"},{"x":3,"y":5}]}]}')!;
    assert.equal(line.of, "lesson");
    assert.equal(dataChartNumericX(line), true);
    assert.equal(line.series[0].points.length, 2);
    // Not drawable: no title, an unknown kind, no point, not JSON.
    assert.equal(parseDataChartFence('{"kind":"bar","series":[{"name":"a","points":[{"x":"a","y":1}]}]}'), null);
    assert.equal(parseDataChartFence('{"kind":"pie","title":"t","series":[{"name":"a","points":[{"x":"a","y":1}]}]}'), null);
    assert.equal(parseDataChartFence('{"kind":"bar","title":"t","series":[{"name":"a","points":[]}]}'), null);
    assert.equal(parseDataChartFence('{"of":"lesson"}'), null);
    assert.equal(parseDataChartFence("not json"), null);
});

// I18N-AUDIT (2026-12-19): the labels a chart prints come in the reader's language, English key by key where a word is missing.
test("chart labels follow the reader's words and fall back to English key by key", () => {
    const de = chartWordsFrom({
        "chart.stats.title": "Ich gegen das mittlere Tier", "chart.stat.speed": "Tempo", "chart.note.speed": "schneller als {1}% der Tiere",
        "chart.note.rarity": "kaputt ohne Zahl", "chart.stats.me": "  "
    });
    assert.equal(de.statsTitle, "Ich gegen das mittlere Tier");
    assert.equal(de.me, CHART_WORDS_EN.me, "a blank word keeps the English");
    assert.equal(de.noteRarity, CHART_WORDS_EN.noteRarity, "a note without its {1} keeps the English");
    const stats = statsChart({speed: 88, intelligence: 40, dominance: 30, rarity: 10}, {speed: grid, intelligence: grid, dominance: grid, rarity: grid}, de)!;
    assert.equal(stats.title, "Ich gegen das mittlere Tier");
    assert.deepEqual(stats.series[0].points[0], {x: "Tempo", y: 88, note: "schneller als 87% der Tiere"});
    assert.equal(stats.series[0].points[1].x, "Smarts", "an untranslated label stays English");
    assert.equal(stats.series[1].name, "Middle animal");
    assert.equal(chartWordsFrom(null).arkAboard, "My kind aboard");
    assert.equal(Object.keys(CHART_WORD_KEYS).length, Object.keys(CHART_WORDS_EN).length);
    assert.ok(Object.values(CHART_WORD_KEYS).every((key) => /^chart\.[a-z_.]+$/.test(key)));
    const ring = modesChart(egretModes, null, chartWordsFrom({"chart.modes.title": "Wohin meine Kraft geht", "chart.modes.series": "Anteil"}))!;
    assert.equal(ring.title, "Wohin meine Kraft geht");
    assert.equal(ring.series[0].name, "Anteil");
    const ark = arkChart({status: "alive", kind: {aboard: 12, nearMe: 3}, family: {livingYoung: 2}}, chartWordsFrom({"chart.ark.aboard": "Meine Art an Bord"}))!;
    assert.deepEqual(ark.series[0].points.map((p) => p.x), ["Meine Art an Bord", "Near me", "My young"]);
});
