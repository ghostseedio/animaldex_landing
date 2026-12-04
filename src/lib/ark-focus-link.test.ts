import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// GROWTH (SURFACES' find, 2026-12-04): every clip's link is `/ark?focus=<id>`, and it must take the viewer TO the animal.
// On prod a town human's link left the camera over the strait's water: the person was at a boat's helm, flown to where
// the boat was when chosen and left there; and until the town joined, the idle Watch flew the view off to the wild
// island's animals. The scene is WebGL (checked in a browser: `/ark?focus=` for wild, water, farm, zoo, aquarium, house,
// town wildlife and a human); these pin the wiring.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const scene = read("src/ark-scene/index.ts");
const archipelago = read("src/ark-scene/islands/archipelago.ts");

const body = (source: string, start: string, end: string) => {
    const from = source.indexOf(start);
    assert.ok(from >= 0, `${start} not found`);
    const to = source.indexOf(end, from + start.length);
    assert.ok(to > from, `${end} not found after ${start}`);
    return source.slice(from, to);
};

test("a focus held for the town keeps the idle Watch off until the town has joined", () => {
    const select = body(archipelago, "select: (id: string | null, closeUp?: boolean) => {", "dispose: () => {");
    assert.match(select, /pendingSelect = id \? \{id, closeUp\} : null;\s*\/\/[^\n]*\n\s*scene\?\.awaitSelection\?\.\(Boolean\(pendingSelect\)\);/);
    const joined = body(archipelago, "scene.attachIsland(town, whole, () => {", "attached = true;");
    assert.ok(joined.indexOf("scene.awaitSelection?.(false)") >= 0 && joined.indexOf("scene.awaitSelection?.(false)") < joined.indexOf("scene.select(id, closeUp)"), joined);
    const watch = body(scene, "const stepWatch = (nowS: number) => {", "startWatch();");
    assert.match(watch, /if \(!idle \|\|[^\n]*selectionAwaited\) return;/);
    assert.match(scene, /awaitSelection: \(on: boolean\) => \{\s*selectionAwaited = on;/);
});

test("a chosen person out of doors is flown to as they move and kept in view", () => {
    const human = body(scene, "const selectHuman = (chosen: ChosenHuman<ArkAnimal>, flyTo: boolean, wait = true) => {", "/** Humans visible: a person chosen at home");
    assert.match(human, /flight\.aim = \(\) => \(humanTrack\?\.id === id \? humanAimNow\(id\) : null\);/);
    assert.match(human, /humanTrack = \{id, last: null\};/);
    // (Followed each frame on the town's humans' own frame, let go on a touch or another choice.)
    assert.match(scene, /stepPendingHuman\(\); \/\/ humans visible\n\s*stepHumanTrack\(\);/);
    const select = body(scene, "const select = (id: string | null, flyTo: boolean, close = false) => {", "const human = chosenHuman(");
    assert.match(select, /humanTrack = null;/);
    assert.match(scene, /controls\.addEventListener\("start", \(\) => \{\s*humanTrack = null;\s*\}\);/);
});
