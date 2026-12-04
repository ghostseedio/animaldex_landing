/**
 * PLAY (owner 2026-12-04 "ok do it", coordinator 70; lane ARK-FOOD; docs/ark/play.md). Only kinds that play
 * (`play.json`, from scripts/ark-play-profiles.mts: cited family priors refined by each kind's stored text), in safe
 * moments only (fed, no predator near, no weather to shelter from, awake: `behaviour-recipes.ts` playSafe), the same for
 * every viewer (pairs from ids and homes, windows from the shared clock: the pair machinery).
 *
 * Pairs (two of a kind near each other; `wireRecipes`' play pass): close in, play-fight, break apart, close in again; the
 * invite and the role swap are one side's holds while the other faces it (Bekoff 1995: play bows start bouts and come
 * again after a break, and the roles reverse; the partner rolls belly-up, handicapping itself: West 1974, Bekoff 1974).
 * Never a strike: the play blocks are the contest bodies in a play tone.
 * Stays: a young hoofed animal's frisk (locomotor play: Byers 1984), an otter's slide down a bank into the water
 * (Beckel 1991).
 */
import type {Template} from "@/ark-scene/recipe-templates";

const T = (t: Template) => t;

export const PLAY_TEMPLATES: Template[] = [
    // A canid's bout: a play bow, a rush in, a tussle, a break; then the other bows (the roles swap).
    T({
        id: "play_bout~bow",
        label: "play-bows, then play-fights and chases another",
        kind: "pair",
        goal: "here",
        replaces: [],
        doing: "play",
        sex: "any",
        steps: [
            {b: "walk", to: "meet_far", face: "other"},
            {b: "play_bow", s: [1.2, 2.2], face: "other", role: "a"},
            {b: "run", to: "meet", face: "other", fast: true},
            {b: "play_fight", s: [3, 6], face: "other"},
            {b: "roll", s: [1.2, 2.2], face: "other", role: "b"},
            {b: "run", to: "meet_far", fast: true},
            {b: "play_bow", s: [1, 2], face: "other", role: "b"},
            {b: "run", to: "meet", face: "other", fast: true},
            {b: "play_fight", s: [2, 5], face: "other"}
        ],
        loop: 4,
        tail: [{b: "walk", to: "anchor"}]
    }),
    // A cat's bout: a pounce in, a tumble, a break.
    T({
        id: "play_bout~pounce",
        label: "pounces on another in play and tumbles with it",
        kind: "pair",
        goal: "here",
        replaces: [],
        doing: "play",
        sex: "any",
        steps: [
            {b: "walk", to: "meet_far", face: "other"},
            {b: "leap", to: "meet", face: "other"},
            {b: "play_fight", s: [3, 6], face: "other"},
            {b: "roll", s: [1.2, 2.2], face: "other", role: "b"},
            {b: "run", to: "meet_far", fast: true},
            {b: "scan", s: [1, 2], face: "other"}
        ],
        loop: 1,
        tail: [{b: "walk", to: "anchor"}]
    }),
    // Wrestling and chasing (bears, mustelids, primates, hyenas, mongooses, young elephants, foals, piglets, rats, parrots, corvids).
    T({
        id: "play_bout",
        label: "play-fights and chases another",
        kind: "pair",
        goal: "here",
        replaces: [],
        doing: "play",
        sex: "any",
        steps: [
            {b: "walk", to: "meet_far", face: "other"},
            {b: "run", to: "meet", face: "other", fast: true},
            {b: "play_fight", s: [3, 6], face: "other"},
            {b: "roll", s: [1.2, 2.2], face: "other", role: "b"},
            {b: "run", to: "meet_far", fast: true},
            {b: "scan", s: [0.8, 1.6], face: "other"}
        ],
        loop: 1,
        tail: [{b: "walk", to: "anchor"}]
    }),
    // Young kangaroos and wallabies spar standing.
    T({
        id: "play_box",
        label: "spars standing with another in play",
        kind: "pair",
        goal: "here",
        replaces: [],
        doing: "play",
        sex: "any",
        steps: [
            {b: "walk", to: "meet_far", face: "other"},
            {b: "walk", to: "meet", face: "other"},
            {b: "play_box", s: [2, 4], face: "other"},
            {b: "run", to: "meet_far", fast: true},
            {b: "walk", to: "meet", face: "other"}
        ],
        loop: 2,
        tail: [{b: "walk", to: "anchor"}]
    }),
    // A young hoofed animal's frisk: bursts of running with leaps and twists (Byers 1984), then it stops and looks about.
    T({
        id: "play_frisk",
        label: "frisks: runs, leaps and twists in play",
        kind: "stay",
        goal: "ground",
        replaces: ["wander", "rest", "watch", "play"],
        doing: "play",
        young: true,
        often: 0.5,
        airTurns: true,
        steps: [
            {b: "run", to: "ground", near: "here", r: 8, fast: true},
            {b: "leap", to: "ground", near: "here", r: 2.5},
            {b: "run", to: "ground", near: "here", r: 8, fast: true},
            {b: "leap", to: "ground", near: "here", r: 2.5},
            {b: "scan", s: [1.5, 3]}
        ],
        tail: [{b: "walk", to: "anchor"}]
    }),
    // An otter's slide: down the bank on its belly into the water, a swim, out, and again (Beckel 1991).
    T({
        id: "play_slide",
        label: "slides down the bank into the water, again and again",
        kind: "stay",
        goal: "edge",
        replaces: ["wander", "rest", "swim", "play"],
        doing: "play",
        often: 0.5,
        steps: [
            {b: "slide_in", to: "water"},
            {b: "swim", to: "water", near: "here", r: 2},
            {b: "haul_out", to: "edge"}
        ],
        loop: 0,
        tail: [{b: "walk", to: "anchor"}]
    })
];

/** The play recipes a kind's forms give it (its `play.json` row): one pair bout, and its stays. */
export function playRecipesFor(forms: readonly string[]): {pair: string | null; stays: string[]} {
    const has = (f: string) => forms.includes(f);
    const pair = has("bow") ? "play_bout~bow" : has("pounce") ? "play_bout~pounce" : has("box") ? "play_box" : has("wrestle") || has("chase") ? "play_bout" : null;
    const stays = [...(has("frisk") ? ["play_frisk"] : []), ...(has("slide") ? ["play_slide"] : [])];
    return {pair, stays};
}
