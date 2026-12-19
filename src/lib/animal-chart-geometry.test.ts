import assert from "node:assert/strict";
import test from "node:test";
import {
    CHART_PALETTE,
    CHART_QUIET,
    areaPath,
    catmullRomPath,
    chartCategories,
    chartEase,
    chartPlot,
    chartSeriesColors,
    chartValueText,
    chartYTop,
    niceTicks,
    ringSlices,
    sectorPath,
    shortLabel,
    stepEndPath,
    thinTicks
} from "@/lib/animal-chart-geometry";
import {parseDataChartFence, type DataChart} from "@/lib/ask-animaldex/data-chart";

// SHOWCASE (2026-12-19): the animal's real charts drawn as SVG. The fence itself is `data-chart.ts`'s; these are the shapes made from it.

const fence = (body: unknown) => parseDataChartFence(JSON.stringify(body)) as DataChart;

const STATS = fence({
    of: "stats", kind: "bar", title: "Me against the middle animal", y_max: 100,
    series: [
        {name: "Me", points: [{x: "Speed", y: 71, note: "faster than 87% of animals"}, {x: "Strength", y: 40}]},
        {name: "Middle animal", points: [{x: "Speed", y: 45}, {x: "Strength", y: 45}]}
    ]
});

const TREND = fence({
    of: "lesson", kind: "line", title: "How it holds", x_label: "days",
    series: [{name: "", points: [{x: 0, y: 10}, {x: 5, y: 40}, {x: 10, y: 20}]}],
    annotations: [{x: 5, label: "Tipping point"}]
});

test("the animal's own series is neon; on the stats chart the middle animal beside it is quiet", () => {
    assert.deepEqual(chartSeriesColors(STATS), [CHART_PALETTE[0], CHART_QUIET]);
    assert.deepEqual(chartSeriesColors(TREND), [CHART_PALETTE[0]]);
    assert.equal(CHART_PALETTE[0], "#A7F432");
});

test("the y axis runs to the chart's own y_max, else a tenth over its highest value, never under 1", () => {
    assert.equal(chartYTop(STATS), 100);
    assert.ok(Math.abs(chartYTop(TREND) - 44) < 1e-9);
    assert.equal(chartYTop(fence({kind: "bar", title: "t", series: [{name: "", points: [{x: "a", y: 0.2}]}]})), 1);
    assert.deepEqual(chartCategories(STATS), ["Speed", "Strength"]);
});

test("ticks are round numbers from zero", () => {
    assert.deepEqual(niceTicks(100), [0, 25, 50, 75, 100]);
    assert.deepEqual(niceTicks(44), [0, 20, 40]);
    assert.deepEqual(niceTicks(0), [0]);
    assert.deepEqual(niceTicks(1), [0, 0.25, 0.5, 0.75, 1]);
});

test("bars: side by side per category, from the baseline up by their value, growing with the progress", () => {
    const full = chartPlot(STATS, {width: 320, height: 160, progress: 1});
    assert.equal(full.bars.length, 4);
    const [me, , , middle] = full.bars;
    assert.equal(me.series, "Me");
    assert.equal(me.label, "Speed");
    // 71 of 100 of the frame's height; the baseline is the frame's bottom.
    const height = full.frame.bottom - full.frame.top;
    assert.ok(Math.abs(me.height - height * 0.71) < 0.01);
    assert.ok(Math.abs(me.y + me.height - full.frame.bottom) < 0.01);
    // Two series: side by side (the second to the right of the first), no value written over them (compact).
    assert.ok(full.bars[2].x > full.bars[0].x);
    assert.equal(full.barValues, false);
    assert.equal(middle.color, CHART_QUIET);
    assert.equal(full.yTicks.length, 0);
    assert.deepEqual(full.xTicks.map((tick) => tick.label), ["Speed", "Strength"]);
    // Growing in: half way is half as tall; flat at zero.
    const half = chartPlot(STATS, {width: 320, height: 160, progress: 0.5});
    assert.ok(Math.abs(half.bars[0].height - me.height / 2) < 0.01);
    assert.equal(chartPlot(STATS, {width: 320, height: 160, progress: 0}).bars[0].height, 0);
    // Large: the y axis and the values over the bars.
    const large = chartPlot(STATS, {width: 320, height: 300, large: true});
    assert.equal(large.barValues, true);
    assert.deepEqual(large.yTicks.map((tick) => tick.label), ["0", "25", "50", "75", "100"]);
    // One series writes its values even compact.
    assert.equal(chartPlot(fence({kind: "bar", title: "t", series: [{name: "", points: [{x: "a", y: 3}]}]}), {width: 300, height: 160}).barValues, true);
});

