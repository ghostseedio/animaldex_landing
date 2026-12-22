/** ARK-CLIPS (owner 2026-12-19): the live film's honest choices (`scripts/ark-snaps/film.mjs`). */
import assert from "node:assert/strict";
import {test} from "node:test";
import {filmLight, filmPlaceRung, filmSeenWell, FILM_HEIGHT, FILM_MAX_BYTES, FILM_SECONDS, FILM_WIDTH} from "../../scripts/ark-snaps/film.mjs";

test("a live film is the stills' 4:5, a few seconds, at most 2 MB", () => {
    assert.equal(FILM_WIDTH / FILM_HEIGHT, 4 / 5);
    assert.ok(FILM_SECONDS >= 5 && FILM_SECONDS <= 8);
    assert.equal(FILM_MAX_BYTES, 2 * 1024 * 1024);
});

test("hidden: its place by the real reason (its den, the water over it, else its spot)", () => {
    assert.equal(filmPlaceRung({below: true, under: 0}), "den");
    assert.equal(filmPlaceRung({below: false, under: 0.6}), "water");
    assert.equal(filmPlaceRung({below: false, under: 0.05}), "spot");
    assert.equal(filmPlaceRung(null), "spot");
});

test("a followed film is kept only when it was seen for most of it", () => {
    assert.equal(filmSeenWell({frames: 180, seen: 170, looked: 30, clear: 28}).ok, true);
    assert.equal(filmSeenWell({frames: 180, seen: 90, looked: 30, clear: 28}).ok, false);
    assert.equal(filmSeenWell({frames: 180, seen: 170, looked: 30, clear: 15}).ok, false);
    assert.equal(filmSeenWell({frames: 180, seen: 170, looked: 0, clear: 0}).ok, true);
    assert.equal(filmSeenWell({frames: 0, seen: 0, looked: 0, clear: 0}).ok, false);
});

test("a place film's light words", () => {
    assert.equal(filmLight(0.9), "night");
    assert.equal(filmLight(0.4), "dusk");
    assert.equal(filmLight(0), "day");
});
