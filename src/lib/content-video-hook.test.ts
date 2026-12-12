import assert from "node:assert/strict";
import test from "node:test";
import {
    applyHookWinner,
    captionAccent,
    checkHookCandidate,
    estimateSpokenSeconds,
    HOOK_BRAINSTORM_PROMPT,
    HOOK_JUDGE_PROMPT,
    HOOK_PLAN_VERSION,
    hookFormat,
    maxHookZoom,
    preferFootage,
    rankCandidates,
    summariseScore,
    uniquenessProblems,
    wordJaccard,
    type HookCandidate,
    type HookScore,
    type HookSource,
    type JudgeScore,
    type RecentHook
} from "./content-video/hook";
import {HOOK_MIN_CAP_HEIGHT, hookTextInSafeArea, hookTextLayout} from "./content-video/hook-text";
import {buildAss, buildTimeline, MAX_AI_CLIPS, type PlanScene, type VideoPlan} from "./content-video/plan";
import {hookCameraFilters, soundEffectsFor} from "./content-video/render";
import {HOOK_PRINCIPLES} from "./hooks/principles";

const photo: HookSource = {id: "photo-2", kind: "photo", desc: "falcon in a stoop", image: 2, seconds: 0, width: 2400, height: 1600};
const clip: HookSource = {id: "footage-abc", kind: "footage", desc: "piranha", footage: {id: "abc", path: "footage/abc.mp4", seconds: 8}, seconds: 8, width: 1080, height: 1920};
const sources = new Map([photo, clip].map((source) => [source.id, source]));

function candidate(patch: Partial<HookCandidate> = {}): HookCandidate {
    return {
        idea: "The falcon folds its wings and drops at the lens",
        subject: "Peregrine falcon",
        source_id: "photo-2",
        start_s: 0,
        focus_x: 0.5,
        focus_y: 0.4,
        zoom: 1.6,
        framing: "close-up",
        motion: "crash-zoom",
        hold_s: 3,
        impact_s: 1.4,
        caption: "Faster than a *race* car",
        caption_device: "claim",
        spoken: "Watch it drop.",
        sound: "impact+whoosh",
        claim: "A stooping peregrine passes 320 km/h",
        claim_basis: "page: 'clocked at over 320 km/h in a dive'",
        payoff: "scene 2 shows the dive speed",
        opening_prompt: "The falcon tucks its wings and plunges toward the camera, wind ripping its feathers.",
        bridge: "",
        ...patch
    };
}

const context = (rows: RecentHook[] = [], extra: Partial<Parameters<typeof checkHookCandidate>[1]> = {}) => ({sources, rows, ...extra});

test("a well-formed candidate survives the prefilter", () => {
    assert.deepEqual(checkHookCandidate(candidate(), context()), []);
});

test("the prefilter holds the word limits: ≤ 6 caption words, one accent word, ≤ 4 spoken words under 1.5 s", () => {
    assert.match(checkHookCandidate(candidate({caption: "This bird is *faster* than your car is"}), context()).join(), /caption 8 words/);
    assert.match(checkHookCandidate(candidate({caption: "Faster than a race car"}), context()).join(), /accent/);
    assert.match(checkHookCandidate(candidate({caption: "*Faster* than a *race* car"}), context()).join(), /accent/);
    assert.match(checkHookCandidate(candidate({caption: "Faster than *a race* car"}), context()).join(), /accent/);
    assert.match(checkHookCandidate(candidate({spoken: "Okay watch this bird drop"}), context()).join(), /spoken 5 words/);
    assert.match(checkHookCandidate(candidate({spoken: ""}), context()).join(), /spoken 0 words/);
    assert.match(checkHookCandidate(candidate({spoken: "Incomprehensibly extraordinarily unbelievable acceleration"}), context()).join(), /over 1\.5 s/);
    assert.ok(estimateSpokenSeconds("Watch it drop.") < 1.5);
    assert.equal(captionAccent("Smarter than *your* dog?"), "your");
});

