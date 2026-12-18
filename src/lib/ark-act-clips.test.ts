import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BufferGeometry, DataTexture, HalfFloatType, RGBAFormat} from "three";
import {arkActClipsOn, createArkActClips, decodeActClips} from "@/ark-scene/act-clips";
import {ASLEEP_CLIPS, beatClip, recipeClip, type RigModel} from "@/ark-scene/rig-player";

/**
 * ANIM-CLIPS: a rig's missing strike, graze or sleep from the Roblox game's own clips, as an additive overlay beside the
 * v3 rig set (`act-clips.json`, made by AnimalDex scripts/talking-models/rig/actclips_ship.py), appended under the web's
 * own names where the rig has none.
 */

const FILE = "0123456789ab.act.bin";
const OVERLAY = {
    kind: "ark-act-clips",
    version: 1,
    species: {
        "black-ant": {
            set: 3,
            rig: "aaaaaaaaaaaa",
            file: FILE,
            bones: 2,
            rows: 9,
            act_clips: [
                {name: "graze", base: "feed", duration: 1.6, frames: 2, row: 0, rows: 3, loop: true, file: FILE},
                {name: "sleep", base: "sleep", duration: 4, frames: 2, row: 3, rows: 3, loop: true, file: FILE},
                {name: "strike", base: "strike", duration: 0.8, frames: 2, row: 6, rows: 3, loop: false, file: FILE}
            ]
        },
        "ball-python": {set: 6, rig: "bbbbbbbbbbbb", file: FILE, bones: 2, rows: 3, act_clips: [{name: "sleep", duration: 2, frames: 2, row: 0, rows: 3, loop: true}]},
        // Malformed: a v5 big cat, a bad file name, a clip past its rows, a name that is not an act clip.
        "sumatran-tiger": {set: 5, rig: "cccccccccccc", file: FILE, bones: 2, rows: 3, act_clips: [{name: "strike", duration: 1, row: 0, rows: 3}]},
        "bad-file": {set: 3, rig: "cccccccccccc", file: "x.fmove.bin", bones: 2, rows: 3, act_clips: [{name: "strike", duration: 1, row: 0, rows: 3}]},
        "bad-clips": {
            set: 3,
            rig: "cccccccccccc",
            file: FILE,
            bones: 2,
            rows: 3,
            act_clips: [
                {name: "strike", duration: 1, row: 2, rows: 3},
                {name: "fm_strike", duration: 1, row: 0, rows: 3},
                {name: "walk", duration: 1, row: 0, rows: 3}
            ]
        }
    }
};

test("the overlay's read: v3 and v6 rigs, the web's strike / graze / sleep only, every clip inside its bin", () => {
    const list = decodeActClips(OVERLAY)!;
    assert.deepEqual(Array.from(list.keys()).sort(), ["ball-python", "black-ant"]);
    const ant = list.get("black-ant")!;
    assert.deepEqual(ant.clips.map((c) => [c.name, c.row, c.rows, c.seconds, c.loop]), [["graze", 0, 3, 1.6, true], ["sleep", 3, 3, 4, true], ["strike", 6, 3, 0.8, false]]);
    assert.equal(list.get("ball-python")!.set, 6);
    assert.equal(decodeActClips({...OVERLAY, kind: "ark-fmove-clips"}), null);
    assert.equal(decodeActClips({...OVERLAY, version: 2}), null);
    assert.equal(decodeActClips(null), null);
});

test("the switch is on by default; ?actclips=0 turns it off, and __arkActClips wins over the address", () => {
    const g = globalThis as {__arkActClips?: boolean; location?: {search?: string}};
    const was = g.__arkActClips;
    const wasLocation = g.location;
    try {
        delete g.__arkActClips;
        g.location = undefined;
        assert.equal(arkActClipsOn(), true);
        g.location = {search: "?actclips=0"};
        assert.equal(arkActClipsOn(), false);
        g.__arkActClips = true;
        assert.equal(arkActClipsOn(), true);
        g.__arkActClips = false;
        g.location = {search: ""};
        assert.equal(arkActClipsOn(), false);
    } finally {
        if (was === undefined) delete g.__arkActClips;
        else g.__arkActClips = was;
        g.location = wasLocation;
    }
});

function fakeModel(set: number, version: string, bones: number, rows: number, names: string[] = ["idle"]): RigModel {
    const data = new Uint16Array(rows * bones * 12).fill(0x3c00);
    const texture = new DataTexture(data, bones * 3, rows, RGBAFormat, HalfFloatType);
    return {
        slug: "x",
        geometry: new BufferGeometry(),
        texture,
        bones,
        clips: Object.fromEntries(names.map((name) => [name, {name, frames: rows - 1, rows, row: 0, seconds: 1, loop: true}])),
        facingDeg: 0,
        bytes: data.byteLength,
        data,
        set,
        entryVersion: 3,
        plan: "insect",
        flight: false,
        flightOpen: false,
        code: null,
        look: null,
        lookOff: false,
        grips: [],
        loco: null,
        wings: null,
        usedAt: 0,
        version
    } as unknown as RigModel;
}

