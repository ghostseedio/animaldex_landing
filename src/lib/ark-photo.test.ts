import assert from "node:assert/strict";
import test from "node:test";
import {UniformsUtils} from "three";
import {ARK_PHOTO, PHOTO_FILTERS, PHOTO_NO_MARK_PRO, photoFilter, setPhotoLook} from "@/ark-scene/photo-filters";
import {PHOTO_ASPECTS, PHOTO_MARK, captionBox, fovForLens, frameIn, lensForFov, markBox} from "@/ark-scene/photo-mode";
import {PhotoShader, blurAt} from "@/ark-scene/photo-post";
import {canShareFile, shareFileName} from "@/ark-scene/share-image";
import {photoPro, setPhotoProGate} from "@/ark-scene/photo-pro";

// Lane LOOK brief 2 (coordinator 70, 2026-12-04): photo mode.

test("the filters: Natural, Golden, B&W and Vivid free; Film, Misty and Night vision Pro; the mark's removal Pro", () => {
    const free = PHOTO_FILTERS.filter((f) => !f.pro).map((f) => f.id);
    const pro = PHOTO_FILTERS.filter((f) => f.pro).map((f) => f.id);
    assert.deepEqual(free, ["natural", "golden", "bw", "vivid"]);
    assert.deepEqual(pro, ["film", "misty", "night"]);
    assert.equal(PHOTO_NO_MARK_PRO, true);
    assert.equal(photoFilter("nope").id, "natural");
});

test("Natural leaves the picture as it is; the uniform is shared with the photo pass", () => {
    setPhotoLook(photoFilter("natural"));
    // balance 1, saturation 1, no mono, contrast 1, no lift, no grain, no vignette, gain 1.
    assert.deepEqual(Array.from(ARK_PHOTO.value.slice(0, 4)), [1, 1, 1, 1]);
    assert.equal(ARK_PHOTO.value[7], 0);
    assert.deepEqual(Array.from(ARK_PHOTO.value.slice(8, 13)), [1, 0, 0, 0, 1]);
    assert.equal(UniformsUtils.clone(PhotoShader.uniforms).arkPhoto.value, ARK_PHOTO.value);
    // Night vision is green and brighter; exposure adds stops.
    setPhotoLook(photoFilter("night"));
    assert.ok(ARK_PHOTO.value[5] > ARK_PHOTO.value[4] && ARK_PHOTO.value[7] === 1 && ARK_PHOTO.value[12] > 1.5);
    setPhotoLook(photoFilter("natural"), -1);
    assert.ok(ARK_PHOTO.value[12] < 1);
    setPhotoLook(photoFilter("natural"));
});

test("the lens: 16-200 mm full-frame, and back again; the scene's 38° is about a 35 mm", () => {
    assert.ok(Math.abs(fovForLens(50) - 26.99) < 0.05);
    assert.ok(Math.abs(lensForFov(fovForLens(85)) - 85) < 1e-6);
    assert.ok(Math.abs(lensForFov(38) - 34.9) < 0.2);
    assert.ok(fovForLens(16) > 70 && fovForLens(200) < 7);
});

test("the frames: 9:16, 4:5, 1:1, 16:9 and the screen, each the largest box of its shape in the middle", () => {
    assert.deepEqual(PHOTO_ASPECTS.map((a) => a.id), ["screen", "9:16", "4:5", "1:1", "16:9"]);
    assert.deepEqual(frameIn(1440, 900, null), {x: 0, y: 0, width: 1440, height: 900});
    const story = frameIn(1440, 900, 9 / 16);
    assert.equal(story.height, 900);
    assert.ok(Math.abs(story.width - 506.25) < 1e-9 && Math.abs(story.x - 466.875) < 1e-9);
    const wide = frameIn(390, 844, 16 / 9);
    assert.equal(wide.width, 390);
    assert.ok(Math.abs(wide.y - (844 - 390 / (16 / 9)) / 2) < 1e-9);
});

