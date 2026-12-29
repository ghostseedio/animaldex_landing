import assert from "node:assert/strict";
import test from "node:test";
import {guidePhotoSources, packGuidePhotos} from "./guide-list-photos";
import {guideMediaSrc} from "./virtual-wildlife-guides";

const id = (n: number) => `${String(n).padStart(8, "0")}-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const small = (capture: number, author = 1) => guideMediaSrc({
    captureId: id(capture),
    thumb320Bucket: "captures",
    thumb320Path: `${id(author)}/${id(capture)}/derived/${id(capture + 100)}/thumb_320.jpg`
}, "thumb") as string;

test("a guide's photos come back with the addresses they went in with", () => {
    for (const count of [1, 2, 3, 4]) {
        const sources = Array.from({length: count}, (_, n) => small(n + 10));
        const packed = packGuidePhotos(sources);
        assert.equal(typeof packed, "string", "said in ids alone");
        assert.ok(JSON.stringify(packed).length < JSON.stringify(sources).length * 0.6);
        assert.deepEqual(guidePhotoSources(packed), sources);
    }
    assert.deepEqual(guidePhotoSources(packGuidePhotos([])), []);
});

test("photos kept anywhere else keep their whole address", () => {
    const elsewhere = [
        guideMediaSrc({imageUrl: "https://example.com/banner.jpg"}, "thumb"),
        guideMediaSrc({captureId: id(3), kind: "photo", bucket: "captures", path: `${id(1)}/${id(3)}.jpg`}, "thumb"),
        guideMediaSrc({captureId: id(4), thumb320Bucket: "other", thumb320Path: `${id(1)}/${id(4)}/derived/${id(5)}/thumb_320.jpg`}, "thumb"),
        guideMediaSrc({captureId: id(4), thumb320Bucket: "captures", thumb320Path: `${id(1)}/${id(9)}/derived/${id(5)}/thumb_320.jpg`}, "thumb"),
        guideMediaSrc({captureId: id(6)}, "thumb")
    ] as string[];
    for (const odd of elsewhere) {
        for (const sources of [[odd], [small(10), odd], [odd, small(10)]]) assert.deepEqual(guidePhotoSources(packGuidePhotos(sources)), sources);
    }
    const twoAuthors = [small(10, 1), small(11, 2)];
    assert.deepEqual(guidePhotoSources(packGuidePhotos(twoAuthors)), twoAuthors);
});