const bin = (rows: number) => new Uint16Array(rows * 2 * 12).fill(0x4000).buffer;

test("RigLibrary.addActClips: after the rig's own rows, never over a clip of its own, only on its file, once", async () => {
    const {RigLibrary} = await import("@/ark-scene/rig-player");
    const rigs = new RigLibrary(null, {species: 4, bytes: 1e9});
    const models = (rigs as unknown as {models: Map<string, RigModel>}).models;
    models.set("black-ant", fakeModel(3, "aaaaaaaaaaaa", 2, 4, ["idle", "sleep"]));
    models.set("sumatran-tiger", fakeModel(5, "cccccccccccc", 2, 4));
    const ant = decodeActClips(OVERLAY)!.get("black-ant")!;
    assert.equal(rigs.addActClips("black-ant", 3, "ffffffffffff", bin(9), ant.clips), false, "another file of the species");
    assert.equal(rigs.addActClips("black-ant", 6, "aaaaaaaaaaaa", bin(9), ant.clips), false, "another set");
    assert.equal(rigs.addActClips("black-ant", 3, "aaaaaaaaaaaa", bin(9), ant.clips), true);
    const m = models.get("black-ant")!;
    assert.deepEqual(m.actClips, ["graze", "strike"], "its own sleep kept");
    assert.equal(m.clips.sleep.row, 0, "its own sleep's rows untouched");
    assert.equal(m.clips.graze.row, 4, "after the rig's own 4 rows");
    assert.equal(m.clips.strike.row, 10);
    assert.equal((m.texture.image as {height: number}).height, 13);
    assert.equal(rigs.addActClips("black-ant", 3, "aaaaaaaaaaaa", bin(9), ant.clips), false, "once per rig load");
    assert.equal(rigs.addActClips("sumatran-tiger", 5, "cccccccccccc", bin(9), ant.clips), false, "never a v5 big cat");
});

test("the loader: the list once, a rig that loaded before it looked at when it comes, its bin only for what it lacks", async () => {
    const asked: string[] = [];
    const rigsHave = new Map<string, {set: number; version: string; bones: number; clips: Set<string>}>([
        ["black-ant", {set: 3, version: "aaaaaaaaaaaa", bones: 2, clips: new Set(["idle"])}],
        ["ball-python", {set: 6, version: "zzzzzzzzzzzz", bones: 2, clips: new Set(["idle"])}],
        ["red-fox", {set: 3, version: "dddddddddddd", bones: 2, clips: new Set(["idle", "strike"])}]
    ]);
    const added: Array<[string, string[]]> = [];
    const fetcher = (async (url: string) => {
        asked.push(String(url));
        if (String(url).endsWith("/act-clips.json")) return {ok: true, json: async () => OVERLAY} as Response;
        return {ok: true, arrayBuffer: async () => bin(9)} as Response;
    }) as unknown as typeof fetch;
    const layer = createArkActClips(
        {
            base: "https://x/ark-rig/v3",
            loaded: (slug) => {
                const r = rigsHave.get(slug);
                return r ? {set: r.set, version: r.version, bones: r.bones, has: (name) => r.clips.has(name)} : null;
            },
            add: (slug, _set, _rig, _bin, clips) => {
                added.push([slug, clips.map((c) => c.name)]);
                return true;
            }
        },
        fetcher
    );
    layer.onRig("black-ant");
    layer.onRig("ball-python");
    layer.onRig("red-fox");
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(asked.filter((u) => u.endsWith("/act-clips.json")).length, 1, "the list once");
    assert.deepEqual(added, [["black-ant", ["graze", "sleep", "strike"]]], "the python's rig is another file; the fox is not listed");
    assert.ok(asked.includes(`https://x/ark-rig/v3/black-ant/${FILE}`));
    layer.dispose();
});

test("the names it fills are the ones the scene asks for: a strike, a meal's or a peck's graze, a sleep", () => {
    const has = (names: string[]) => (name: string) => names.includes(name);
    assert.equal(recipeClip("strike", has(["idle", "strike"]))?.name, "strike");
    assert.equal(recipeClip("eat", has(["idle", "graze"]))?.name, "graze");
    assert.equal(recipeClip("peck", has(["idle", "graze"]))?.name, "graze");
    assert.equal(beatClip("peck", null, has(["idle", "graze"])), "graze");
    assert.equal(recipeClip("sleep", has(["idle", "sleep"]))?.name, "sleep");
    assert.ok(ASLEEP_CLIPS.includes("sleep"));
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.equal(src.match(/actClips\?\.onRig\(slug\)/g)?.length, 1, "asked for as each rig loads");
    assert.ok(src.includes("const actClips: ArkActClips | null = arkActClipsOn()"), "behind the switch");
});
