import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BufferGeometry, DataTexture, HalfFloatType, RGBAFormat} from "three";
import {decodeFmoveClips} from "@/ark-scene/fmove-clips";
import {arkFmovesOn, FMOVE_REST, FMOVE_SLOT_SECONDS, fmoveBeat, fmovePick, fmoveRollPhase, type FmoveUse} from "@/ark-scene/fmove-pick";
import type {RigModel} from "@/ark-scene/rig-player";

/**
 * ANIM-PORT: the Roblox game's attack moves (F-moves) on the web rigs, as an additive overlay beside the v3 rig set
 * (`fmove-clips.json`, made by AnimalDex scripts/talking-models/rig/fmoves_ship.py). Behind a scene switch, default on since 2026-12-19 (`?fmoves=0` turns it off).
 */

const FILE = "0123456789ab.fmove.bin";
const OVERLAY = {
    kind: "ark-fmove-clips",
    version: 1,
    species: {
        "cape-buffalo": {
            set: 3,
            rig: "0532594e0f70",
            file: FILE,
            bones: 2,
            rows: 6,
            bytes: 288,
            fmove_clips: [
                {name: "fm_horn_hook", base: "horn_hook", kinds: ["threat", "contest", "strike"], duration: 0.9, frames: 2, row: 0, rows: 3, loop: false, file: FILE},
                {name: "fm_cow_kick", base: "cow_kick", kinds: ["threat"], duration: 0.6, frames: 2, row: 3, rows: 3, loop: false, file: FILE}
            ]
        },
        "mute-swan": {set: 6, rig: "7b323be22532", file: FILE, bones: 2, rows: 3, fmove_clips: [{name: "fm_wing_beat", kinds: ["threat", "contest"], duration: 0.7, frames: 2, row: 0, rows: 3, loop: false, flight: true}]},
        // Malformed: a v5 big cat (never), a bad file, a clip past the rows, an unprefixed name, no known kind.
        "sumatran-tiger": {set: 5, rig: "aaaaaaaaaaaa", file: FILE, bones: 2, rows: 3, fmove_clips: [{name: "fm_x", kinds: ["strike"], duration: 1, row: 0, rows: 3}]},
        "bad-file": {set: 3, rig: "aaaaaaaaaaaa", file: "x.bin", bones: 2, rows: 3, fmove_clips: [{name: "fm_x", kinds: ["strike"], duration: 1, row: 0, rows: 3}]},
        "bad-clips": {
            set: 3,
            rig: "aaaaaaaaaaaa",
            file: FILE,
            bones: 2,
            rows: 3,
            fmove_clips: [
                {name: "fm_past", kinds: ["strike"], duration: 1, row: 2, rows: 3},
                {name: "coil_strike", kinds: ["strike"], duration: 1, row: 0, rows: 3},
                {name: "fm_nokind", kinds: ["dance"], duration: 1, row: 0, rows: 3}
            ]
        }
    }
};

test("the overlay's read: v3 and v6 rigs, fm_ names only, every clip inside its bin, the beats it can play", () => {
    const list = decodeFmoveClips(OVERLAY)!;
    assert.deepEqual(Array.from(list.keys()).sort(), ["cape-buffalo", "mute-swan"]);
    const buffalo = list.get("cape-buffalo")!;
    assert.equal(buffalo.set, 3);
    assert.deepEqual(buffalo.clips.map((c) => [c.name, c.row, c.rows, c.seconds, c.loop]), [["fm_horn_hook", 0, 3, 0.9, false], ["fm_cow_kick", 3, 3, 0.6, false]]);
    assert.deepEqual(buffalo.clips[0].kinds, ["threat", "contest", "strike"]);
    const swan = list.get("mute-swan")!;
    assert.equal(swan.set, 6);
    assert.equal(swan.clips[0].flight, true);
    assert.equal(decodeFmoveClips({...OVERLAY, kind: "ark-power-clips"}), null);
    assert.equal(decodeFmoveClips({...OVERLAY, version: 2}), null);
    assert.equal(decodeFmoveClips(null), null);
});

