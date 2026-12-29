import assert from "node:assert/strict";
import {test} from "node:test";
import {countdownFits} from "@/app/[locale]/(composited)/_components/page-video/page-video-copy";
import type {TimelineEntry} from "@/lib/content-video/plan";

const film = (...overlays: string[]): TimelineEntry[] => overlays.map((overlay, index) => ({start: index * 5, duration: 5, narration: "", overlay, kind: "scene"}));
const order = ["Crocodile", "Hippopotamus", "African Elephant", "Lion", "Galápagos Tortoise", "Asian Small-clawed Otter"];

test("a countdown stands on its list only while every place still has the animal the film names", () => {
    assert.ok(countdownFits(film("IT'S ALREADY WATCHING YOU", "#4 LION", "#3 ELEPHANT", "#2 HIPPOPOTAMUS", "#1 CROCODILE", "FULL TOP 10 ON ANIMALDEX"), order));
    assert.ok(countdownFits(film("#6 ASIAN SMALL-CLAWED OTTER", "#5 GALAPAGOS TORTOISE"), order));

    // The list was put in a new order after the film was made.
    assert.ok(!countdownFits(film("#5 BLACK MAMBA", "#1 CROCODILE"), order));
    assert.ok(!countdownFits(film("#1 HIPPOPOTAMUS"), order));
    // A place the list does not have.
    assert.ok(!countdownFits(film("#9 LION"), order));
});

test("a film that counts nothing down fits every list", () => {
    assert.ok(countdownFits(film("THREE TIMES THE CHEETAH", ""), order));
    assert.ok(countdownFits([], order));
});
