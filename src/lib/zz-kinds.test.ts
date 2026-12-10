import "@/lib/ark-world-v3-first";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
test("k", () => {
    for (const s of ["red-deer", "domestic-horse", "horse", "domestic-cow", "cow", "moose", "eurasian-elk", "white-tailed-deer", "grey-wolf", "gray-wolf", "brown-bear", "lion", "tiger", "giraffe", "african-elephant", "domestic-goat"]) {
        const a = abilitiesOf(s);
        console.log(s, "D", a.D.toFixed(2), "h", a.height.toFixed(2), "paddles", a.paddles, "wade", a.wadeDepth.toFixed(2), "walk", a.walk.toFixed(2));
    }
});