test("the switch is on by default; ?fmoves=0 turns it off, and __arkFmoves wins over the address", () => {
    const g = globalThis as {__arkFmoves?: boolean; location?: {search?: string}};
    const was = g.__arkFmoves;
    const wasLocation = g.location;
    try {
        delete g.__arkFmoves;
        g.location = undefined;
        assert.equal(arkFmovesOn(), true, "no address: on");
        g.location = {search: ""};
        assert.equal(arkFmovesOn(), true);
        g.location = {search: "?fmoves=0"};
        assert.equal(arkFmovesOn(), false, "?fmoves=0 turns it off");
        g.location = {search: "?fmoves=1"};
        assert.equal(arkFmovesOn(), true);
        g.__arkFmoves = true;
        g.location = {search: "?fmoves=0"};
        assert.equal(arkFmovesOn(), true, "the page's own switch wins");
        g.__arkFmoves = false;
        g.location = {search: ""};
        assert.equal(arkFmovesOn(), false);
    } finally {
        if (was === undefined) delete g.__arkFmoves;
        else g.__arkFmoves = was;
        g.location = wasLocation;
    }
});

test("switch off, the scene is as before: the layer is made only when the switch is on, and every pick needs it", () => {
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    // (One place makes it, under the switch; one place reads it, behind the layer existing.)
    assert.equal(src.match(/fmoves = m\.createArkFmoveClips\(/g)?.length, 1);
    assert.ok(/if \(arkFmovesOn\(\)\)\s*void import\("@\/ark-scene\/fmove-clips"\)/.test(src), "the loader comes only with the switch on");
    assert.equal(src.match(/fmoves\.usesFor\(/g)?.length, 1);
    assert.ok(src.includes("if (fmoves && !reducedMotion"), "the pick is behind the layer");
    assert.ok(src.includes("if (fmHold) where.roll -="), "the roll is taken off only for a death roll playing");
    assert.ok(src.includes("let fmHold: {name: string; roll: number} | null = null;"));
    // (The static import is the small picker only, never the loader.)
    assert.ok(!/^import \{[^}]*\} from "@\/ark-scene\/fmove-clips";/m.test(src));
});

test("the beats: a strike lunges even on the move; a contest, a box or a threat only standing; nothing in the air", () => {
    const base = {flying: false, state: null, reactive: null, holdRoll: null, rollTurns: 2, travelling: false};
    assert.deepEqual(fmoveBeat({...base, state: "strike"}), {kind: "strike", play: "once"});
    assert.deepEqual(fmoveBeat({...base, state: "strike", travelling: true}), {kind: "strike", play: "once"});
    assert.deepEqual(fmoveBeat({...base, state: "swipe"}), {kind: "swipe", play: "once"});
    for (const state of ["fight", "butt", "clash"]) assert.deepEqual(fmoveBeat({...base, state}), {kind: "contest", play: "repeat"});
    assert.equal(fmoveBeat({...base, state: "clash", travelling: true}), null);
    assert.deepEqual(fmoveBeat({...base, state: "box"}), {kind: "box", play: "repeat"});
    assert.deepEqual(fmoveBeat({...base, state: "rear"}), {kind: "rear", play: "once"});
    assert.deepEqual(fmoveBeat({...base, reactive: "threat_display"}), {kind: "threat", play: "repeat"});
    assert.deepEqual(fmoveBeat({...base, state: "drive_charge"}), {kind: "threat", play: "repeat"});
    assert.equal(fmoveBeat({...base, state: "strike", flying: true}), null);
    for (const state of ["walk", "eat", "graze", "play_fight", "display", null]) assert.equal(fmoveBeat({...base, state}), null, String(state));
    assert.equal(fmoveBeat({...base, reactive: "flee"}), null);
});

test("a crocodilian's roll with its catch is its death roll in step with the turns, and only while it turns", () => {
    const base = {flying: false, state: "eat", reactive: null, rollTurns: 2, travelling: false};
    assert.deepEqual(fmoveBeat({...base, holdRoll: Math.PI}), {kind: "hold", play: "sync"});
    assert.equal(fmoveBeat({...base, holdRoll: 0.1}), null);
    assert.equal(fmoveBeat({...base, holdRoll: 4 * Math.PI}), null);
    assert.equal(fmoveBeat({...base, holdRoll: 4 * Math.PI - 0.1}), null);
    // (One whole turn of the clip a whole turn of the act's roll, the clip's turn the other way about +z.)
    assert.ok(Math.abs(fmoveRollPhase(0)) < 1e-12);
    assert.ok(Math.abs(fmoveRollPhase(-Math.PI / 2) - 0.25) < 1e-12);
    assert.ok(Math.abs(fmoveRollPhase(Math.PI / 2) - 0.75) < 1e-12);
    assert.ok(Math.abs(fmoveRollPhase(2 * Math.PI)) < 1e-9);
    assert.ok(Math.abs(fmoveRollPhase(3 * Math.PI) - 0.5) < 1e-9);
});

test("the pick: the moves for the beat only, the one playing kept to its end and rest, else by seed and the shared clock's slot", () => {
    const uses: FmoveUse[] = [
        {name: "fm_horn_hook", seconds: 0.9, loop: false, kinds: ["threat", "contest", "strike"]},
        {name: "fm_cow_kick", seconds: 0.6, loop: false, kinds: ["threat"]}
    ];
    const idle = {name: "idle", phase: 0.3};
    assert.equal(fmovePick(uses, "contest", idle, 0.9, 0)?.name, "fm_horn_hook");
    assert.equal(fmovePick(uses, "box", idle, 0.9, 0), null);
    const a = fmovePick(uses, "threat", idle, 0.2, 100)!.name;
    assert.equal(fmovePick(uses, "threat", idle, 0.2, 100)!.name, a, "the same for every viewer");
    const other = a === "fm_horn_hook" ? "fm_cow_kick" : "fm_horn_hook";
    assert.equal(fmovePick(uses, "threat", idle, 0.2, 100 + FMOVE_SLOT_SECONDS)!.name, other, "the next slot, the next move");
    assert.equal(fmovePick(uses, "threat", {name: other, phase: 0.5}, 0.2, 100)!.name, other, "kept while it plays");
    assert.equal(fmovePick(uses, "threat", {name: other, phase: 1 + FMOVE_REST * 0.5}, 0.2, 100)!.name, other, "and through its rest");
    assert.equal(fmovePick(uses, "threat", {name: other, phase: 1 + FMOVE_REST + 0.01}, 0.2, 100)!.name, a);
});

function fakeModel(set: number, version: string, bones: number, rows: number): RigModel {
    const data = new Uint16Array(rows * bones * 12).fill(0x3c00);
    const texture = new DataTexture(data, bones * 3, rows, RGBAFormat, HalfFloatType);
    return {
        slug: "x",
        geometry: new BufferGeometry(),
        texture,
        bones,
        clips: {idle: {name: "idle", frames: rows - 1, rows, row: 0, seconds: 1, loop: true}},
        facingDeg: 0,
        bytes: data.byteLength,
        data,
        set,
        entryVersion: 3,
        plan: "quadruped",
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

test("RigLibrary.addFmoveClips: appended after the rig's own rows, only on the v3 or v6 file they were made for, once", async () => {
    const {RigLibrary} = await import("@/ark-scene/rig-player");
    const rigs = new RigLibrary(null, {species: 4, bytes: 1e9});
    const models = (rigs as unknown as {models: Map<string, RigModel>}).models;
    models.set("cape-buffalo", fakeModel(3, "0532594e0f70", 2, 4));
    models.set("mute-swan", fakeModel(6, "7b323be22532", 2, 4));
    models.set("sumatran-tiger", fakeModel(5, "aaaaaaaaaaaa", 2, 4));
    const list = decodeFmoveClips(OVERLAY)!;
    const bin = (rows: number) => new Uint16Array(rows * 2 * 12).fill(0x4000).buffer;
    const buffalo = list.get("cape-buffalo")!;
    assert.equal(rigs.addFmoveClips("cape-buffalo", 3, "ffffffffffff", bin(6), buffalo.clips), false, "another file of the species");
    assert.equal(rigs.addFmoveClips("cape-buffalo", 6, "0532594e0f70", bin(6), buffalo.clips), false, "another set");
    assert.equal(rigs.addFmoveClips("cape-buffalo", 3, "0532594e0f70", bin(5), buffalo.clips), true, "the clips that fit a short bin");
    const m = models.get("cape-buffalo")!;
    assert.deepEqual(m.fmoveClips, ["fm_horn_hook"]);
    assert.equal(m.clips.fm_horn_hook.row, 4, "after the rig's own 4 rows");
    assert.equal(m.data.length, (4 + 5) * 2 * 12);
    assert.equal((m.texture.image as {height: number}).height, 9);
    assert.equal(rigs.addFmoveClips("cape-buffalo", 3, "0532594e0f70", bin(6), buffalo.clips), false, "once per rig load");
    assert.equal(rigs.addFmoveClips("mute-swan", 6, "7b323be22532", bin(3), list.get("mute-swan")!.clips), true, "a v6 rig");
    assert.equal(rigs.addFmoveClips("sumatran-tiger", 5, "aaaaaaaaaaaa", bin(3), list.get("mute-swan")!.clips), false, "never a v5 big cat");
    rigs.dispose();
});