test("the mark sits bottom right, about a quarter of the width, inside the picture; the caption clear of it", () => {
    for (const [w, h] of [[1080, 1920], [1440, 1800], [1920, 1080], [2000, 2000]]) {
        const mark = markBox(w, h, 4.2);
        assert.ok(mark.x > w / 2 && mark.y > h / 2, `bottom right at ${w}x${h}`);
        assert.ok(mark.x + mark.width <= w && mark.y + mark.height <= h);
        assert.ok(mark.width <= w * PHOTO_MARK.widthShare + 1e-9);
        const caption = captionBox(w, h);
        assert.ok(caption.x + caption.maxWidth < mark.x, "the caption stops before the mark");
    }
});

test("depth of field: sharp at the focus, the far land blurred most, nothing without aperture", () => {
    const focus = {distance: 8, aperture: 1};
    assert.equal(blurAt(8, focus), 0);
    assert.equal(blurAt(8.2, focus), 0, "a whole animal is in focus");
    assert.ok(blurAt(40, focus) > 0.9);
    assert.ok(blurAt(3, focus) > 0.9, "a thing well in front blurs too");
    assert.equal(blurAt(40, {distance: 8, aperture: 0}), 0);
});

test("share: a file name made safe; no share sheet without one that takes files", () => {
    assert.equal(shareFileName("Plains Zebra photo", "png"), "plains-zebra-photo.png");
    assert.equal(shareFileName("  ", ".png"), "animaldex-ark.png");
    assert.ok(shareFileName("x".repeat(200), "png").length <= 64);
    const file = {name: "a.png", type: "image/png"} as unknown as File;
    assert.equal(canShareFile(null, file), false);
    assert.equal(canShareFile({share: async () => undefined}, file), false);
    assert.equal(canShareFile({share: async () => undefined, canShare: () => true}, file), true);
    assert.equal(canShareFile({share: async () => undefined, canShare: () => { throw new Error("no"); }}, file), false);
});

test("Pro is unknown (locked) until GROWTH's gate is handed in", () => {
    assert.equal(photoPro.isPro(), false);
    let offered: string | null = null;
    setPhotoProGate({isPro: () => true, onChange: () => () => undefined, offer: (reason) => (offered = reason)});
    assert.equal(photoPro.isPro(), true);
    photoPro.offer("photo_filter");
    assert.equal(offered, "photo_filter");
    setPhotoProGate({isPro: () => null, onChange: () => () => undefined, offer: () => undefined});
});

test("share-image: the app is told with prefer, and a bridge that takes it means no browser download", async () => {
    const {shareImageMessage, tellApp} = await import("@/ark-scene/share-image");
    const input = {file: new File([new Uint8Array([1, 2])], "zebra.png", {type: "image/png"}), title: "Plains Zebra", text: "Seen on the Ark", url: "https://animaldex.app/ark"};
    assert.deepEqual(shareImageMessage(input, "data:image/png;base64,AQI=", "download"), {
        type: "ark:share-image", name: "zebra.png", mime: "image/png", dataUrl: "data:image/png;base64,AQI=", title: "Plains Zebra", text: "Seen on the Ark", url: "https://animaldex.app/ark", prefer: "download",
    });
    const ios: unknown[] = [];
    assert.equal(tellApp({webkit: {messageHandlers: {ark: {postMessage: (m) => ios.push(m)}}}}, input, "data:,", "share"), true);
    assert.equal((ios[0] as {prefer: string}).prefer, "share");
    const android: string[] = [];
    assert.equal(tellApp({AndroidArk: {postMessage: (t) => android.push(t)}}, input, "data:,", "download"), true);
    assert.equal(JSON.parse(android[0]).prefer, "download");
    assert.equal(tellApp({AndroidArk: {postMessage: () => { throw new Error("gone"); }}}, input, "data:,", "share"), false);
    assert.equal(tellApp({}, input, "data:,", "share"), false);
});
