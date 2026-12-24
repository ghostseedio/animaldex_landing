import assert from "node:assert/strict";
import {readFileSync, statSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("app fonts are self-hosted and never fetched from Google at build time", () => {
    const source = readFileSync(join(root, "app/fonts.ts"), "utf8");
    assert.match(source, /from ["']next\/font\/local["']/);
    assert.doesNotMatch(source, /next\/font\/google/);
});

const fonts = readFileSync(join(root, "app/fonts.ts"), "utf8");
const css = readFileSync(join(root, "app/[locale]/_assets/globals.css"), "utf8");
const block = (name: string) => {
    const start = fonts.indexOf(`export const ${name} = localFont(`);
    assert.notEqual(start, -1, name);
    return fonts.slice(start).split("});")[0];
};
const STAND_INS = ["Heading stand-in Arial", "Heading stand-in Roboto", "Heading stand-in Roboto Regular"];
const OTHER_SCRIPTS = "Heading other scripts";

type Face = Record<string, string>;
const faces: Face[] = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => Object.fromEntries(
    match[1].split(";").map((line) => line.trim()).filter(Boolean).map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    })
));
const facesOf = (family: string) => faces.filter((face) => face["font-family"] === `"${family}"`);
const standIns = STAND_INS.flatMap(facesOf);
const percent = (value: string) => {
    assert.match(value, /^\d+(\.\d+)?%$/);
    return parseFloat(value) / 100;
};
const ranges = (face: Face) => face["unicode-range"].split(",").map((part) => {
    const match = /^U\+([0-9A-F]+)(?:-([0-9A-F]+))?$/.exec(part.trim());
    assert.ok(match, part);
    return [parseInt(match[1], 16), parseInt(match[2] ?? match[1], 16)] as const;
});

test("the heading font is not fetched ahead, and falls back to the stand-ins in order", () => {
    const heading = block("barlowCondensed");
    assert.match(heading, /preload: false/);
    assert.match(heading, /adjustFontFallback: false/);
    const fallback = /fallback: (\[[^\]]*\])/.exec(heading);
    assert.ok(fallback);
    assert.deepEqual(JSON.parse(fallback[1]), [...STAND_INS, OTHER_SCRIPTS]);
    assert.doesNotMatch(block("inter"), /preload: false/, "the body font stays fetched ahead");
});

test("every stand-in has the weights the heading font has, and downloads nothing", () => {
    const weights = [...block("barlowCondensed").matchAll(/weight: "(\d+)"/g)].map((match) => match[1]);
    assert.deepEqual(weights, ["500", "600", "700", "800"]);
    for (const family of STAND_INS) assert.deepEqual(facesOf(family).map((face) => face["font-weight"]), weights, family);
    for (const face of [...standIns, ...facesOf(OTHER_SCRIPTS)]) {
        assert.match(face.src, /^local\("[^"]+"\)(, local\("[^"]+"\))*$/, face["font-family"]);
    }
});

test("a stand-in's line is 1em above the baseline and 0.2em below, with no gap", () => {
    for (const face of standIns) {
        const label = `${face["font-family"]} ${face["font-weight"]}`;
        const size = percent(face["size-adjust"]);
        assert.ok(size > 0.7 && size < 0.9, label);
        assert.ok(Math.abs(size * percent(face["ascent-override"]) - 1) < 0.0005, label);
        assert.ok(Math.abs(size * percent(face["descent-override"]) - 0.2) < 0.0005, label);
        assert.equal(face["line-gap-override"], "0%", label);
    }
});

test("a stand-in holds Latin letters and common signs only", () => {
    const covers = (face: Face, char: string) => ranges(face).some(([from, to]) => char.codePointAt(0)! >= from && char.codePointAt(0)! <= to);
    for (const face of standIns) {
        for (const char of "AZaz09 &'’“”–—…éñüßœ€") assert.ok(covers(face, char), char);
        for (const [from, to] of ranges(face)) {
            assert.ok(to <= 0x02ff || (from >= 0x2000 && to <= 0x22ff), `U+${from.toString(16)}-${to.toString(16)}`);
        }
        for (const char of "ΩЖאعहไ한あ中") assert.ok(!covers(face, char), char);
    }
});

test("headings in other scripts keep the fallback they had", () => {
    assert.deepEqual(facesOf(OTHER_SCRIPTS), [{
        "font-family": `"${OTHER_SCRIPTS}"`,
        "src": 'local("Arial")',
        "size-adjust": "79.13%",
        "ascent-override": "126.37%",
        "descent-override": "25.27%",
        "line-gap-override": "0%"
    }]);
});

test("the logo's word has its own small file, fetched ahead", () => {
    const mark = block("wordmark");
    const paths = [...mark.matchAll(/path: "\.\/([^"]+)"/g)].map((match) => match[1]);
    assert.equal(paths.length, 1);
    assert.ok(statSync(join(root, "app", paths[0])).size < 4096);
    assert.doesNotMatch(mark, /preload: false/);
    assert.match(mark, /variable: "--font-wordmark"/);
    assert.match(fonts, /fontClassName = `[^`]*\$\{wordmark\.variable\}/);
    assert.match(css, /\.brand-word \{\s+font-family: var\(--font-wordmark\), var\(--font-display\),/);
});
