import assert from "node:assert/strict";
import test from "node:test";
import {arkSnapActivity, arkSnapPlaceWords, arkSnapState, type ArkSnapAbout} from "@/lib/ark-snaps/state";

const ABOUT: ArkSnapAbout = {
    awake: false,
    act: null,
    asleep: true,
    doing: "sleep",
    airborne: false,
    rest: "asleep_burrow",
    under: 0,
    near: ["Red Deer", "Red Deer", "European Badger"],
    zone: "woodland",
    island: "wild",
    area: null,
    enclosure: null,
    hour: 5.237
};

test("arkSnapActivity: the scene's own state, never a guess", () => {
    assert.equal(arkSnapActivity(ABOUT), "asleep");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: "graze"}), "eating");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: "wander", act: "stalk"}), "hunting");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: "swim"}), "swimming");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: null, airborne: true}), "flying");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: "basking", doing: null}), "resting");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: "wander"}), "moving");
    assert.equal(arkSnapActivity({...ABOUT, asleep: false, rest: null, doing: null}), "awake");
    // What is drawn wins over the day's state (a "sleeping" cat drawn crouched and alert is not asleep).
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "flee", crouch: 0.6}}}), "alert");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "watch_camera"}}}), "watching");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}}}), "asleep");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "something_new"}}}), "awake");
    // Asleep by its day, but drawn standing (its rig's standing clip, or a model with no rig): "standing", not asleep.
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: true, sleepClipped: false}}}), "standing");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: true, sleepClipped: true}}}), "asleep");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: true, sleepClipped: true, rigWeight: 1}}}), "asleep");
    // A sleep clip at no weight poses nothing: the model stands as it was made.
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: true, sleepClipped: true, rigWeight: 0}}}), "standing");
    assert.equal(arkSnapActivity({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: false, sleepClipped: false}}}), "standing");
    assert.equal(arkSnapPlaceWords({...ABOUT, drawn: {reactive: {action: "alert"}}}), "the woodland on the wild island");
});

test("arkSnapPlaceWords: its spot when the rest names one, its zone and island, or where it is kept", () => {
    assert.equal(arkSnapPlaceWords(ABOUT), "in its burrow, the woodland on the wild island");
    assert.equal(arkSnapPlaceWords({...ABOUT, rest: null}), "the woodland on the wild island");
    assert.equal(arkSnapPlaceWords({...ABOUT, rest: null, island: "town", area: "house", zone: "farm_garden"}), "a home in the town");
    assert.equal(arkSnapPlaceWords({...ABOUT, rest: null, zone: null}), "the wild island");
});

test("arkSnapState: the keys ark_snap_record_v1 accepts", () => {
    const state = arkSnapState(ABOUT, {young: 2, dark: 0.8});
    assert.deepEqual(state, {
        activity: "asleep",
        place_words: "in its burrow, the woodland on the wild island",
        near: ["Red Deer", "Red Deer", "European Badger"],
        hour: 5.2,
        with_young: 2,
        island: "wild",
        dark: true
    });
    const allowed = new Set(["activity", "place_words", "near", "hour", "with_young", "island", "kept_in", "dark"]);
    for (const key of Object.keys(arkSnapState({...ABOUT, area: "zoo", island: "town"}, {young: 0, dark: 0}))) assert.ok(allowed.has(key), key);
    assert.equal(arkSnapState({...ABOUT, area: "zoo", island: "town"}, {young: 0, dark: 0}).kept_in, "the zoo");
    // Asleep by its day, drawn on its feet: the still is marked as not reading as its state.
    assert.equal(arkSnapState({...ABOUT, drawn: {reactive: {action: "off"}, sleepClip: {rigged: true, sleepClipped: false}}}, {young: 0, dark: 0}).pose_reads, false);
    assert.equal(arkSnapState(ABOUT, {young: 0, dark: 0}).pose_reads, undefined);
});

test("FRIENDS-TOGETHER: a friend near it is in its sight as 'your friend' (in the photo when framed), after its young", async () => {
    const {arkSnapSight} = await import("@/lib/ark-snaps/state");
    const about = {...ABOUT, species: "s1", ahead: [{id: "f1", name: "Grey Heron", species: "s2", d: 6}, {id: "x", name: "Red Deer", species: "s1", d: 4}]};
    const framed = arkSnapSight(about, {young: [], hunts: [], huntedBy: [], dark: 0, friends: [{id: "f1", name: "Grey Heron", d: 6, framed: true}, {id: "f2", name: "Eurasian Badger", d: 22}]});
    assert.deepEqual(framed.sight.in_sight?.map((t) => [t.name, t.relation ?? null]), [["Grey Heron", "your friend, in the photo"], ["Red Deer", "your kind"], ["Eurasian Badger", "your friend"]]);
    assert.equal(framed.lookAt, "f1");
});
