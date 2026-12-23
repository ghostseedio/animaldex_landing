import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {test} from "node:test";
import {LITE_MEETING_LAST, liteMeeting} from "@/ark-scene/lite/arrival-plan";
import {MEET_PLACES, meetCrop, meetPlace, meetRetryMs, meetsAsItself, within} from "@/ark-scene/lite/meet-look";

test("the first meeting never shows a kind with many coats in its plain one", () => {
    for (const plain of ["domestic-cat", "domestic-dog", "cow", "koi", "human"]) assert.equal(meetsAsItself({model_slug: plain}), false, plain);
});

test("no cat or dog is met at all while looks are not matched, whatever model it wears", () => {
    for (const slug of ["domestic-cat-grey-tabby", "domestic-cat-black", "persian", "maine-coon"]) assert.equal(meetsAsItself({model_slug: slug, scientific_name: "Felis catus"}), false, slug);
    for (const slug of ["golden-retriever", "samoyed", "labrador-retriever"]) assert.equal(meetsAsItself({model_slug: slug, scientific_name: "Canis lupus familiaris"}), false, slug);
    assert.equal(meetsAsItself({model_slug: "domestic-cat-grey"}), false, "not even without its scientific name");
    assert.equal(meetsAsItself({model_slug: "some-breed", scientific_name: "Canis familiaris"}), false);
});

test("a breed standing in for its kind is not met; a wild animal, a wolf and a wildcat too, is", () => {
    assert.equal(meetsAsItself({model_slug: "ankole-watusi", scientific_name: "Bos taurus", species_profile_id: "a", kind_species_profile_id: "b"}), false);
    for (const [slug, name] of [["european-robin", "Erithacus rubecula"], ["red-fox", "Vulpes vulpes"], ["eurasian-wolf", "Canis lupus lupus"], ["european-wildcat", "Felis silvestris"]]) {
        assert.equal(meetsAsItself({model_slug: slug, scientific_name: name, species_profile_id: "a", kind_species_profile_id: "a"}), true, slug);
        assert.equal(meetsAsItself({model_slug: slug, scientific_name: name, species_profile_id: "a"}), true, slug);
    }
});

test("a model that does not look like its kind is not met", () => {
    assert.equal(meetsAsItself({model_slug: "ocellaris-clownfish", scientific_name: "Amphiprion ocellaris"}), false);
});

test("no model, no meeting", () => {
    assert.equal(meetsAsItself({model_slug: null}), false);
    assert.equal(meetsAsItself({model_slug: ""}), false);
});

test("every place it can stand in has its picture, and a zone without one asks for none", () => {
    for (const zone of MEET_PLACES) assert.ok(existsSync(`public${meetPlace(zone)}`), zone);
    assert.equal(meetPlace("open_ocean"), null);
});

test("only an app that asks for the first meeting gets it", () => {
    const page = readFileSync("public/ark/embed.html", "utf8");
    assert.match(page, /meet: Boolean\(message\.meet\)/);
    const view = readFileSync("src/ark-scene/lite/lite-view.ts", "utf8");
    assert.match(view, /if \(meet && !meetsAsItself\(animal\)\) \{\s*told\("none"\);/);
});

test("a first meeting whose files did not come is tried again, further apart, and not for ever", () => {
    assert.deepEqual([0, 1, 2, 3, 9].map(meetRetryMs), [2000, 4000, 8000, 15_000, 15_000]);
    assert.equal(meetRetryMs(40), null);
    const stage = readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8");
    // The time limit is every other arrival's: a person's first animal comes in however late it is ready.
    assert.match(stage, /!options\.meet && !ready && performance\.now\(\) - shownAt > LITE_STAGE_WAIT \* 1000/);
});

test("as the photo lifts the animal is already there, a last step to go, and no bird opens its wings", () => {
    const base = {flies: false, swims: false, style: null, metres: 0.7, height: 0.8, out: 3, asleep: false};
    const idle = {seconds: 3}, walk = {seconds: 1, ground_speed: 1};
    const fox = liteMeeting({...base, clips: {idle, walk}});
    assert.ok(Math.abs(fox.stopAt - LITE_MEETING_LAST) < 1e-9);
    assert.ok(fox.pose(0).left > 0.3 && fox.pose(0).left < 1.5, "in the picture from the first frame");
    assert.equal(fox.pose(fox.stopAt).left, 0);
    const robin = liteMeeting({...base, flies: true, clips: {idle, flap: {seconds: 0.2}, land: {seconds: 0.8}, hop: {seconds: 0.4, ground_speed: 1.5}}});
    for (let t = 0; t < 4; t += 0.1) assert.ok(robin.pose(t).up === 0 && robin.pose(t).plays.every((play) => play.name !== "flap" && play.name !== "land"));
    // No way of going on the ground: it stands there.
    const still = liteMeeting({...base, flies: true, clips: {idle, flap: {seconds: 0.2}, land: {seconds: 0.8}}});
    assert.deepEqual([still.stopAt, still.pose(0).left, still.pose(0).plays[0].name], [0, 0, "idle"]);
});

test("its place's picture fills the screen, its horizon on the line the camera sees it on, and is never stretched", () => {
    for (const [width, whole, line] of [[402, 874, 374], [360, 640, 234], [544, 700, 270], [320, 568, 190]]) {
        const {repeat, offset} = meetCrop({width, whole, line, own: 0.39, shape: 0.46});
        for (const axis of [0, 1]) {
            assert.ok(offset[axis] >= -1e-9 && offset[axis] + repeat[axis] <= 1 + 1e-9, `${width}x${whole}: inside the picture`);
        }
        // (v goes up from the foot: the horizon is 0.39 from the picture's top.)
        assert.ok(Math.abs(offset[1] + (1 - line / whole) * repeat[1] - (1 - 0.39)) < 1e-9, "the horizon");
        assert.ok(Math.abs(width / repeat[0] / (whole / repeat[1]) - 0.46) < 1e-9, "its own shape");
    }
});

test("a picture that is late or does not come is not waited for", async () => {
    assert.equal(await within(new Promise<string>(() => undefined), 20), null);
    assert.equal(await within(Promise.reject(new Error("no")), 1000), null);
    assert.equal(await within(Promise.resolve("here"), 1000), "here");
});