test("the prefilter checks the source, the shot length and the punch-in", () => {
    assert.deepEqual(checkHookCandidate(candidate({source_id: "photo-9"}), context()), ["unknown source photo-9"]);
    assert.match(checkHookCandidate(candidate({hold_s: 7}), context()).join(), /hold 7/);
    assert.match(checkHookCandidate(candidate({zoom: 3}), context()).join(), /zoom 3/);
    assert.match(checkHookCandidate(candidate({source_id: "footage-abc", start_s: 7.5, opening_prompt: ""}), context()).join(), /outside the clip/);
    assert.deepEqual(checkHookCandidate(candidate({source_id: "footage-abc", start_s: 2, zoom: 1.4, opening_prompt: ""}), context()), []);
    assert.match(checkHookCandidate(candidate({opening_prompt: ""}), context()).join(), /without an opening prompt/);
    assert.match(checkHookCandidate(candidate({claim_basis: " "}), context()).join(), /claim without a basis/);
    // A small photo turns soft past its own resolution.
    assert.equal(maxHookZoom({kind: "photo", width: 800, height: 600}), 1);
    assert.equal(maxHookZoom({kind: "photo", width: 4000, height: 3000}), 2.2);
    assert.equal(maxHookZoom(clip), 1.6);
});

test("a quiz format never names its answer in the hook", () => {
    assert.match(checkHookCandidate(candidate({caption: "This is *Pikachu* for real"}), context([], {forbidden: ["Pikachu"]})).join(), /names "Pikachu"/);
});

test("uniqueness: the same framing+motion+device triple within 14 days is a repeat", () => {
    const rows: RecentHook[] = [{videoId: "11111111-aaaa", day: "2026-12-10", caption: "Nothing alike here", framing: "close-up", motion: "crash-zoom", captionDevice: "claim", idea: "a snake yawns"}];
    assert.match(uniquenessProblems(candidate(), rows).join(), /same framing\+motion\+device as 11111111/);
    assert.deepEqual(uniquenessProblems(candidate({motion: "whip"}), rows), []);
    // A re-made video replaces its own hook.
    assert.deepEqual(uniquenessProblems(candidate(), rows, "11111111-aaaa"), []);
});

test("uniqueness: a caption sharing half its words with a recent one is a repeat", () => {
    assert.ok(wordJaccard("Faster than a *race* car", "faster than any race car") >= 0.5);
    const rows: RecentHook[] = [{videoId: "22222222-bbbb", day: "2026-12-01", caption: "FASTER THAN ANY RACE CAR"}];
    assert.match(uniquenessProblems(candidate(), rows).join(), /caption too close/);
    assert.deepEqual(uniquenessProblems(candidate({caption: "Gravity is its *engine*"}), rows), []);
    // Old videos only have a caption: the triple test never fires on them.
    assert.deepEqual(uniquenessProblems(candidate({caption: "Gravity is its *engine*"}), [{videoId: "x", day: "d", caption: "THE LONELY OWL"}]), []);
    assert.match(checkHookCandidate(candidate(), context(rows)).join(), /caption too close/);
});

test("the judge's scores rank gates first, then a pass, then the average", () => {
    const score = (patch: Partial<JudgeScore>): JudgeScore => ({idx: 0, s1_frame1: 8, s2_motion: 8, s3_extreme: 8, s4_hyperreal: 8, s5_provocation: 8, s6_sound: 8, s7_text: 8, s8_unique: 8, g3_true: true, g4_payoff: true, surface_ok: true, note: "", ...patch});
    const high = summariseScore(score({}));
    assert.equal(high.avg, 8);
    assert.equal(high.pass, true);
    const untrue = summariseScore(score({s1_frame1: 10, s3_extreme: 10, g3_true: false}));
    assert.equal(untrue.gates, false);
    const weak = summariseScore(score({s5_provocation: 3}));
    assert.equal(weak.pass, false);
    const ranked = rankCandidates([{id: "untrue", score: untrue}, {id: "none", score: null}, {id: "weak", score: weak}, {id: "high", score: high}]);
    assert.deepEqual(ranked.map((entry) => entry.id), ["high", "weak", "untrue", "none"]);
});