test("a numeric line is smooth through its points on a number axis, with a dashed rule where an annotation says", () => {
    const plot = chartPlot(TREND, {width: 320, height: 160});
    assert.equal(plot.lines.length, 1);
    assert.match(plot.lines[0].d, /^M [\d.]+ [\d.]+ C /);
    assert.equal(plot.lines[0].areaD, null);
    assert.deepEqual(plot.xTicks.map((tick) => tick.label), ["0", "2.5", "5", "7.5", "10"]);
    assert.equal(plot.rules.length, 1);
    assert.equal(plot.rules[0].label, "Tipping point");
    // The rule sits at x = 5, the middle of 0..10.
    assert.ok(Math.abs(plot.rules[0].x - plot.xTicks[2].at) < 0.01);
    // An area is the same line closed down to the baseline; a step holds each value until the next point.
    const area = chartPlot({...TREND, kind: "area"}, {width: 320, height: 160});
    assert.match(area.lines[0].areaD ?? "", / Z$/);
    const step = chartPlot({...TREND, kind: "step"}, {width: 320, height: 160});
    assert.match(step.lines[0].d, /^M [\d.]+ [\d.]+ H [\d.]+ V [\d.]+ H [\d.]+ V [\d.]+$/);
    // Only a number x gets a rule: a category x draws none.
    const categories = fence({kind: "line", title: "t", series: [{name: "", points: [{x: "Dawn", y: 3}, {x: "Dusk", y: 6}]}], annotations: [{x: "Dusk", label: "x"}]});
    const drawn = chartPlot(categories, {width: 300, height: 160});
    assert.equal(drawn.rules.length, 0);
    assert.equal(drawn.lines[0].dots.length, 2);
});

test("paths: Catmull-Rom as Béziers, step-end, closed area", () => {
    assert.equal(catmullRomPath([]), "");
    assert.equal(catmullRomPath([{x: 1, y: 2}]), "M 1 2");
    assert.equal(catmullRomPath([{x: 0, y: 0}, {x: 10, y: 10}]), "M 0 0 C 1.67 1.67, 8.33 8.33, 10 10");
    assert.equal(stepEndPath([{x: 0, y: 5}, {x: 4, y: 1}, {x: 8, y: 3}]), "M 0 5 H 4 V 1 H 8 V 3");
    assert.equal(areaPath("M 0 5 H 4", [{x: 0, y: 5}, {x: 4, y: 5}], 20), "M 0 5 H 4 L 4 20 L 0 20 Z");
    assert.equal(areaPath("", [], 20), "");
});

test("a ring: each point's share of the whole, in order, with a small gap, its percent rounded", () => {
    const ring = fence({of: "modes", kind: "ring", title: "Where its energy goes", series: [{name: "", points: [{x: "Rest", y: 50, note: "asleep"}, {x: "Hunt", y: 30}, {x: "Roam", y: 20}]}]});
    const slices = ringSlices(ring);
    assert.deepEqual(slices.map((slice) => slice.percent), [50, 30, 20]);
    assert.deepEqual(slices.map((slice) => slice.label), ["Rest", "Hunt", "Roam"]);
    assert.equal(slices[0].note, "asleep");
    assert.equal(slices[0].color, CHART_PALETTE[0]);
    assert.ok(slices[0].end > slices[0].start && slices[1].start > slices[0].end, "a gap between slices");
    assert.ok(slices[2].end < Math.PI * 2);
    assert.match(sectorPath(60, 60, 58, 36, slices[0].start, slices[0].end), /^M [\d.]+ [\d.]+ A 58 58 0 \d 1 .* Z$/);
    // One slice is the whole ring: two half arcs, since one arc cannot start and end in the same place.
    const whole = ringSlices(fence({kind: "ring", title: "t", series: [{name: "", points: [{x: "All", y: 5}]}]}));
    assert.match(sectorPath(60, 60, 58, 36, whole[0].start, whole[0].end), /A 58 58 0 1 1 .* A 58 58 0 1 1 .* A 36 36 0 1 0/);
    assert.equal(sectorPath(60, 60, 58, 36, 1, 1), "");
});

test("labels are thinned and cut, values read as numbers", () => {
    const ticks = Array.from({length: 12}, (_, index) => ({at: index * 20, label: `L${index}`}));
    assert.equal(thinTicks(ticks, 200, 40).length, 4);
    assert.deepEqual(thinTicks(ticks.slice(0, 3), 200, 40), ticks.slice(0, 3));
    assert.equal(shortLabel("Photosynthesis"), "Photosynt…");
    assert.equal(shortLabel("Short"), "Short");
    assert.equal(chartValueText(42), "42");
    assert.equal(chartValueText(1.46), "1.5");
});

test("the grow-in eases out from zero to one", () => {
    assert.equal(chartEase(0), 0);
    assert.equal(chartEase(1), 1);
    assert.equal(chartEase(2), 1);
    assert.ok(chartEase(0.5) > 0.5 && chartEase(0.5) < 1);
});
