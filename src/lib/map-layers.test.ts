import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {basename, join} from "node:path";
import test from "node:test";

// Leaflet gives its own parts z-index 200 to 1000. A map without a layer of its own (`isolate`) therefore lies above
// the open menu (100), the header (50) and every suggestion list (30): seen on /locations on a phone, 29 Dec 2026.

const tsxIn = (folder: string): string[] => readdirSync(folder, {withFileTypes: true}).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? tsxIn(path) : path.endsWith(".tsx") ? [path] : [];
});
const files = ["app", "components"].flatMap((folder) => tsxIn(join(process.cwd(), "src", folder)))
    .map((path) => ({name: basename(path), text: readFileSync(path, "utf8")}));
const maps = files.filter(({text}) => text.includes('"leaflet/dist/leaflet.css"'));

/** The element right around `inside` has the class `isolate`. */
const isolated = (text: string, inside: RegExp) => {
    const start = text.search(inside);
    const around = text.slice(0, start).match(/<div className=(?:"([^"]*)"|\{`([^`]*)`\})>\s*$/);
    return /(^|\s)isolate(\s|$)/.test(around?.[1] ?? around?.[2] ?? "");
};

test("every map keeps its layers to itself, below the menu", () => {
    assert.ok(maps.length >= 4, "the maps were not found");
    for (const map of maps) {
        const component = map.text.match(/export default function (\w+)/)?.[1];
        const users = files.filter(({text}) => new RegExp(`<${component}\\b`).test(text));
        // Either the map's own box is a layer, or (a card lies on the map) the box that holds both, wherever it is shown.
        const own = isolated(map.text, /<div(?=[^>]*\bref=\{\w*[cC]ontainer\w*\})/);
        assert.ok(own || (users.length && users.every(({text}) => isolated(text, new RegExp(`<${component}\\b`)))),
            `${map.name}: put "isolate" on the box around the map, or it covers the open menu`);
    }
});