test("both model prompts carry the principles verbatim, and the judge carries the rubric", () => {
    assert.ok(HOOK_BRAINSTORM_PROMPT.startsWith(HOOK_PRINCIPLES));
    assert.ok(HOOK_JUDGE_PROMPT.startsWith(HOOK_PRINCIPLES));
    assert.match(HOOK_JUDGE_PROMPT, /S8 Unique/);
    // The piranha proof (12-12): a dare plus a bridge "I think they're wrong" read as "putting a hand in is fine". The judge gates the pair.
    assert.match(HOOK_JUDGE_PROMPT, /next_line/);
    assert.match(HOOK_BRAINSTORM_PROMPT, /never answer a dare/);
    assert.notEqual(HOOK_BRAINSTORM_PROMPT, HOOK_JUDGE_PROMPT);
});

const share = {youtube: {title: "t", description: "d"}, tiktok: {caption: "t"}, instagram: {caption: "i"}, facebook: {caption: "f"}, x: {text: "x"}};
const scene = (patch: Partial<PlanScene> = {}): PlanScene => ({narration: "This falcon is the fastest animal alive.", overlay: "", visual: "image", image: 1, focusX: 0.5, motionPrompt: "", ...patch});
const basePlan = (scenes: PlanScene[], patch: Partial<VideoPlan> = {}): VideoPlan => ({format: "editorial", title: "t", hookText: "FASTEST ANIMAL", scenes, ctaNarration: "Follow.", ctaText: "Follow", musicMood: "curious", share, ...patch});
const meta = {candidates: 14, survivors: 9, dropped: [{caption: "x", problems: ["caption 8 words"]}], usd: 0.21, at: "2026-12-12T02:00:00.000Z"};

test("the winner opens the video: prepended, indices shifted, hook fields stored on plan.hook", () => {
    const plan = basePlan([scene({visual: "ai_clip", motionPrompt: "m"}), scene({reuseClip: 0}), scene()], {hud: {left: "A", right: "B", winner: "left", fightScenes: [1, 2]}});
    const score = summariseScore({idx: 0, s1_frame1: 9, s2_motion: 8, s3_extreme: 8, s4_hyperreal: 8, s5_provocation: 8, s6_sound: 7, s7_text: 9, s8_unique: 9, g3_true: true, g4_payoff: true, surface_ok: true, note: "n"});
    const hooked = applyHookWinner(plan, candidate({bridge: "Nothing alive moves faster, and it does it by falling."}), photo, score, meta);
    assert.equal(hooked.scenes.length, 4);
    assert.equal(hooked.hookText, "Faster than a race car");
    const [opening, first, second] = hooked.scenes;
    assert.equal(opening.visual, "ai_clip");
    assert.equal(opening.image, 2);
    assert.equal(opening.narration, "Watch it drop.");
    assert.equal(opening.minSeconds, 3);
    assert.deepEqual(opening.hook, {source: "photo", motion: "crash-zoom", from: 0, focusX: 0.5, focusY: 0.4, zoom: 1.6, impactAt: 1.4, sound: "impact+whoosh"});
    assert.equal(first.narration, "Nothing alive moves faster, and it does it by falling.");
    assert.equal(second.reuseClip, 1);
    assert.deepEqual(hooked.hud?.fightScenes, [2, 3]);
    assert.equal(hooked.hook?.version, HOOK_PLAN_VERSION);
    assert.equal(hooked.hook?.caption, "Faster than a *race* car");
    assert.equal(hooked.hook?.accent, "race");
    assert.equal(hooked.hook?.framing, "close-up");
    assert.equal(hooked.hook?.caption_device, "claim");
    assert.equal(hooked.hook?.survivors, 9);
    // The original plan is untouched.
    assert.equal(plan.scenes.length, 3);
    assert.equal(plan.scenes[1].reuseClip, 0);
});

