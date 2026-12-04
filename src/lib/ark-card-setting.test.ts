/**
 * Owner 12-04 ("pull the 'wild / zoo / domestic etc.' chip onto the card information"): the Ark card shows the capture's
 * setting chip on an animal's own photo only (`ark-capture-photo.ts` ArkPhotoSetting, the photo route's), as the capture
 * card draws it (Wild in colour, a pet in a Wild scene "Free-ranging"), and "Born on the Ark" for one born aboard.
 */
import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkCardSetting from "@/app/[locale]/(composited)/ark/ark-card-setting";
import {decodeArkCapturePhoto, decodeArkPhotoSetting} from "./ark-capture-photo";
import type {ArkWords} from "./ark-words";
import en from "@/data/locales/en.json";

(globalThis as {React?: typeof React}).React = React;

const id = "5a5a5a5a-0000-4000-8000-000000000002";
const sizes = {thumb: {width: 640, height: 480, path: `/api/ark/photo/${id}/thumb`}, large: {width: 1200, height: 900, path: `/api/ark/photo/${id}/large`}};
const words = (en as unknown as {ark: ArkWords}).ark.life;

test("the setting decodes from the capture row's words, on the animal's own photo only", () => {
    assert.deepEqual(decodeArkPhotoSetting({tag: "Wild", context: "pet"}), {tag: "wild", context: "pet"});
    assert.deepEqual(decodeArkPhotoSetting({tag: "zoo", context: null}), {tag: "zoo", context: null});
    assert.equal(decodeArkPhotoSetting({tag: "Unknown"}), null);
    assert.equal(decodeArkPhotoSetting(null), null);
    const own = decodeArkCapturePhoto({animal_id: id, ...sizes, setting: {tag: "Farm", context: "livestock"}}, id);
    assert.deepEqual(own?.setting, {tag: "farm", context: "livestock"});
    // An ancestor's photo is not this animal's capture: no setting.
    const parent = decodeArkCapturePhoto({animal_id: id, ...sizes, relation: "parent", generation: 1, brought_by: {display_name: "Ada", handle: "ada", avatar_url: null}, setting: {tag: "Wild"}}, id);
    assert.ok(parent);
    assert.equal(parent!.setting, undefined);
    // Without one, the photo decodes as before (no key).
    assert.equal("setting" in decodeArkCapturePhoto({animal_id: id, ...sizes}, id)!, false);
});

test("the chip reads as the capture card's: Wild in colour, Free-ranging, Zoo; Born on the Ark for the born", () => {
    const html = (props: Parameters<typeof ArkCardSetting>[0]) => renderToStaticMarkup(createElement(ArkCardSetting, props));
    const wild = html({setting: {tag: "wild", context: null}, born: false, words});
    assert.match(wild, /data-setting="wild"/);
    assert.match(wild, />Wild</);
    assert.match(wild, /color:#A7F432/);
    const ranging = html({setting: {tag: "wild", context: "pet"}, born: false, words});
    assert.match(ranging, /data-setting="free_ranging"/);
    assert.match(ranging, />Free-ranging</);
    assert.doesNotMatch(ranging, /A7F432/);
    assert.match(html({setting: {tag: "zoo", context: null}, born: false, words}), />Zoo</);
    assert.match(html({setting: null, born: true, words}), />Born on the Ark</);
    assert.equal(html({setting: null, born: false, words}), "");
});
