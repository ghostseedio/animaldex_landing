/**
 * EATING gap C (owner 12-05, lane RIG-FIX: "do all animals show their realistic eating behaviours?"): the jaw chews
 * (`chew.ts`, the shader's JAW_VERTEX in `animal-material.ts`).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CHEW_HZ, CHEW_STYLES, RASP_ON_S, RASP_PERIOD_S, RASP_RADIUS, BOLUS_CHEW_S, BOLUS_PAUSE_S, CUD_ON_S, CUD_PERIOD_S, chewChannel, chewNow, chewSeed, chewStyleOf, chewsCud, cudGain, jawUniform, readChewChannel, type ChewInput} from "@/ark-scene/chew";
import {mouthOf, setMouths} from "@/ark-scene/meal-mouth";
import {speciesLook} from "@/ark-scene/animal-look";

const base: ChewInput = {slug: "domestic-goat", plan: "quadruped", beat: null, doing: null, clip: "idle", asleep: false, meal: null, t: 10, seed: 0};

test("each kind chews in its own style; birds, reptiles and fish do not chew", () => {
    assert.equal(chewStyleOf("domestic-goat", "quadruped"), "grind");
    assert.equal(chewStyleOf("chital", "quadruped"), "grind");
    assert.equal(chewStyleOf("alpaca", "quadruped"), "grind");
    assert.equal(chewStyleOf("white-tailed-deer", "quadruped"), "grind");
    assert.equal(chewStyleOf("domestic-horse", "quadruped"), "ellipse");
    assert.equal(chewStyleOf("plains-zebra", "quadruped"), "ellipse");
    assert.equal(chewStyleOf("eastern-cottontail", "quadruped"), "gnaw");
    assert.equal(chewStyleOf("capybara", "quadruped"), "gnaw");
    assert.equal(chewStyleOf("red-fox", "quadruped"), "shear");
    assert.equal(chewStyleOf("chimpanzee", "primate"), "shear");
    assert.equal(chewStyleOf("house-sparrow", "bird"), null);
    assert.equal(chewStyleOf("green-iguana", "reptile"), null);
    assert.equal(chewStyleOf("goldfish", "fish"), null);
    // (A word inside another is not a match: a "horseshoe crab" is no horse, a "seahorse" chews nothing.)
    assert.equal(chewStyleOf("atlantic-horseshoe-crab", "arthropod"), null);
    assert.equal(chewStyleOf("lined-seahorse", "fish"), null);
    // Not a mammal whatever its name: by its plan, and by its name's end where the plan is not known (12-05: the devil's
    // coach-horse beetle chewed like a horse).
    for (const slug of ["devils-coach-horse-beetle", "eastern-rat-snake", "horse-fly", "deer-tick", "camel-spider", "horse-mackerel", "cow-killer", "killdeer"]) {
        assert.equal(chewStyleOf(slug, null), null, slug);
        assert.equal(chewsCud(slug), false, slug);
    }
    assert.equal(chewStyleOf("devils-coach-horse-beetle", "insect"), null);
    assert.equal(chewStyleOf("eastern-rat-snake", "snake"), null);
    assert.equal(chewStyleOf("mouse-deer", "quadruped"), "grind");
    assert.equal(chewStyleOf("leopard-slug", null), "rasp");
    assert.ok(chewsCud("domestic-goat") && chewsCud("alpaca"));
    assert.ok(!chewsCud("domestic-horse") && !chewsCud("eastern-cottontail"));
});

test("it chews at a meal, at the chew beat, a little as it bites, and never asleep", () => {
    assert.deepEqual(chewNow({...base, meal: "eating"}), {style: "grind", gain: 1});
    assert.deepEqual(chewNow({...base, slug: "red-fox", meal: "scavenging"}), {style: "shear", gain: 1});
    assert.deepEqual(chewNow({...base, beat: "chew", doing: "graze"}), {style: "grind", gain: 1});
    assert.deepEqual(chewNow({...base, beat: "bite", doing: "graze"}), {style: "grind", gain: 0.45});
    assert.equal(chewNow({...base, beat: "bite", doing: "patrol"}), null);
    assert.equal(chewNow({...base, beat: "chew", asleep: true}), null);
    assert.equal(chewNow({...base, slug: "house-sparrow", plan: "bird", beat: "chew"}), null);
    assert.equal(chewNow(base), null);
});

test("a resting ruminant chews its cud in bouts of boluses; a resting horse does not", () => {
    const resting = {...base, doing: "rest", clip: "lie"};
    let on = 0;
    let chewing = 0;
    for (let t = 0; t < CUD_PERIOD_S; t += 0.5) {
        const c = chewNow({...resting, t});
        if (c) {
            on++;
            assert.equal(c.style, "cud");
            assert.ok(c.gain > 0 && c.gain <= 1);
            if (c.gain === 1) chewing++;
        }
    }
    // (About CUD_ON_S of each period, less the swallow pauses between boluses.)
    const share = on / (CUD_PERIOD_S * 2);
    const expected = (CUD_ON_S / CUD_PERIOD_S) * (BOLUS_CHEW_S / (BOLUS_CHEW_S + BOLUS_PAUSE_S));
    assert.ok(Math.abs(share - expected) < 0.03, `${share} vs ${expected}`);
    assert.ok(chewing > 0);
    assert.equal(chewNow({...resting, slug: "domestic-horse"}), null);
    // Eased in and out: it never jumps from still to a full chew.
    for (let t = 0; t < 120; t += 0.05) assert.ok(Math.abs(cudGain(t + 0.05, 0.3) - cudGain(t, 0.3)) <= 0.051, String(t));
    // Its own seed: two goats lying side by side do not chew in step.
    let differ = 0;
    for (let t = 0; t < CUD_PERIOD_S; t += 5) if ((cudGain(t, chewSeed("a")) > 0) !== (cudGain(t, chewSeed("b")) > 0)) differ++;
    assert.ok(differ > 0);
});

test("the channel packs negative and reads back, and never collides with lane L2's body channel (w >= 1) or none (0)", () => {
    for (const style of CHEW_STYLES) {
        for (const gain of [0.01, 0.45, 1]) {
            const w = chewChannel(style, gain);
            assert.ok(w <= -1 && w > -(CHEW_STYLES.length + 1), `${style} ${gain} ${w}`);
            const back = readChewChannel(w)!;
            assert.equal(back.style, style);
            assert.ok(Math.abs(back.gain - gain) < 1e-9);
        }
    }
    assert.equal(chewChannel("grind", 0), 0);
    assert.equal(readChewChannel(0), null);
    assert.equal(readChewChannel(1.5), null);
    assert.ok(chewSeed("x") >= 0 && chewSeed("x") < 1 && chewSeed("x") === chewSeed("x"));
});

test("the jaw on the real data: its joint under and behind the eye, its front at the mouth, the jaw below its line", () => {
    const file = JSON.parse(readFileSync("src/ark-scene/mouths.json", "utf8")) as {species: Record<string, number[]>};
    setMouths(file.species);
    try {
        for (const slug of ["domestic-horse", "domestic-goat", "eastern-cottontail", "chital", "alpaca", "capybara"]) {
            const mouth = mouthOf(slug);
            assert.ok(mouth, slug);
            const eye = speciesLook(slug, null, 0)?.eyes?.left;
            assert.ok(eye && eye[0] < 1e3, slug);
            const {a, b} = jawUniform(mouth!, eye);
            const [pivotY, pivotZ, mouthY, front] = a;
            assert.ok(pivotZ < eye![2], `${slug}: the joint behind the eye`);
            assert.ok(pivotY < eye![1] && pivotY > mouthY, `${slug}: the joint below the eye, above the mouth`);
            assert.ok(front > mouth!.centre[2], `${slug}: the jaw reaches the mouth's front`);
            assert.ok(front - pivotZ > 0.03, `${slug}: a jaw of some length`);
            assert.ok(b[1] > 0.01 && b[1] < 0.3, `${slug}: its half width ${b[1]}`);
            assert.equal(b[3], 1);
        }
        // Without eyes: about the talking model's own hinge.
        const mouth = mouthOf("domestic-goat")!;
        const {a} = jawUniform(mouth, null);
        assert.equal(a[1], mouth.hinge[2]);
    } finally {
        setMouths(null);
    }
});

test("the shader keeps the same rates, reads the chew only from a negative channel, and deforms before the skin", () => {
    const src = readFileSync("src/ark-scene/animal-material.ts", "utf8");
    const jaw = src.slice(src.indexOf("const JAW_VERTEX"), src.indexOf("`;", src.indexOf("const JAW_VERTEX")));
    assert.ok(jaw.includes("arkLook.w <= -1.0"), "the chew only from a negative channel");
    assert.ok(jaw.includes("arkJawX.w > 0.5"), "only on a model with its jaw set");
    const hz = /float chewHz = chewStyle < 0\.5 \? ([\d.]+) : chewStyle < 1\.5 \? ([\d.]+) : chewStyle < 2\.5 \? ([\d.]+) : chewStyle < 3\.5 \? ([\d.]+) : chewStyle < 4\.5 \? ([\d.]+) : ([\d.]+);/.exec(jaw);
    assert.ok(hz, "the rate table");
    assert.deepEqual(hz!.slice(1).map(Number), CHEW_STYLES.map((s) => CHEW_HZ[s]));
    // (Chewing the cud, slower than at its food: Beauchemin 1991.)
    assert.ok(CHEW_HZ.cud < CHEW_HZ.grind);
    // (Mesh space: after the sleep pose is read, before IDLE skins the vertex: `transformed = arkSkin * ...`.)
    const vertex = src.indexOf("${JAW_VERTEX}");
    assert.ok(vertex > src.indexOf("vec4 arkSleep =") && vertex < src.indexOf("${IDLE}", vertex), "before the skin");
    assert.ok(src.slice(src.indexOf("const IDLE"), src.indexOf("`;", src.indexOf("const IDLE"))).includes("arkSkin"));
    assert.ok(/uniform vec4 arkJaw;/.test(src) && /uniform vec4 arkJawX;/.test(src));
});

test("a snail or a slug rasps with its radula in feeding bouts, awake; a seahorse or a snailfish does not", () => {
    for (const slug of ["giant-african-land-snail", "pointed-snail", "asian-tramp-snail", "grovesnail", "leaf-eating-slug", "leopard-slug", "red-slug", "semi-slug", "flamed-tigersnail", "periwinkle"]) {
        assert.equal(chewStyleOf(slug, "invertebrate"), "rasp", slug);
    }
    assert.equal(chewStyleOf("lined-seahorse", "fish"), null);
    assert.equal(chewStyleOf("snailfish", "fish"), null);
    const snail = {...base, slug: "giant-african-land-snail", plan: "invertebrate"};
    let on = 0;
    for (let t = 0; t < RASP_PERIOD_S; t += 0.5) if (chewNow({...snail, t})?.style === "rasp") on++;
    assert.ok(Math.abs(on / (RASP_PERIOD_S * 2) - RASP_ON_S / RASP_PERIOD_S) < 0.03);
    assert.equal(chewNow({...snail, t: 10, seed: 0, asleep: true}), null);
    assert.ok(CHEW_HZ.rasp < 1, "a rasp every few seconds");
    // (The channel: style 5 reads back.)
    assert.equal(readChewChannel(chewChannel("rasp", 0.5))!.style, "rasp");
    // The shader pushes the mouth out for a rasp rather than turning a jaw.
    const src = readFileSync("src/ark-scene/animal-material.ts", "utf8");
    assert.ok(/chewStyle > 4\.5\) \{[\s\S]{0,900}transformed\.z \+= rasp/.test(src));
    // Round the snail's mouth: a ball about its centre (its mouth lies inside the head, under it).
    const file = JSON.parse(readFileSync("src/ark-scene/mouths.json", "utf8")) as {species: Record<string, number[]>};
    setMouths(file.species);
    try {
        const m = mouthOf("giant-african-land-snail")!;
        const {a, b} = jawUniform(m, null, true);
        assert.deepEqual([b[0], a[2], a[1]], [m.centre[0], m.centre[1], m.centre[2]]);
        assert.equal(b[1], RASP_RADIUS);
    } finally {
        setMouths(null);
    }
});