test("a footage hook plays our clip from its planned second; a full clip budget gives up its last photo clip", () => {
    const clips = Array.from({length: MAX_AI_CLIPS}, () => scene({visual: "ai_clip", motionPrompt: "m"}));
    const viaFootage = applyHookWinner(basePlan(clips), candidate({source_id: "footage-abc", start_s: 2.5, opening_prompt: ""}), clip, summariseScore({idx: 0, s1_frame1: 8, s2_motion: 8, s3_extreme: 8, s4_hyperreal: 8, s5_provocation: 8, s6_sound: 8, s7_text: 8, s8_unique: 8, g3_true: true, g4_payoff: true, surface_ok: true, note: ""}), meta);
    assert.equal(viaFootage.scenes[0].visual, "image");
    assert.deepEqual(viaFootage.scenes[0].footage, clip.footage);
    assert.equal(viaFootage.scenes[0].hook?.from, 2.5);
    assert.equal(viaFootage.scenes.filter((entry) => entry.visual === "ai_clip").length, MAX_AI_CLIPS);
    const viaPhoto = applyHookWinner(basePlan(clips), candidate(), photo, viaFootage.hook!.score, meta);
    assert.equal(viaPhoto.scenes.filter((entry) => entry.visual === "ai_clip").length, MAX_AI_CLIPS);
    assert.equal(viaPhoto.scenes.at(-1)?.visual, "image");
});

test("only formats with a real animal on screen get a planned hook", () => {
    assert.equal(hookFormat({format: "editorial"}), true);
    assert.equal(hookFormat({}), true);
    assert.equal(hookFormat({format: "scan"}), true);
    assert.equal(hookFormat({format: "guess"}), false);
    assert.equal(hookFormat({format: "creature"}), false);
});

test("the hook caption is huge and inside the safe area for every length up to 6 words", () => {
    for (const text of ["WAIT", "SMARTER THAN YOUR DOG?", "FASTER THAN A RACE CAR", "THIS FISH EATS ITS OWN KIND", "WOULD YOU SURVIVE THIS MOMENT HERE", "WWWWWW WWWWWW WWWWWW WWWWWW WWWWWW WWWWWW"]) {
        const layout = hookTextLayout(text);
        assert.ok(layout.capHeight >= HOOK_MIN_CAP_HEIGHT, `${text}: cap ${layout.capHeight}`);
        assert.ok(hookTextInSafeArea(layout), `${text}: ${JSON.stringify(layout.box)}`);
        if (!text.startsWith("W")) assert.ok(layout.lines.length <= 3, `${text}: ${layout.lines.length} lines`);
    }
});

test("the timeline and burned-in text: a planned hook gets the huge caption with its accent, and no word captions", () => {
    const plan = applyHookWinner(basePlan([scene(), scene(), scene()]), candidate(), photo, summariseScore({idx: 0, s1_frame1: 8, s2_motion: 8, s3_extreme: 8, s4_hyperreal: 8, s5_provocation: 8, s6_sound: 8, s7_text: 8, s8_unique: 8, g3_true: true, g4_payoff: true, surface_ok: true, note: ""}), meta);
    const timeline = buildTimeline(plan, [0.9, 2, 2, 2], 1);
    assert.deepEqual(timeline[0].hook, {accent: "race", sound: "impact+whoosh", impactAt: 1.4});
    assert.equal(timeline[0].duration, 3);
    assert.equal(timeline[0].overlay, "Faster than a race car");
    assert.equal(timeline[1].hook, undefined);
    const ass = buildAss({timeline, spokenSeconds: [0.9, 2, 2, 2, 1], endUrl: "ANIMALDEX.APP"});
    const hookLine = ass.split("\n").find((line) => line.includes(",HookBig,"));
    assert.ok(hookLine);
    assert.match(hookLine!, /^Dialogue: 3,0:00:00\.00,/);
    assert.match(hookLine!, /\\fs\d{3}/);
    assert.match(hookLine!, /\\c&H0032F4A7&}RACE/);
    assert.ok(!hookLine!.includes("\\fad"), "no fade-in on frame 1");
    assert.ok(!ass.split("\n").some((line) => line.includes(",Caption,") && line.startsWith("Dialogue: 1,0:00:00")), "the spoken hook line is not captioned");
    // An old plan keeps the old hook style.
    const old = buildAss({timeline: buildTimeline(basePlan([scene(), scene(), scene()]), [2, 2, 2], 1), spokenSeconds: [2, 2, 2, 1], endUrl: "ANIMALDEX.APP"});
    assert.ok(!old.includes(",HookBig,"));
    assert.ok(old.includes(",Hook,"));
});

