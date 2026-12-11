import assert from "node:assert/strict";
import test from "node:test";
import {ABOUT_ARK_MOMENT_IDS, aboutClipFromRow, aboutClipTitle, aboutClipsInOrder, type AboutArkClipRow} from "@/lib/about-ark-clips";

const BASE = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/ark-moment-clips/2026-12-11";
const names = new Map([["s1", "American Flamingo"], ["s2", "Red-bellied Woodpecker"]]);
const row = (over: Partial<AboutArkClipRow> = {}): AboutArkClipRow => ({
    id: "m1",
    kind: "first_aboard",
    video_url: `${BASE}/m1-abc.mp4`,
    poster_url: `${BASE}/m1-abc.jpg`,
    facts: {},
    species_profile_id: "s1",
    ...over
});
const WORDS = {firstAboard: "The first {species} came aboard the Ark", firstYoungHatched: "First {species} young hatched on the Ark", firstYoungBorn: "First {species} young born on the Ark", newGeneration: "Generation {generation} is born on the Ark"};

test("a public clip with its poster and a named species becomes a clip", () => {
    const clip = aboutClipFromRow(row(), names);
    assert.deepEqual(clip, {id: "m1", kind: "first_aboard", species: "American Flamingo", videoUrl: `${BASE}/m1-abc.mp4`, posterUrl: `${BASE}/m1-abc.jpg`, count: null, fromEgg: false});
    assert.equal(aboutClipTitle(clip!, WORDS), "The first American Flamingo came aboard the Ark");
});

test("no poster, a file outside the public clips bucket, or no species name: left out", () => {
    assert.equal(aboutClipFromRow(row({poster_url: null}), names), null);
    assert.equal(aboutClipFromRow(row({video_url: "https://x.supabase.co/storage/v1/object/sign/species-explainer-clips/a.mp4"}), names), null);
    assert.equal(aboutClipFromRow(row({video_url: "https://evil.example/ark-moment-clips/a.mp4"}), names), null);
    assert.equal(aboutClipFromRow(row({species_profile_id: "unknown"}), names), null);
});

test("first young says born or hatched from the moment's own facts", () => {
    const born = aboutClipFromRow(row({kind: "first_young", species_profile_id: "s2", facts: {young: 4, from_egg: false}}), names)!;
    assert.equal(born.count, 4);
    assert.equal(aboutClipTitle(born, WORDS), "First Red-bellied Woodpecker young born on the Ark");
    const hatched = aboutClipFromRow(row({kind: "first_young", species_profile_id: "s2", facts: {young: 2, from_egg: true}}), names)!;
    assert.equal(aboutClipTitle(hatched, WORDS), "First Red-bellied Woodpecker young hatched on the Ark");
});

test("a kind the page does not show has no title", () => {
    assert.equal(aboutClipTitle(aboutClipFromRow(row({kind: "extinction"}), names)!, WORDS), null);
});

test("clips keep the page's order and drop missing moments", () => {
    const rows = [row({id: "b"}), row({id: "a"})];
    assert.deepEqual(aboutClipsInOrder(["a", "missing", "b"], rows, names).map((clip) => clip.id), ["a", "b"]);
    assert.equal(new Set(ABOUT_ARK_MOMENT_IDS).size, ABOUT_ARK_MOMENT_IDS.length);
});
