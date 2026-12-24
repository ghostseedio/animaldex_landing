import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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
const font = (name: string) => fonts.slice(fonts.indexOf(`export const ${name} = localFont(`)).split("});")[0];
const faces = Array.from(css.matchAll(/@font-face \{\n([\s\S]*?)\n\}/g), ([, body]) => {
    const value = (key: string) => body.match(new RegExp(`${key}: ([^;]*);`))?.[1] ?? "";
    return {family: value("font-family").replace(/"/g, ""), weight: value("font-weight"), src: value("src"), size: parseFloat(value("size-adjust")), ascent: parseFloat(value("ascent-override")), descent: parseFloat(value("descent-override")), gap: value("line-gap-override"), range: value("unicode-range")};
});
const standIns = faces.filter((face) => face.family.startsWith("Heading stand-in"));

test("the heading font is not fetched ahead, and a heading waits in a stand-in that is on the reader's own phone", () => {
    assert.match(font("barlowCondensed"), /preload: false/);
    assert.match(font("barlowCondensed"), /fallback: \["Heading stand-in Arial", "Heading stand-in Roboto", "Heading stand-in Roboto Regular", "Heading other scripts"\]/);
    assert.doesNotMatch(font("inter"), /preload: false/);
    assert.equal(standIns.length, 15);
    for (const face of standIns) assert.match(face.src, /^local\([^)]*\)(, local\([^)]*\))*$/, "never a download");
});

test("a stand-in's line is as high as the heading font's: 1em above the baseline, 0.2em below", () => {
    for (const face of standIns) {
        assert.ok(Math.abs(face.size * face.ascent / 100 - 100) < 0.05, `${face.family} ${face.weight}`);
        assert.ok(Math.abs(face.size * face.descent / 100 - 20) < 0.05, `${face.family} ${face.weight}`);
        assert.equal(face.gap, "0%");
    }
});

test("a stand-in holds no character of another script, and those keep the fallback they had", () => {
    for (const face of standIns) {
        assert.ok(face.range, face.family);
        for (const part of face.range.split(", ")) {
            const last = parseInt(part.replace("U+", "").split("-").pop()!, 16);
            assert.ok(last < 0x300 || (last >= 0x2000 && last < 0x2300), part);
        }
    }
    const other = faces.find((face) => face.family === "Heading other scripts");
    assert.deepEqual(other, {family: "Heading other scripts", weight: "", src: 'local("Arial")', size: 79.13, ascent: 126.37, descent: 25.27, gap: "0%", range: ""});
});

test("the logo's word has its own small font, fetched ahead", () => {
    assert.doesNotMatch(font("wordmark"), /preload: false/);
    assert.match(fonts, /\$\{wordmark\.variable\}/);
    assert.match(css, /\.brand-word \{\n    font-family: var\(--font-wordmark\), var\(--font-display\)/);
    assert.ok(readFileSync(join(root, "app/font-files/barlow-condensed-wordmark-800-normal.woff2")).length < 4096);
    assert.match(readFileSync(join(root, "components/brand/brand-lockup.tsx"), "utf8"), />Animal<[\s\S]*>Dex</);
});