test("sound from frame 1: the impact at t = 0 always, a whoosh with it and a second impact on the decisive instant", () => {
    const plan = applyHookWinner(basePlan([scene(), scene(), scene()]), candidate(), photo, summariseScore({idx: 0, s1_frame1: 8, s2_motion: 8, s3_extreme: 8, s4_hyperreal: 8, s5_provocation: 8, s6_sound: 8, s7_text: 8, s8_unique: 8, g3_true: true, g4_payoff: true, surface_ok: true, note: ""}), meta);
    const sfx = soundEffectsFor(buildTimeline(plan, [0.9, 2, 2, 2], 1));
    assert.ok(sfx.impacts.includes(0));
    assert.ok(sfx.impacts.includes(1.4));
    assert.ok(sfx.whooshes.includes(0));
});

test("the opening shot moves from frame 1 and punches (no white flash) on its decisive instant", () => {
    const footage = hookCameraFilters({source: "footage", motion: "crash-zoom", from: 2, focusX: 0.3, focusY: 0.6, zoom: 1.5, impactAt: 1.4, sound: "impact"}, 3);
    assert.match(footage[0], /^zoompan=z='if\(lt\(on,8\),1\.5\*\(1\.75/);
    assert.match(footage[0], /iw\*0\.300/);
    assert.equal(footage.length, 1);
    assert.match(footage[0], /0\.18\*max\(0,1-abs\(on-42\)\/6\)/);
    assert.ok(!footage[0].includes("white"));
    // A photo clip was cropped before it was animated: the camera moves around its centre.
    const animated = hookCameraFilters({source: "photo", motion: "push-in", from: 0, focusX: 0.2, focusY: 0.2, zoom: 2, impactAt: null, sound: "impact"}, 3);
    assert.equal(animated.length, 1);
    assert.match(animated[0], /z='1\*\(1\.04/);
    assert.match(animated[0], /iw\*0\.500/);
});

test("a hook whose photo clip is missing still moves: the device lands, then a steady push", () => {
    const still = hookCameraFilters({source: "photo", motion: "impact-shake", from: 0, focusX: 0.5, focusY: 0.5, zoom: 1.4, impactAt: null, sound: "impact"}, 3, true);
    assert.match(still[0], /z='if\(lt\(on,9\),1\+0\.18\*on\/9,1\.18\+0\.16\*\(on-9\)\/81\)/);
    assert.match(still[0], /sin\(on\/90\*3\.14\)/);
    assert.ok(!hookCameraFilters({source: "photo", motion: "impact-shake", from: 0, focusX: 0.5, focusY: 0.5, zoom: 1.4, impactAt: null, sound: "impact"}, 3)[0].includes("1.18+0.16"));
});

test("preferFootage: a gated footage hook within 0.5 beats a photo hook at the top; otherwise the order stands", () => {
    const sc = (avg: number, gates = true) => ({avg, gates, pass: avg >= 7, min: 5, items: {}, note: ""}) as unknown as HookScore;
    const e = (id: string, src: string, avg: number, gates = true) => ({candidate: {source_id: src}, score: sc(avg, gates), id});
    const kind = (c: {source_id: string}) => c.source_id.startsWith("photo") ? "photo" : "footage";
    assert.deepEqual(preferFootage([e("p", "photo1", 7.2), e("f", "clip1", 6.8)], kind).map((x) => x.id), ["f", "p"]);
    assert.deepEqual(preferFootage([e("p", "photo1", 7.5), e("f", "clip1", 6.8)], kind).map((x) => x.id), ["p", "f"]);
    assert.deepEqual(preferFootage([e("p", "photo1", 7.2), e("f", "clip1", 7.0, false)], kind).map((x) => x.id), ["p", "f"]);
    assert.deepEqual(preferFootage([e("f", "clip1", 6.0), e("p", "photo1", 6.4)], kind).map((x) => x.id), ["f", "p"]);
});
